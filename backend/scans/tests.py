# backend\scans\tests.py
# Тесты приложения scans.
from datetime import date
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone, translation
from rest_framework.test import APITestCase

from materials.models import FilmStock

from .import_service import import_scans
from .models import Scan, ScanDraft
from .numbering import renumber_all


def make_user(username):
    return User.objects.create_user(
        username=username,
        password='StrongPass!234',
        email=f'{username}@example.com',
    )


def make_scan(user, scan_date, film='HP5', **overrides):
    data = {
        'user': user,
        'scan_date': scan_date,
        'location': 'Moscow',
        'film': film,
        'development_type': 'home',
    }
    data.update(overrides)
    return Scan.objects.create(**data)


class ScanCatalogTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def test_catalog_numbers_follow_scan_date(self):
        make_scan(self.alice, date(2024, 1, 3), film='Third')
        make_scan(self.alice, date(2024, 1, 1), film='First')
        make_scan(self.alice, date(2024, 1, 2), film='Second')

        numbers = list(
            Scan.objects.filter(user=self.alice)
            .order_by('scan_date')
            .values_list('film', 'catalog_number')
        )
        self.assertEqual(numbers, [('First', 1), ('Second', 2), ('Third', 3)])

    def test_editing_scan_date_renumbers_catalog(self):
        first = make_scan(self.alice, date(2024, 1, 1), film='First')
        second = make_scan(self.alice, date(2024, 1, 2), film='Second')
        self.assertEqual(first.catalog_number, 1)
        self.assertEqual(second.catalog_number, 2)

        first.scan_date = date(2024, 1, 5)
        first.save()

        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.catalog_number, 2)
        self.assertEqual(second.catalog_number, 1)

    def test_deleting_scan_compacts_catalog(self):
        make_scan(self.alice, date(2024, 1, 1), film='First')
        middle = make_scan(self.alice, date(2024, 1, 2), film='Middle')
        make_scan(self.alice, date(2024, 1, 3), film='Third')

        middle.delete()

        numbers = list(
            Scan.objects.filter(user=self.alice)
            .order_by('catalog_number')
            .values_list('film', 'catalog_number')
        )
        self.assertEqual(numbers, [('First', 1), ('Third', 2)])

    def test_catalogs_are_independent_for_each_user(self):
        make_scan(self.alice, date(2024, 1, 1), film='Alice 1')
        make_scan(self.alice, date(2024, 1, 2), film='Alice 2')
        bob_scan = make_scan(self.bob, date(2024, 1, 1), film='Bob 1')

        self.assertEqual(
            list(
                Scan.objects.filter(user=self.alice)
                .order_by('catalog_number')
                .values_list('catalog_number', flat=True)
            ),
            [1, 2],
        )
        self.assertEqual(bob_scan.catalog_number, 1)

    def test_model_save_normalizes_dilution(self):
        scan = make_scan(self.alice, date(2024, 1, 1), dilution='1:50')

        scan.refresh_from_db()
        self.assertEqual(scan.dilution, '1+50')

class ScanApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    @staticmethod
    def scan_payload(**overrides):
        payload = {
            'scan_date': '2024-01-01',
            'location': 'Moscow',
            'film': 'HP5',
            'development_type': 'home',
            'dilution': '1:50',
            'development_time': 8.25,
        }
        payload.update(overrides)
        return payload

    def test_create_scan_normalizes_dilution_and_returns_catalog_number(self):
        response = self.client.post('/api/scans/', self.scan_payload(), format='json')

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['catalog_number'], 1)
        self.assertEqual(response.data['dilution'], '1+50')
        self.assertEqual(response.data['development_time'], 8.25)

    def test_scan_stores_exposure_index(self):
        response = self.client.post(
            '/api/scans/', self.scan_payload(ei=1600), format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['ei'], 1600)

    def test_scan_without_ei_keeps_it_empty(self):
        response = self.client.post('/api/scans/', self.scan_payload(), format='json')

        self.assertEqual(response.status_code, 201)
        self.assertIsNone(response.data['ei'])

    def test_scans_require_authentication(self):
        self.client.force_authenticate(user=None)
        response = self.client.get('/api/scans/')
        self.assertEqual(response.status_code, 401)

    def test_user_cannot_access_another_users_scan(self):
        bob_scan = make_scan(self.bob, date(2024, 1, 1))

        response = self.client.get(f'/api/scans/{bob_scan.pk}/')

        self.assertEqual(response.status_code, 404)

    def test_list_filters_and_search(self):
        make_scan(
            self.alice,
            date(2024, 1, 1),
            film='HP5',
            location='Park',
            development_type='home',
        )
        make_scan(
            self.alice,
            date(2024, 2, 1),
            film='Portra',
            location='Studio',
            development_type='lab',
        )
        make_scan(self.bob, date(2024, 3, 1), film='Tri-X')

        by_type = self.client.get('/api/scans/?development_type=lab')
        self.assertEqual(by_type.status_code, 200)
        self.assertEqual(
            [item['film'] for item in by_type.data['results']], ['Portra']
        )

        by_search = self.client.get('/api/scans/?search=Park')
        self.assertEqual(
            [item['film'] for item in by_search.data['results']], ['HP5']
        )

    def test_create_returns_renumbered_range(self):
        make_scan(self.alice, date(2024, 1, 10), film='Late')

        response = self.client.post(
            '/api/scans/',
            self.scan_payload(scan_date='2024-01-01'),
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['catalog_number'], 1)
        self.assertEqual(response.data['renumbered'], {'from': 1, 'to': 2})

    def test_delete_returns_renumbered_range(self):
        make_scan(self.alice, date(2024, 1, 1), film='First')
        middle = make_scan(self.alice, date(2024, 1, 2), film='Middle')
        make_scan(self.alice, date(2024, 1, 3), film='Third')

        response = self.client.delete(f'/api/scans/{middle.pk}/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['renumbered'], {'from': 2, 'to': 2})

    def test_labels_pdf_validates_range(self):
        response = self.client.get('/api/scans/export-labels/file/?from=abc')

        self.assertEqual(response.status_code, 400)


class ScanImportTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    @staticmethod
    def row(**overrides):
        row = {
            'scan_date': '01.02.2024',
            'location': 'Moscow',
            'film': 'HP5',
            'development_type': 'Home',
            'developer': 'D-76',
            'dilution': '1:50',
            'development_time': '8:15',
        }
        row.update(overrides)
        return row

    def test_append_import_renumbers_and_normalizes(self):
        result = import_scans(
            self.alice,
            [
                self.row(scan_date='03.02.2024', film='Third'),
                self.row(scan_date='01.02.2024', film='First'),
                self.row(scan_date='02.02.2024', film='Second'),
            ],
            mode='append',
        )

        self.assertEqual(result['created'], 3)
        self.assertEqual(result['errors'], [])
        self.assertEqual(
            list(
                Scan.objects.filter(user=self.alice)
                .order_by('catalog_number')
                .values_list('film', 'catalog_number')
            ),
            [('First', 1), ('Second', 2), ('Third', 3)],
        )
        first = Scan.objects.get(user=self.alice, film='First')
        self.assertEqual(first.dilution, '1+50')
        self.assertEqual(first.development_time, 8.25)

    def test_import_accepts_russian_values_under_english(self):
        """Старые файлы с русскими значениями импортируются при языке en."""
        with translation.override('en'):
            result = import_scans(self.alice, [self.row()])

        self.assertEqual(result['created'], 1)
        self.assertEqual(result['errors'], [])
        scan = Scan.objects.get(user=self.alice)
        self.assertEqual(scan.development_type, 'home')

    def test_dry_run_does_not_write(self):
        result = import_scans(self.alice, [self.row()], mode='append', dry_run=True)

        self.assertEqual(result['created'], 1)
        self.assertFalse(Scan.objects.filter(user=self.alice).exists())

    def test_invalid_rows_do_not_delete_existing_catalog_in_replace_mode(self):
        make_scan(self.alice, date(2024, 1, 1), film='Existing')

        result = import_scans(
            self.alice,
            [self.row(scan_date='not-a-date')],
            mode='replace',
        )

        self.assertEqual(result['created'], 0)
        self.assertEqual(len(result['errors']), 1)
        self.assertTrue(Scan.objects.filter(user=self.alice, film='Existing').exists())

    def test_replace_with_valid_rows_replaces_old_catalog(self):
        make_scan(self.alice, date(2024, 1, 1), film='Old')

        result = import_scans(self.alice, [self.row(film='New')], mode='replace')

        self.assertEqual(result['deleted'], 1)
        self.assertEqual(result['created'], 1)
        self.assertEqual(
            list(Scan.objects.filter(user=self.alice).values_list('film', flat=True)),
            ['New'],
        )

    def test_import_does_not_touch_other_users(self):
        make_scan(self.bob, date(2024, 1, 1), film='Bob')

        import_scans(self.alice, [self.row(film='Alice')], mode='replace')

        self.assertTrue(Scan.objects.filter(user=self.bob, film='Bob').exists())


class ScanNumberingTests(TestCase):
    """Пересчёт номеров: только хвост каталога, а не все строки."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('numbering')

    def make(self, day, **overrides):
        return make_scan(self.alice, date(2024, 1, day), **overrides)

    def numbers(self):
        return list(
            Scan.objects.filter(user=self.alice)
            .order_by('catalog_number')
            .values_list('catalog_number', flat=True)
        )

    def assert_contiguous(self):
        numbers = self.numbers()
        self.assertEqual(numbers, list(range(1, len(numbers) + 1)))
        chronological = list(
            Scan.objects.filter(user=self.alice)
            .order_by('scan_date', 'id')
            .values_list('catalog_number', flat=True)
        )
        self.assertEqual(chronological, list(range(1, len(chronological) + 1)))

    def shift_updates(self, action):
        """UPDATE-ы, сдвигающие диапазон номеров (а не саму строку)."""
        with CaptureQueriesContext(connection) as ctx:
            action()
        return [
            query['sql']
            for query in ctx.captured_queries
            if query['sql'].startswith('UPDATE')
            and '"catalog_number" >=' in query['sql']
        ]

    def test_append_does_not_rewrite_existing_rows(self):
        for day in range(1, 6):
            self.make(day)

        updates = self.shift_updates(lambda: self.make(10))

        self.assertEqual(updates, [])
        self.assert_contiguous()

    def test_insert_with_earlier_date_shifts_tail(self):
        late = self.make(10)
        early = self.make(1)

        late.refresh_from_db()
        self.assertEqual(early.catalog_number, 1)
        self.assertEqual(early.renumbered, (1, 2))
        self.assertEqual(late.catalog_number, 2)
        self.assert_contiguous()

    def test_insert_in_middle_uses_single_range_update(self):
        for day in (1, 3, 4):
            self.make(day)

        updates = self.shift_updates(lambda: self.make(2))

        self.assertEqual(len(updates), 1)
        self.assert_contiguous()

    def test_delete_last_does_not_shift(self):
        self.make(1)
        last = self.make(2)

        last.delete()

        self.assertIsNone(last.renumbered)
        self.assert_contiguous()

    def test_queryset_delete_keeps_numbering_contiguous(self):
        for day in range(1, 5):
            self.make(day)

        Scan.objects.filter(user=self.alice, catalog_number=2).delete()

        self.assert_contiguous()

    def test_move_date_later(self):
        first = self.make(1)
        self.make(2)
        self.make(3)

        first.scan_date = date(2024, 1, 10)
        first.save()

        first.refresh_from_db()
        self.assertEqual(first.catalog_number, 3)
        self.assertEqual(first.renumbered, (1, 3))
        self.assert_contiguous()

    def test_move_date_earlier(self):
        self.make(1)
        self.make(2)
        last = self.make(3)

        last.scan_date = date(2023, 12, 31)
        last.save()

        last.refresh_from_db()
        self.assertEqual(last.catalog_number, 1)
        self.assertEqual(last.renumbered, (1, 3))
        self.assert_contiguous()

    def test_update_without_date_change_does_not_shift(self):
        self.make(1)
        scan = self.make(2)
        scan.comments = 'changed'

        updates = self.shift_updates(scan.save)

        self.assertEqual(updates, [])
        scan.refresh_from_db()
        self.assertEqual(scan.catalog_number, 2)

    def test_update_fields_without_date_skips_numbering(self):
        self.make(1)
        scan = self.make(2)
        scan.comments = 'changed'

        updates = self.shift_updates(
            lambda: scan.save(update_fields=['comments'])
        )

        self.assertEqual(updates, [])

    def test_renumber_all_restores_contiguous_numbers(self):
        Scan.objects.bulk_create([
            Scan(
                user=self.alice,
                scan_date=date(2024, 1, 5),
                location='Moscow',
                film='Late',
                development_type='home',
            ),
            Scan(
                user=self.alice,
                scan_date=date(2024, 1, 1),
                location='Moscow',
                film='Early',
                development_type='home',
            ),
        ])

        self.assertEqual(renumber_all(self.alice.id), 2)
        self.assert_contiguous()


class ScanImportDiagnosticsLanguageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = make_user('scan_importer')

    def test_missing_field_diagnostic_is_translated(self):
        with translation.override('en'):
            result = import_scans(self.user, [{'location': 'Moscow'}])

        message = result['errors'][0]['message']
        self.assertIn('Field', message)
        self.assertIn('scan_date', message)
        self.assertNotIn('Поле', message)

    def test_bad_date_diagnostic_is_translated(self):
        row = {
            'scan_date': 'not-a-date',
            'location': 'Moscow',
            'film': 'HP5',
            'development_type': 'home',
        }
        with translation.override('en'):
            result = import_scans(self.user, [row])

        message = result['errors'][0]['message']
        self.assertIn('Date:', message)
        self.assertNotIn('Дата:', message)


class ScanRenameValueTests(APITestCase):
    """Массовая замена названия техники в каталоге сканов."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    @staticmethod
    def rename_payload(**overrides):
        payload = {
            'field': 'camera',
            'from': 'Nikon FM2',
            'to': 'Nikon FM2 (black)',
        }
        payload.update(overrides)
        return payload

    def test_dry_run_reports_matches_and_changes_nothing(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 1, 2), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 1, 3), camera='Zenit 12')

        response = self.client.post(
            '/api/scans/rename_value/',
            self.rename_payload(dry_run=True),
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['matched'], 2)
        self.assertEqual(response.data['updated'], 0)
        self.assertEqual(Scan.objects.filter(camera='Nikon FM2').count(), 2)

    def test_rename_camera_updates_all_spellings(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 1, 2), camera='nikon  fm2')
        make_scan(self.alice, date(2024, 1, 3), camera='Zenit 12')

        response = self.client.post(
            '/api/scans/rename_value/', self.rename_payload(), format='json'
        )

        self.assertEqual(response.data['updated'], 2)
        self.assertEqual(
            Scan.objects.filter(camera='Nikon FM2 (black)').count(), 2
        )
        self.assertEqual(Scan.objects.filter(camera='Zenit 12').count(), 1)

    def test_rename_keeps_catalog_numbers(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 1, 2), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 1, 3), camera='Zenit 12')

        self.client.post(
            '/api/scans/rename_value/', self.rename_payload(), format='json'
        )

        numbers = list(
            Scan.objects.filter(user=self.alice)
            .order_by('scan_date')
            .values_list('catalog_number', flat=True)
        )
        self.assertEqual(numbers, [1, 2, 3])

    def test_rename_lens_replaces_single_token(self):
        changed = make_scan(
            self.alice,
            date(2024, 1, 1),
            lenses='Nikkor 85 1.8, Nikkor 50 1.4',
        )
        untouched = make_scan(
            self.alice, date(2024, 1, 2), lenses='Nikkor 50 1.4'
        )

        response = self.client.post(
            '/api/scans/rename_value/',
            {
                'field': 'lenses',
                'from': 'Nikkor 85 1.8',
                'to': 'Nikon Nikkor 85mm f/1.8',
            },
            format='json',
        )

        self.assertEqual(response.data['updated'], 1)
        changed.refresh_from_db()
        untouched.refresh_from_db()
        self.assertEqual(
            changed.lenses, 'Nikon Nikkor 85mm f/1.8, Nikkor 50 1.4'
        )
        self.assertEqual(untouched.lenses, 'Nikkor 50 1.4')

    def test_rename_is_isolated_by_user(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')
        foreign = make_scan(self.bob, date(2024, 1, 1), camera='Nikon FM2')

        response = self.client.post(
            '/api/scans/rename_value/', self.rename_payload(), format='json'
        )

        self.assertEqual(response.data['updated'], 1)
        foreign.refresh_from_db()
        self.assertEqual(foreign.camera, 'Nikon FM2')

    def test_unknown_field_returns_400(self):
        response = self.client.post(
            '/api/scans/rename_value/',
            self.rename_payload(field='film'),
            format='json',
        )

        self.assertEqual(response.status_code, 400)

    def test_empty_values_return_400(self):
        response = self.client.post(
            '/api/scans/rename_value/',
            self.rename_payload(to='   '),
            format='json',
        )

        self.assertEqual(response.status_code, 400)

    def test_requires_authentication(self):
        self.client.force_authenticate(user=None)

        response = self.client.post(
            '/api/scans/rename_value/', self.rename_payload(), format='json'
        )

        self.assertEqual(response.status_code, 401)


class ScanFilterTests(APITestCase):
    """Фильтры каталога: значения приходят из данных пользователя."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def test_lens_filter_handles_special_characters(self):
        make_scan(
            self.alice,
            date(2024, 1, 1),
            lenses='Nikkor 35-70 mm (MKII), Nikkor 50 mm',
        )
        make_scan(self.alice, date(2024, 1, 2), lenses='Nikkor 50 mm')

        response = self.client.get(
            '/api/scans/', {'lenses': 'Nikkor 35-70 mm (MKII)'}
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 1)

    def test_lens_filter_ignores_case(self):
        make_scan(
            self.alice, date(2024, 1, 1), lenses='Nikkor 50 mm, Nikkor 85 mm'
        )

        response = self.client.get('/api/scans/', {'lenses': 'nikkor 50 MM'})

        self.assertEqual(response.data['count'], 1)

    def test_camera_filter_is_case_insensitive(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 1, 2), camera='Zenit 12')

        response = self.client.get('/api/scans/', {'camera': 'nikon fm2'})

        self.assertEqual(response.data['count'], 1)

    def test_multi_filters_or_within_and_across_fields(self):
        make_scan(
            self.alice, date(2024, 1, 1), film='HP5', film_format='135',
            ei=400, camera='Nikon FM2', lenses='Nikkor 50 mm',
        )
        make_scan(
            self.alice, date(2024, 1, 2), film='Tri-X', film_format='120',
            ei=1600, camera='Zenit 12', lenses='Nikkor 85 mm',
        )
        make_scan(
            self.alice, date(2024, 1, 3), film='Portra', film_format='',
            ei=None, camera='Nikon FM2',
        )

        by_films = self.client.get('/api/scans/?film=HP5&film=Tri-X')
        self.assertEqual(
            sorted(item['film'] for item in by_films.data['results']),
            ['HP5', 'Tri-X'],
        )

        by_formats = self.client.get(
            '/api/scans/?film_format=120&film_format=135'
        )
        self.assertEqual(
            sorted(item['film'] for item in by_formats.data['results']),
            ['HP5', 'Tri-X'],
        )

        # AND между полями: HP5 снят на 135, а не на 120.
        across = self.client.get('/api/scans/?film=HP5&film_format=120')
        self.assertEqual(across.data['count'], 0)

        by_ei = self.client.get('/api/scans/?ei=400&ei=1600')
        self.assertEqual(
            sorted(item['film'] for item in by_ei.data['results']),
            ['HP5', 'Tri-X'],
        )

        by_cameras = self.client.get(
            '/api/scans/?camera=Nikon+FM2&camera=Zenit+12'
        )
        self.assertEqual(by_cameras.data['count'], 3)

        by_lenses = self.client.get(
            '/api/scans/?lenses=Nikkor+50+mm&lenses=Nikkor+85+mm'
        )
        self.assertEqual(
            sorted(item['film'] for item in by_lenses.data['results']),
            ['HP5', 'Tri-X'],
        )

    def test_none_and_comma_values_for_format_and_ei(self):
        make_scan(
            self.alice, date(2024, 1, 1), film='HP5', film_format='135', ei=400
        )
        make_scan(
            self.alice, date(2024, 1, 2), film='Tri-X', film_format='120', ei=1600
        )
        make_scan(
            self.alice, date(2024, 1, 3), film='Portra', film_format='', ei=None
        )

        formats = self.client.get(
            '/api/scans/?film_format=120&film_format=none'
        )
        self.assertEqual(
            sorted(item['film'] for item in formats.data['results']),
            ['Portra', 'Tri-X'],
        )

        ei_none = self.client.get('/api/scans/?ei=400&ei=none')
        self.assertEqual(
            sorted(item['film'] for item in ei_none.data['results']),
            ['HP5', 'Portra'],
        )

        comma = self.client.get('/api/scans/?film=HP5,Tri-X')
        self.assertEqual(comma.data['count'], 2)

        only_nominal = self.client.get('/api/scans/?ei=none')
        self.assertEqual(
            [item['film'] for item in only_nominal.data['results']], ['Portra']
        )

    def test_drafts_are_filtered_like_scans(self):
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 5, 1), film='HP5',
            film_format='135', ei=400, camera='Nikon FM2',
            lenses='Nikkor 50 mm', development_type='home',
        )
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 5, 2), film='Portra',
            film_format='120', development_type='lab',
            lab_name='Lab One', link='https://example.com/scans',
        )
        make_scan(
            self.alice, date(2024, 5, 3), film='HP5', film_format='120'
        )

        response = self.client.get(
            '/api/scans/?film=HP5&film_format=135&ei=400'
        )
        self.assertEqual(
            [(item['kind'], item['film']) for item in response.data['results']],
            [('draft', 'HP5')],
        )

        by_lab = self.client.get('/api/scans/?search=Lab')
        self.assertEqual(
            [item['kind'] for item in by_lab.data['results']], ['draft']
        )

        by_dev = self.client.get('/api/scans/?development_type=lab')
        self.assertEqual(
            [item['film'] for item in by_dev.data['results']], ['Portra']
        )

        drafts = self.client.get('/api/scans/drafts/?film=Portra')
        self.assertEqual([item['film'] for item in drafts.data], ['Portra'])

    def test_filter_options_aggregate_scans_and_drafts(self):
        make_scan(
            self.alice, date(2024, 1, 1), film='Shared', film_format='135',
            ei=400, camera='Nikon FM2', lenses='Nikkor 50 mm',
        )
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 2), film='Draft only',
            film_format='120', camera='Zenit 12',
            lenses='Helios 44, Jupiter 8',
        )
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 3), film='Empty format',
            film_format='', ei=None,
        )
        make_scan(
            self.alice, date(2024, 1, 4), film='Other', film_format='220'
        )
        make_scan(
            self.bob, date(2024, 1, 5), film='Bob film', film_format='sheet',
            ei=3200, camera='Bob camera', lenses='Bob lens',
        )

        response = self.client.get('/api/scans/filter_options/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data['films'],
            ['Draft only', 'Empty format', 'Other', 'Shared'],
        )
        self.assertEqual(response.data['cameras'], ['Nikon FM2', 'Zenit 12'])
        self.assertEqual(
            response.data['lenses'], ['Helios 44', 'Jupiter 8', 'Nikkor 50 mm']
        )
        # Порядок форматов канонический: 135 раньше 120.
        self.assertEqual(
            response.data['film_formats'], ['135', '120', '220']
        )
        self.assertEqual(response.data['ei_values'], [400])
        self.assertTrue(response.data['has_unset_format'])
        self.assertTrue(response.data['has_unset_ei'])
        # Только записи с номерами (без черновиков и чужих данных).
        self.assertEqual(response.data['catalog_count'], 2)


class ScanCatalogMixedTests(APITestCase):
    """Каталог — это сканы и черновики в одном списке и одной пагинации."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def test_catalog_includes_drafts_first_with_counts(self):
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 1), film='Draft old'
        )
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 5), film='Draft new'
        )
        make_scan(self.alice, date(2024, 1, 2), film='Scan 1')
        make_scan(self.alice, date(2024, 1, 4), film='Scan 2')
        make_scan(self.bob, date(2024, 1, 6), film='Bob scan')

        response = self.client.get('/api/scans/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 4)
        self.assertEqual(response.data['scan_count'], 2)
        self.assertEqual(response.data['draft_count'], 2)
        self.assertEqual(
            [item['film'] for item in response.data['results']],
            ['Draft new', 'Draft old', 'Scan 2', 'Scan 1'],
        )
        self.assertEqual(
            [item['kind'] for item in response.data['results']],
            ['draft', 'draft', 'scan', 'scan'],
        )
        self.assertIsNone(response.data['results'][0]['catalog_number'])
        self.assertEqual(response.data['results'][2]['catalog_number'], 2)

    def test_pagination_counts_drafts_and_scans_together(self):
        for index in range(25):
            ScanDraft.objects.create(
                user=self.alice,
                scan_date=date(2024, 2, 1),
                film=f'Draft {index:02d}',
            )
        for index in range(5):
            make_scan(
                self.alice, date(2024, 1, index + 1), film=f'Scan {index}'
            )

        page_one = self.client.get('/api/scans/?page=1&per_page=20')
        self.assertEqual(page_one.data['count'], 30)
        self.assertEqual(len(page_one.data['results']), 20)
        self.assertTrue(
            all(item['kind'] == 'draft' for item in page_one.data['results'])
        )

        page_two = self.client.get('/api/scans/?page=2&per_page=20')
        self.assertEqual(page_two.data['count'], 30)
        self.assertEqual(
            [item['kind'] for item in page_two.data['results']],
            ['draft'] * 5 + ['scan'] * 5,
        )
        self.assertEqual(page_two.data['scan_count'], 5)
        self.assertEqual(page_two.data['draft_count'], 25)

    def test_per_page_all_returns_flat_mixed_list(self):
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 1), film='Draft'
        )
        make_scan(self.alice, date(2024, 1, 2), film='Scan')

        response = self.client.get('/api/scans/?per_page=all')

        self.assertEqual(response.status_code, 200)
        self.assertIsInstance(response.data, list)
        self.assertEqual(
            [item['kind'] for item in response.data], ['draft', 'scan']
        )

    def test_replace_import_keeps_drafts(self):
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 1), film='Draft'
        )
        make_scan(self.alice, date(2024, 1, 2), film='Old scan')

        from .import_service import import_scans

        result = import_scans(
            self.alice,
            [{
                'scan_date': '05.02.2024',
                'location': 'Moscow',
                'film': 'New scan',
                'development_type': 'Home',
            }],
            mode='replace',
        )

        self.assertEqual(result['created'], 1)
        self.assertTrue(
            ScanDraft.objects.filter(user=self.alice, film='Draft').exists()
        )
        self.assertEqual(
            list(Scan.objects.filter(user=self.alice).values_list('film', flat=True)),
            ['New scan'],
        )


class ScanLabelsTests(APITestCase):
    """Этикетки печатаются по текущему фильтру; диапазон важнее фильтра."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def _captured_scans(self, query):
        captured = {}

        def fake_generate(_view, scans):
            captured['films'] = list(scans.values_list('film', flat=True))
            captured['numbers'] = list(
                scans.values_list('catalog_number', flat=True)
            )
            return BytesIO(b'%PDF-1.4')

        with patch(
            'scans.views.ScanExportLabelsFileView.generate_labels_pdf',
            new=fake_generate,
        ):
            response = self.client.get(f'/api/scans/export-labels/file/{query}')

        self.assertEqual(response.status_code, 200)
        return captured

    def test_labels_apply_current_filters_and_skip_drafts(self):
        make_scan(self.alice, date(2024, 1, 1), film='HP5')
        make_scan(self.alice, date(2024, 1, 2), film='Tri-X')
        make_scan(self.alice, date(2024, 1, 3), film='Portra')
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 4), film='HP5'
        )

        result = self._captured_scans('?film=HP5&film=Tri-X')

        self.assertEqual(result['films'], ['HP5', 'Tri-X'])
        self.assertEqual(result['numbers'], [1, 2])

    def test_labels_range_ignores_filters(self):
        make_scan(self.alice, date(2024, 1, 1), film='First')
        make_scan(self.alice, date(2024, 1, 2), film='Second')
        make_scan(self.alice, date(2024, 1, 3), film='Third')

        result = self._captured_scans('?film=HP5&from=2&to=3')

        self.assertEqual(result['films'], ['Second', 'Third'])
        self.assertEqual(result['numbers'], [2, 3])


class ScanDraftTests(APITestCase):
    """Черновики сканов: рождаются при списании плёнки, живут вне каталога."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def make_film(
        self, user=None, name='HP5', quantity=2, film_format='135', frames=None
    ):
        return FilmStock.objects.create(
            user=user or self.alice,
            name=name,
            iso=400,
            format=film_format,
            film_type='negative',
            color_type='bw',
            quantity=quantity,
            frames=frames,
        )

    def scan_payload(self, **overrides):
        payload = {
            'scan_date': '2024-01-05',
            'location': 'Moscow',
            'film': 'HP5',
            'development_type': 'home',
        }
        payload.update(overrides)
        return payload

    @patch('notifications.tasks.notify_film_spent_task.delay')
    def test_write_off_creates_draft(self, notify_mock):
        film = self.make_film(quantity=2)

        response = self.client.post(f'/api/materials/films/{film.pk}/use_one/')

        self.assertEqual(response.status_code, 200)
        draft = ScanDraft.objects.get(id=response.data['scan_draft'])
        self.assertEqual(draft.user, self.alice)
        self.assertEqual(draft.film, 'HP5')
        self.assertEqual(draft.scan_date, timezone.localdate())
        film.refresh_from_db()
        self.assertEqual(film.quantity, 1)

    @patch('notifications.tasks.notify_film_spent_task.delay')
    def test_write_off_passes_format_and_frames_to_draft(self, notify_mock):
        """Формат и кадры известны по запасу — черновик должен их нести."""
        film = self.make_film(quantity=2, film_format='120', frames=12)

        response = self.client.post(f'/api/materials/films/{film.pk}/use_one/')

        draft = ScanDraft.objects.get(id=response.data['scan_draft'])
        self.assertEqual(draft.film_format, '120')
        self.assertEqual(draft.frames, 12)

    @patch('notifications.tasks.notify_film_spent_task.delay')
    def test_write_off_without_frames_in_stock_leaves_them_empty(self, notify_mock):
        """Кадры не выдумываем: нет номинала в запасе — нет и в черновике."""
        film = self.make_film(quantity=2)

        response = self.client.post(f'/api/materials/films/{film.pk}/use_one/')

        draft = ScanDraft.objects.get(id=response.data['scan_draft'])
        self.assertEqual(draft.film_format, '135')
        self.assertIsNone(draft.frames)

    @patch('notifications.tasks.notify_film_spent_task.delay')
    def test_last_roll_write_off_keeps_film_name_in_draft(self, notify_mock):
        film = self.make_film(quantity=1, film_format='120', frames=8)

        response = self.client.post(f'/api/materials/films/{film.pk}/use_one/')

        self.assertEqual(response.data['status'], 'last item removed')
        self.assertIsNotNone(response.data['scan_draft'])
        self.assertFalse(FilmStock.objects.filter(pk=film.pk).exists())
        # Строка запаса удалена, но черновик помнит, что было списано.
        draft = ScanDraft.objects.get()
        self.assertEqual(draft.film, 'HP5')
        self.assertEqual(draft.film_format, '120')
        self.assertEqual(draft.frames, 8)
        # Уведомление о списании перечитывает плёнку из БД — для удалённой
        # строки оно не имеет смысла, поэтому не отправляется.
        notify_mock.assert_not_called()

    def test_write_off_without_draft_when_flag_is_off(self):
        film = self.make_film(quantity=2)

        response = self.client.post(
            f'/api/materials/films/{film.pk}/use_one/',
            {'create_draft': False},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data['scan_draft'])
        self.assertFalse(ScanDraft.objects.exists())
        film.refresh_from_db()
        self.assertEqual(film.quantity, 1)

    def test_write_off_accepts_stringification_of_false(self):
        film = self.make_film(quantity=2)

        response = self.client.post(
            f'/api/materials/films/{film.pk}/use_one/',
            {'create_draft': 'false'},
            format='json',
        )

        self.assertIsNone(response.data['scan_draft'])
        self.assertFalse(ScanDraft.objects.exists())

    def test_drafts_are_isolated_by_user(self):
        ScanDraft.objects.create(
            user=self.bob, scan_date=date(2024, 5, 1), film='Tri-X'
        )
        own = ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 5, 2), film='HP5'
        )

        response = self.client.get('/api/scans/drafts/')

        self.assertEqual([item['id'] for item in response.data], [own.id])

        foreign = ScanDraft.objects.get(user=self.bob)
        deleted = self.client.delete(f'/api/scans/drafts/{foreign.pk}/')

        self.assertEqual(deleted.status_code, 404)
        self.assertTrue(ScanDraft.objects.filter(pk=foreign.pk).exists())

    def test_draft_is_not_a_catalog_entry(self):
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 1), film='HP5'
        )

        response = self.client.post(
            '/api/scans/', self.scan_payload(), format='json'
        )

        # Черновик не занимает номер каталога, но виден в общем списке как draft.
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['catalog_number'], 1)
        self.assertEqual(Scan.objects.count(), 1)
        self.assertEqual(len(self.client.get('/api/scans/drafts/').data), 1)

        catalog = self.client.get('/api/scans/')
        self.assertEqual(
            [item['kind'] for item in catalog.data['results']],
            ['draft', 'scan'],
        )
        self.assertIsNone(catalog.data['results'][0]['catalog_number'])

    def test_draft_api_stores_all_scan_fields(self):
        payload = {
            'scan_date': '2024-05-01',
            'location': 'Park',
            'camera': 'Nikon FM2',
            'lenses': 'Nikkor 50 mm',
            'film': 'HP5',
            'film_format': '135',
            'frames': 24,
            'ei': 400,
            'development_type': 'home',
            'developer': 'D-76',
            'dilution': '1:50',
            'development_time': 8.25,
            'lab_name': '',
            'comments': 'note',
            'link': 'https://example.com/scans',
        }

        response = self.client.post(
            '/api/scans/drafts/', payload, format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['ei'], 400)
        self.assertEqual(response.data['development_type'], 'home')
        self.assertEqual(response.data['developer'], 'D-76')
        self.assertEqual(response.data['dilution'], '1+50')
        self.assertEqual(response.data['development_time'], 8.25)
        self.assertEqual(response.data['link'], 'https://example.com/scans')
        draft = ScanDraft.objects.get(id=response.data['id'])
        self.assertEqual(draft.camera, 'Nikon FM2')

    def test_draft_model_normalizes_dilution(self):
        draft = ScanDraft.objects.create(
            user=self.alice,
            scan_date=date(2024, 5, 1),
            film='HP5',
            dilution='1:50',
        )

        draft.refresh_from_db()

        self.assertEqual(draft.dilution, '1+50')

    def test_xlsx_export_excludes_drafts(self):
        from .xlsx_service import build_scans_workbook

        make_scan(self.alice, date(2024, 1, 1), film='Scan')
        ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 1, 2), film='Draft'
        )

        workbook = build_scans_workbook(self.alice)

        self.assertEqual(workbook.active.max_row, 2)

    def test_create_and_delete_draft_via_api(self):
        response = self.client.post(
            '/api/scans/drafts/',
            {'scan_date': '2024-05-01', 'film': 'HP5', 'camera': 'Nikon FM2'},
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['camera'], 'Nikon FM2')

        deleted = self.client.delete(
            f"/api/scans/drafts/{response.data['id']}/"
        )

        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(ScanDraft.objects.exists())

    def test_update_draft_via_api(self):
        draft = ScanDraft.objects.create(
            user=self.alice, scan_date=date(2024, 5, 1), film='HP5'
        )

        response = self.client.patch(
            f'/api/scans/drafts/{draft.pk}/',
            {'camera': 'Nikon FM2', 'location': 'Park'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        draft.refresh_from_db()
        self.assertEqual(draft.camera, 'Nikon FM2')
        self.assertEqual(draft.location, 'Park')

    def test_drafts_require_authentication(self):
        self.client.force_authenticate(user=None)

        response = self.client.get('/api/scans/drafts/')

        self.assertEqual(response.status_code, 401)

