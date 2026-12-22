# backend/knowledge/tests.py
# Тесты справочника техники.
from datetime import date
from decimal import Decimal
from io import BytesIO

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.test import TestCase
from openpyxl import load_workbook
from rest_framework.test import APITestCase

from scans.models import Scan

from .models import Camera, Lens, normalize_knowledge_name
from .service import build_overview, build_summary
from .xlsx_service import LENS_COLUMNS


def make_user(username):
    return User.objects.create_user(
        username=username,
        password='StrongPass!234',
        email=f'{username}@example.com',
    )


def make_scan(user, scan_date, camera='', lenses='', film='HP5'):
    return Scan.objects.create(
        user=user,
        scan_date=scan_date,
        location='Moscow',
        film=film,
        development_type='home',
        camera=camera,
        lenses=lenses,
    )


class KnowledgeModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def test_normalize_knowledge_name_ignores_case_and_spaces(self):
        self.assertEqual(
            normalize_knowledge_name('  Nikon   FM2 '),
            normalize_knowledge_name('nikon fm2'),
        )
        self.assertEqual(normalize_knowledge_name(None), '')

    def test_save_strips_name_and_fills_key(self):
        camera = Camera.objects.create(user=self.alice, name='  Nikon FM2  ')
        self.assertEqual(camera.name, 'Nikon FM2')
        self.assertEqual(camera.name_key, 'nikon fm2')

    def test_rename_updates_key(self):
        camera = Camera.objects.create(user=self.alice, name='Nikon FM2')
        camera.name = 'Nikon FM2 (black)'
        camera.save()
        camera.refresh_from_db()
        self.assertEqual(camera.name_key, 'nikon fm2 (black)')

    def test_name_is_unique_per_user_ignoring_case(self):
        Camera.objects.create(user=self.alice, name='Nikon FM2')
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Camera.objects.create(user=self.alice, name='nikon fm2')

    def test_same_name_allowed_for_different_users(self):
        Camera.objects.create(user=self.alice, name='Nikon FM2')
        Camera.objects.create(user=self.bob, name='Nikon FM2')
        self.assertEqual(Camera.objects.count(), 2)


class GearOverviewTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def test_counts_and_dates_come_from_scans(self):
        make_scan(self.alice, date(2024, 1, 10), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 3, 5), camera='Nikon FM2')
        make_scan(self.alice, date(2023, 12, 1), camera='Nikon FM2')
        make_scan(self.bob, date(2024, 2, 2), camera='Nikon FM2')

        rows = build_overview(self.alice, 'camera')

        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['name'], 'Nikon FM2')
        self.assertEqual(rows[0]['count'], 3)
        self.assertEqual(rows[0]['first_use'], date(2023, 12, 1))
        self.assertEqual(rows[0]['last_use'], date(2024, 3, 5))
        self.assertIsNone(rows[0]['card'])

    def test_spelling_variants_are_merged_with_most_frequent_name(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')
        make_scan(self.alice, date(2024, 1, 2), camera='nikon  fm2')
        make_scan(self.alice, date(2024, 1, 3), camera='Nikon FM2 ')
        make_scan(self.alice, date(2024, 1, 4), camera='NIKON FM2')

        rows = build_overview(self.alice, 'camera')

        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['name'], 'Nikon FM2')
        self.assertEqual(rows[0]['count'], 4)

    def test_card_is_joined_with_history(self):
        make_scan(self.alice, date(2024, 1, 1), camera='nikon fm2')
        card = Camera.objects.create(
            user=self.alice,
            name='Nikon FM2',
            status='in_use',
            notes='требует замены уплотнителя',
        )

        rows = build_overview(self.alice, 'camera')

        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['name'], card.name)
        self.assertEqual(rows[0]['count'], 1)
        self.assertEqual(rows[0]['card'], card)

    def test_card_without_history_has_zero_count(self):
        Camera.objects.create(user=self.alice, name='Nikon F3', status='wishlist')

        rows = build_overview(self.alice, 'camera')

        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['count'], 0)
        self.assertIsNone(rows[0]['first_use'])
        self.assertIsNotNone(rows[0]['card'])

    def test_card_without_scans_suggests_similar_history_name(self):
        make_scan(
            self.alice,
            date(2024, 1, 1),
            lenses="Nikkor 28-105 mm f/3.5-4.5 D AF",
        )
        Lens.objects.create(
            user=self.alice, name="Nikon Nikkor 28-105 mm f/3.5-4.5 D AF"
        )

        rows = {row["name"]: row for row in build_overview(self.alice, "lens")}

        card_row = rows["Nikon Nikkor 28-105 mm f/3.5-4.5 D AF"]
        self.assertEqual(card_row["count"], 0)
        self.assertEqual(
            card_row["suggested"],
            {"name": "Nikkor 28-105 mm f/3.5-4.5 D AF", "count": 1},
        )

    def test_different_lenses_are_not_suggested(self):
        make_scan(self.alice, date(2024, 1, 1), lenses="Nikkor 50 mm f/1.8 D")
        Lens.objects.create(user=self.alice, name="Nikkor 85 mm f/1.8 D")

        rows = {row["name"]: row for row in build_overview(self.alice, "lens")}

        self.assertIsNone(rows["Nikkor 85 mm f/1.8 D"]["suggested"])

    def test_card_with_history_has_no_suggestion(self):
        make_scan(self.alice, date(2024, 1, 1), lenses="Nikkor 85 mm f/1.8 D")
        Lens.objects.create(user=self.alice, name="Nikkor 85 mm f/1.8 D")

        rows = {row["name"]: row for row in build_overview(self.alice, "lens")}

        self.assertEqual(rows["Nikkor 85 mm f/1.8 D"]["count"], 1)
        self.assertIsNone(rows["Nikkor 85 mm f/1.8 D"]["suggested"])

    def test_card_with_history_suggests_similar_variant(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon F3')
        make_scan(self.alice, date(2024, 1, 2), camera='Nikon F3 HP')
        Camera.objects.create(user=self.alice, name='Nikon F3')

        rows = {row["name"]: row for row in build_overview(self.alice, "camera")}

        card_row = rows["Nikon F3"]
        self.assertEqual(card_row["count"], 1)
        self.assertEqual(
            card_row["suggested"],
            {"name": "Nikon F3 HP", "count": 1},
        )

    def test_middle_lens_keeps_first_and_last_dates(self):
        make_scan(
            self.alice,
            date(2024, 1, 15),
            lenses="Nikkor 50, Nikkor 85, Nikkor 135",
        )
        make_scan(
            self.alice,
            date(2024, 3, 20),
            lenses="Nikkor 50, Nikkor 85, Nikkor 135",
        )

        rows = {row["name"]: row for row in build_overview(self.alice, "lens")}

        self.assertEqual(rows["Nikkor 85"]["count"], 2)
        self.assertEqual(rows["Nikkor 85"]["first_use"], date(2024, 1, 15))
        self.assertEqual(rows["Nikkor 85"]["last_use"], date(2024, 3, 20))

    def test_lenses_are_split_by_comma_and_deduplicated_per_scan(self):
        make_scan(
            self.alice,
            date(2024, 1, 1),
            lenses='Nikkor 50, Nikkor 85, Nikkor 50',
        )
        make_scan(self.alice, date(2024, 2, 1), lenses='Nikkor 85')

        rows = {row['name']: row for row in build_overview(self.alice, 'lens')}

        self.assertEqual(rows['Nikkor 50']['count'], 1)
        self.assertEqual(rows['Nikkor 85']['count'], 2)

    def test_empty_values_are_ignored(self):
        make_scan(self.alice, date(2024, 1, 1), camera='', lenses='')
        make_scan(self.alice, date(2024, 1, 2), camera=None, lenses=None)

        self.assertEqual(build_overview(self.alice, 'camera'), [])
        self.assertEqual(build_overview(self.alice, 'lens'), [])

    def test_unknown_kind_falls_back_to_cameras(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')

        rows = build_overview(self.alice, 'spaceship')

        self.assertEqual(len(rows), 1)

    def test_summary_counts_cards_and_sums_prices(self):
        Camera.objects.create(
            user=self.alice, name='Nikon FM2', purchase_price=Decimal('1000.00')
        )
        Camera.objects.create(
            user=self.alice,
            name='Nikon F3',
            status='wishlist',
            purchase_price=Decimal('500.50'),
        )
        # Проданная техника деньги вернула, поэтому в «Потрачено» не входит —
        # даже если цена покупки записана.
        Camera.objects.create(
            user=self.alice,
            name='Zenit 12XP',
            status='sold',
            purchase_price=Decimal('300.00'),
        )
        # Взятое у знакомых на тест тоже не покупка.
        Camera.objects.create(
            user=self.alice,
            name='Nikkor 85mm f/1.8',
            status='borrowed',
            purchase_price=Decimal('700.00'),
        )
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')

        summary = build_summary(self.alice, 'camera')

        self.assertEqual(summary['total'], 4)
        self.assertEqual(summary['in_use'], 1)
        self.assertEqual(summary['borrowed'], 1)
        self.assertEqual(summary['wishlist'], 1)
        self.assertEqual(summary['sold'], 1)
        self.assertEqual(Decimal(summary['spent']), Decimal('1000.00'))

    def test_summary_counts_broken_items_as_spent(self):
        """Сломанная техника была куплена — деньги потрачены."""
        Camera.objects.create(
            user=self.alice,
            name='Zenit 12XP',
            status='broken',
            purchase_price=Decimal('250.00'),
        )

        summary = build_summary(self.alice, 'camera')

        self.assertEqual(Decimal(summary['spent']), Decimal('250.00'))

    def test_summary_is_empty_without_cards(self):
        summary = build_summary(self.alice, 'camera')

        self.assertEqual(summary['total'], 0)
        self.assertEqual(Decimal(summary['spent']), Decimal('0'))

class GearApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def test_create_camera_assigns_owner_and_normalizes_name(self):
        response = self.client.post(
            '/api/knowledge/cameras/',
            {'name': '  Nikon FM2  ', 'status': 'in_use'},
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        camera = Camera.objects.get()
        self.assertEqual(camera.user, self.alice)
        self.assertEqual(camera.name, 'Nikon FM2')

    def test_duplicate_camera_name_returns_400(self):
        Camera.objects.create(user=self.alice, name='Nikon FM2')

        response = self.client.post(
            '/api/knowledge/cameras/', {'name': 'nikon fm2'}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('name', response.data)

    def test_duplicate_check_ignores_own_record_on_update(self):
        camera = Camera.objects.create(user=self.alice, name='Nikon FM2')

        response = self.client.patch(
            f'/api/knowledge/cameras/{camera.id}/',
            {'notes': 'ok'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)

    def test_cameras_are_isolated_by_user(self):
        Camera.objects.create(user=self.alice, name='Nikon FM2')
        Camera.objects.create(user=self.bob, name='Mamiya RB67')

        response = self.client.get('/api/knowledge/cameras/')

        names = [row['name'] for row in response.data]
        self.assertEqual(names, ['Nikon FM2'])

    def test_gear_multi_filters_by_status_and_condition(self):
        Camera.objects.create(
            user=self.alice, name='A', status='in_use', condition='good'
        )
        Camera.objects.create(
            user=self.alice, name='B', status='broken', condition='poor'
        )
        Camera.objects.create(
            user=self.alice, name='C', status='sold', condition='good'
        )

        by_status = self.client.get(
            '/api/knowledge/cameras/?status=in_use&status=broken'
        )
        self.assertEqual(
            {row['name'] for row in by_status.data}, {'A', 'B'}
        )

        across = self.client.get(
            '/api/knowledge/cameras/?status=in_use&condition=good'
        )
        self.assertEqual([row['name'] for row in across.data], ['A'])

    def test_detail_of_foreign_card_is_not_found(self):
        foreign = Camera.objects.create(user=self.bob, name='Mamiya RB67')

        response = self.client.get(f'/api/knowledge/cameras/{foreign.id}/')

        self.assertEqual(response.status_code, 404)

    def test_lenses_endpoint_works(self):
        response = self.client.post(
            '/api/knowledge/lenses/',
            {'name': 'Nikkor 50mm f/1.4', 'lens_type': 'prime', 'focal_min': 50},
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(Lens.objects.get().focal_min, 50)

    def test_overview_returns_rows_and_summary(self):
        make_scan(self.alice, date(2024, 1, 1), camera='Nikon FM2')
        Camera.objects.create(
            user=self.alice,
            name='Nikon FM2',
            status='in_use',
            purchase_price=Decimal('1000.00'),
        )

        response = self.client.get('/api/knowledge/overview/?kind=camera')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['kind'], 'camera')
        self.assertEqual(response.data['summary']['total'], 1)
        row = response.data['rows'][0]
        self.assertEqual(row['name'], 'Nikon FM2')
        self.assertEqual(row['count'], 1)
        self.assertEqual(row['first_use'], date(2024, 1, 1))
        self.assertEqual(row['card']['purchase_price'], '1000.00')

    def test_overview_kind_lens(self):
        make_scan(self.alice, date(2024, 1, 1), lenses='Nikkor 50, Nikkor 85')

        response = self.client.get('/api/knowledge/overview/?kind=lens')

        self.assertEqual(response.data['kind'], 'lens')
        self.assertEqual(len(response.data['rows']), 2)

    def test_delete_camera(self):
        camera = Camera.objects.create(user=self.alice, name='Nikon FM2')

        response = self.client.delete(f'/api/knowledge/cameras/{camera.id}/')

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Camera.objects.exists())

    def test_gear_requires_authentication(self):
        self.client.force_authenticate(user=None)

        self.assertEqual(self.client.get('/api/knowledge/cameras/').status_code, 401)
        self.assertEqual(self.client.get('/api/knowledge/overview/').status_code, 401)


class GearScanSuggestionsTests(APITestCase):
    """Подсказки в форме скана: история съёмок + сохранённые карточки."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def test_manual_camera_is_offered_in_scan_form(self):
        Camera.objects.create(user=self.alice, name='Nikon F3')
        make_scan(self.alice, date(2024, 1, 1), camera='Zenit 12XP')

        response = self.client.get('/api/scans/cameras/')

        self.assertEqual(response.data, ['Nikon F3', 'Zenit 12XP'])

    def test_camera_spellings_are_merged_by_normalized_key(self):
        Camera.objects.create(user=self.alice, name='Nikon F3')
        make_scan(self.alice, date(2024, 1, 1), camera='nikon f3')

        response = self.client.get('/api/scans/cameras/')

        self.assertEqual(response.data, ['Nikon F3'])

    def test_empty_camera_values_are_not_suggested(self):
        make_scan(self.alice, date(2024, 1, 1), camera=None)
        make_scan(self.alice, date(2024, 1, 2), camera='')

        response = self.client.get('/api/scans/cameras/')

        self.assertEqual(response.data, [])

    def test_manual_lens_is_offered_in_scan_form(self):
        Lens.objects.create(user=self.alice, name='Nikkor 85')
        make_scan(self.alice, date(2024, 1, 1), lenses='Nikkor 50, Nikkor 50')

        response = self.client.get('/api/scans/lenses/')

        self.assertEqual(response.data, ['Nikkor 50', 'Nikkor 85'])

    def test_other_users_gear_is_not_suggested(self):
        Camera.objects.create(user=self.bob, name='Mamiya RB67')

        response = self.client.get('/api/scans/cameras/')

        self.assertEqual(response.data, [])


class GearXlsxTests(APITestCase):
    """Экспорт, шаблон импорта и импорт карточек техники."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    @staticmethod
    def load(response):
        return load_workbook(BytesIO(response.content))

    def test_export_has_english_headers_and_values(self):
        Camera.objects.create(
            user=self.alice,
            name='Nikon FM2',
            brand='Nikon',
            format='135',
            mount='Nikon F',
            years='1977–2001',
            serial_number='N1234567',
            status='sold',
            condition='good',
            purchase_date=date(2024, 6, 15),
            purchase_price=Decimal('18000.00'),
            notes='Bought used',
        )

        response = self.client.get('/api/knowledge/cameras/export_xlsx/')

        self.assertEqual(response.status_code, 200)
        ws = self.load(response).active
        headers = [cell.value for cell in ws[1]]
        self.assertEqual(headers[0], 'No.')
        self.assertEqual(headers[1], 'Name')
        self.assertIn('Purchase price', headers)

        row = [cell.value for cell in ws[2]]
        self.assertEqual(row[0], 1)
        data = dict(zip(headers[1:], row[1:]))
        self.assertEqual(data['Name'], 'Nikon FM2')
        self.assertEqual(data['Format'], '135')
        self.assertEqual(data['Status'], 'Sold')
        self.assertEqual(data['Condition'], 'Good')
        self.assertEqual(data['Purchase date'], '15.06.2024')
        self.assertEqual(float(data['Purchase price']), 18000.0)
        self.assertEqual(data['Years'], '1977–2001')

    def test_export_maps_borrowed_status_label(self):
        """«Взял на тест» выгружается как Borrowed, а не кодом."""
        Camera.objects.create(
            user=self.alice, name='Nikkor 85mm f/1.8', status='borrowed'
        )

        response = self.client.get('/api/knowledge/cameras/export_xlsx/')

        ws = self.load(response).active
        headers = [cell.value for cell in ws[1]]
        row = [cell.value for cell in ws[2]]
        data = dict(zip(headers[1:], row[1:]))
        self.assertEqual(data['Status'], 'Borrowed')

    def test_import_accepts_borrowed_status(self):
        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {
                'items': [{'name': 'Jupiter 37A', 'status': 'On loan'}],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 1)
        self.assertEqual(Camera.objects.get().status, 'borrowed')

    def test_export_is_isolated_by_user(self):
        Camera.objects.create(user=self.bob, name='Mamiya RB67')

        response = self.client.get('/api/knowledge/cameras/export_xlsx/')

        ws = self.load(response).active
        names = [row[1].value for row in ws.iter_rows(min_row=2)]
        self.assertEqual(names, [])

    def test_template_has_headers_dropdowns_and_instructions(self):
        response = self.client.get('/api/knowledge/lenses/import_template/')

        self.assertEqual(response.status_code, 200)
        wb = self.load(response)
        ws = wb.active
        headers = [cell.value for cell in ws[1]]
        self.assertEqual(headers[0], 'Name')
        self.assertIn('Lens type', headers)
        self.assertIn('Aperture from', headers)
        self.assertIn('Max aperture', headers)
        self.assertIn('Instructions', wb.sheetnames)
        self.assertTrue(ws.data_validations.dataValidation)
        # Статус «взял на тест» доступен и в выпадающем списке шаблона.
        status_values = [
            value
            for validation in ws.data_validations.dataValidation
            for value in (validation.formula1 or '').strip('"').split(',')
        ]
        self.assertIn('Borrowed', status_values)

    def test_import_append_dry_run_writes_nothing(self):
        Camera.objects.create(user=self.alice, name='Nikon FM2')

        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {
                'items': [
                    {'name': 'Nikon FM2'},
                    {'name': 'Mamiya RB67', 'format': '120'},
                ],
                'mode': 'append',
                'dry_run': True,
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['created'], 1)
        self.assertEqual(response.data['skipped'], 1)
        self.assertEqual(response.data['errors'], [])
        self.assertEqual(Camera.objects.count(), 1)

    def test_import_append_creates_and_skips_existing(self):
        Camera.objects.create(user=self.alice, name='Nikon FM2')

        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {
                'items': [
                    {'name': 'nikon  fm2'},
                    {'name': 'Mamiya RB67', 'format': '120',
                     'years': '1970–1995'},
                ],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 1)
        self.assertEqual(response.data['skipped'], 1)
        self.assertTrue(Camera.objects.filter(name='Mamiya RB67').exists())
        self.assertEqual(
            Camera.objects.get(name='Mamiya RB67').format, '120'
        )
        self.assertEqual(
            Camera.objects.get(name='Mamiya RB67').years, '1970–1995'
        )

    def test_import_merges_legacy_year_columns(self):
        """Старые файлы с «Year from»/«Year to» не теряют данные."""
        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {
                'items': [
                    {'name': 'Zenit E', 'year_from': '1965', 'year_to': '1982'},
                    {'name': 'Kyiv 4', 'year_from': '1957'},
                ],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 2)
        self.assertEqual(Camera.objects.get(name='Zenit E').years, '1965–1982')
        self.assertEqual(Camera.objects.get(name='Kyiv 4').years, '1957')

    def test_import_replace_deletes_and_recreates(self):
        Camera.objects.create(user=self.alice, name='Old camera')

        dry = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {
                'items': [{'name': 'New camera'}],
                'mode': 'replace',
                'dry_run': True,
            },
            format='json',
        )
        self.assertEqual(dry.data['will_delete'], 1)
        self.assertEqual(Camera.objects.count(), 1)

        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {'items': [{'name': 'New camera'}], 'mode': 'replace'},
            format='json',
        )

        self.assertEqual(response.data['created'], 1)
        self.assertEqual(response.data['deleted'], 1)
        self.assertEqual(
            list(Camera.objects.values_list('name', flat=True)),
            ['New camera'],
        )

    def test_import_replace_keeps_data_when_no_valid_rows(self):
        Camera.objects.create(user=self.alice, name='Nikon FM2')

        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {'items': [{'name': ''}], 'mode': 'replace'},
            format='json',
        )

        self.assertEqual(response.data['created'], 0)
        self.assertEqual(response.data['deleted'], 0)
        self.assertEqual(len(response.data['errors']), 1)
        self.assertTrue(Camera.objects.filter(name='Nikon FM2').exists())

    def test_import_row_errors(self):
        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {
                'items': [
                    {'name': ''},
                    {'name': 'A', 'status': 'unknown'},
                    {'name': 'B', 'purchase_date': 'not-a-date'},
                    {'name': 'C', 'purchase_price': '-5'},
                    {'name': 'D' * 101},
                    {'name': 'E', 'years': 'X' * 51},
                ],
                'mode': 'append',
                'dry_run': True,
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 0)
        self.assertEqual(
            [error['row'] for error in response.data['errors']],
            [1, 2, 3, 4, 5, 6],
        )

    def test_import_detects_duplicates_within_file(self):
        response = self.client.post(
            '/api/knowledge/cameras/import_excel/',
            {
                'items': [{'name': 'Nikon FM2'}, {'name': ' nikon  fm2 '}],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 1)
        self.assertEqual(len(response.data['errors']), 1)
        self.assertIn('Дубликат', response.data['errors'][0]['message'])

    def test_import_lens_fields(self):
        response = self.client.post(
            '/api/knowledge/lenses/import_excel/',
            {
                'items': [
                    {
                        'name': 'Nikkor 85mm f/1.8',
                        'lens_type': 'Prime',
                        'focal_min': 85,
                        'focal_max': 85,
                        'aperture_max': 1.8,
                        'status': 'In use',
                        'condition': 'Good',
                    }
                ],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 1)
        lens = Lens.objects.get()
        self.assertEqual(lens.lens_type, 'prime')
        self.assertEqual(lens.focal_min, 85)
        self.assertEqual(lens.aperture_max, Decimal('1.8'))
        self.assertEqual(lens.status, 'in_use')
        self.assertEqual(lens.condition, 'good')

    def test_import_lens_aperture_range(self):
        """У зума диафрагма задаётся диапазоном: f/3.5–4.5."""
        response = self.client.post(
            '/api/knowledge/lenses/import_excel/',
            {
                'items': [
                    {
                        'name': 'Nikkor 28-105mm f/3.5-4.5 D',
                        'lens_type': 'Zoom',
                        'focal_min': 28,
                        'focal_max': 105,
                        'aperture_min': 3.5,
                        'aperture_max': 4.5,
                    }
                ],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 1)
        lens = Lens.objects.get()
        self.assertEqual(lens.aperture_min, Decimal('3.5'))
        self.assertEqual(lens.aperture_max, Decimal('4.5'))

    def test_import_rejects_two_decimal_aperture(self):
        response = self.client.post(
            '/api/knowledge/lenses/import_excel/',
            {
                'items': [{'name': 'Lens', 'aperture_max': 1.45}],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 0)
        self.assertEqual(len(response.data['errors']), 1)

    def test_import_rejects_inverted_focal_range(self):
        response = self.client.post(
            '/api/knowledge/lenses/import_excel/',
            {
                'items': [
                    {'name': 'Lens', 'focal_min': 200, 'focal_max': 50}
                ],
                'mode': 'append',
            },
            format='json',
        )

        self.assertEqual(response.data['created'], 0)
        self.assertEqual(len(response.data['errors']), 1)

    def test_import_is_isolated_by_user(self):
        Lens.objects.create(user=self.bob, name='Mamiya 80mm')

        response = self.client.post(
            '/api/knowledge/lenses/import_excel/',
            {'items': [{'name': 'Nikkor 50mm'}], 'mode': 'replace'},
            format='json',
        )

        self.assertEqual(response.data['deleted'], 0)
        self.assertTrue(Lens.objects.filter(user=self.bob).exists())
        self.assertTrue(Lens.objects.filter(user=self.alice).exists())

    def test_export_import_round_trip(self):
        Lens.objects.create(
            user=self.alice,
            name='Nikkor 85mm f/1.8',
            brand='Nikon',
            focal_min=85,
            focal_max=85,
            aperture_max=Decimal('1.8'),
            lens_type='prime',
            status='in_use',
            condition='good',
            purchase_date=date(2024, 6, 15),
            purchase_price=Decimal('12000.00'),
        )

        exported = self.client.get('/api/knowledge/lenses/export_xlsx/')
        ws = self.load(exported).active
        headers = [cell.value for cell in ws[1]]
        row = [cell.value for cell in ws[2]]
        exported_row = dict(zip(headers, row))

        # Фронтенд маппит английские заголовки в имена полей — повторяем это.
        header_to_field = {header: field for field, header in LENS_COLUMNS}
        items = [
            {
                header_to_field.get(key, key): value
                for key, value in exported_row.items()
                if key != 'No.'
            }
        ]

        response = self.client.post(
            '/api/knowledge/lenses/import_excel/',
            {'items': items, 'mode': 'replace'},
            format='json',
        )

        self.assertEqual(response.data['created'], 1)
        self.assertEqual(response.data['errors'], [])
        lens = Lens.objects.get()
        self.assertEqual(lens.name, 'Nikkor 85mm f/1.8')
        self.assertEqual(lens.lens_type, 'prime')
        self.assertEqual(lens.focal_min, 85)
        self.assertEqual(lens.aperture_max, Decimal('1.8'))
        self.assertEqual(lens.purchase_price, Decimal('12000.00'))
        self.assertEqual(lens.purchase_date, date(2024, 6, 15))



