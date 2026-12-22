# backend\materials\tests.py
# Тесты приложения materials.
from datetime import date
from decimal import Decimal
from io import BytesIO, StringIO
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase
from django.utils import translation
from openpyxl import load_workbook
from rest_framework.test import APITestCase

from .chemical_type_names import (
    NAME_EN_MAP,
    STANDARD_TYPES,
    normalize_type_name,
)
from .import_service import import_chemicals, import_films
from .models import ChemicalProduct, ChemicalType, ChemicalUsage, FilmStock
from .serializers import ChemicalProductSerializer
from .xlsx_service import build_films_workbook


def make_user(username):
    return User.objects.create_user(
        username=username,
        password='StrongPass!234',
        email=f'{username}@example.com',
    )


def make_film(user, name='HP5', **overrides):
    data = {
        'user': user,
        'name': name,
        'iso': 400,
        'format': '135',
        'film_type': 'negative',
        'color_type': 'bw',
        'quantity': 2,
    }
    data.update(overrides)
    return FilmStock.objects.create(**data)


def make_chemical(user, chemical_type, name='D-76', **overrides):
    data = {
        'user': user,
        'name': name,
        'chemical_type': chemical_type,
        'accounting_type': 'volume',
        'state': 'liquid',
        'initial_quantity': '1000',
        'quantity': '1000',
        'unit': 'ml',
    }
    data.update(overrides)
    return ChemicalProduct.objects.create(**data)


class FilmStockApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def test_filters_and_filter_options_are_user_scoped(self):
        make_film(self.alice, name='HP5', format='135', quantity=2)
        make_film(
            self.alice,
            name='Portra',
            format='120',
            color_type='color',
            quantity=1,
        )
        make_film(self.bob, name='Tri-X', format='120')

        response = self.client.get('/api/materials/films/?film_format=120')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([film['name'] for film in response.data['results']], ['Portra'])

        options = self.client.get('/api/materials/films/filter_options/')
        self.assertEqual(options.status_code, 200)
        self.assertEqual(set(options.data['formats']), {'135', '120'})
        self.assertEqual(set(options.data['film_types']), {'negative'})

    def test_films_multi_filters(self):
        make_film(
            self.alice, name='A', format='135', film_type='negative', color_type='bw'
        )
        make_film(
            self.alice, name='B', format='120', film_type='reversal', color_type='color'
        )
        make_film(
            self.alice, name='C', format='135', film_type='negative', color_type='color'
        )

        by_formats = self.client.get(
            '/api/materials/films/?film_format=120&film_format=135'
        )
        self.assertEqual(
            {film['name'] for film in by_formats.data['results']},
            {'A', 'B', 'C'},
        )

        across = self.client.get(
            '/api/materials/films/?film_format=135&film_type=negative&color_type=color'
        )
        self.assertEqual(
            [film['name'] for film in across.data['results']], ['C']
        )

        by_colors = self.client.get(
            '/api/materials/films/?color_type=color&color_type=bw'
        )
        self.assertEqual(by_colors.data['count'], 3)

    def test_films_filter_by_iso_and_filter_options(self):
        make_film(self.alice, name='Slow', iso=100)
        make_film(self.alice, name='Mid', iso=400)
        make_film(self.alice, name='Fast', iso=800)
        make_film(self.alice, name='Fast 120', iso=800, format='120')

        by_iso = self.client.get('/api/materials/films/?iso=400&iso=800')
        self.assertEqual(
            {film['name'] for film in by_iso.data['results']},
            {'Mid', 'Fast', 'Fast 120'},
        )

        across = self.client.get(
            '/api/materials/films/?iso=800&film_format=120'
        )
        self.assertEqual(
            [film['name'] for film in across.data['results']],
            ['Fast 120'],
        )

        options = self.client.get('/api/materials/films/filter_options/')
        self.assertEqual(options.data['isos'], ['100', '400', '800'])

    @patch('notifications.tasks.notify_film_spent_task.delay')
    def test_use_one_decrements_and_removes_last_item(self, notify_mock):
        film = make_film(self.alice, quantity=2)

        response = self.client.post(f'/api/materials/films/{film.pk}/use_one/')

        self.assertEqual(response.status_code, 200)
        film.refresh_from_db()
        self.assertEqual(film.quantity, 1)

        response = self.client.post(f'/api/materials/films/{film.pk}/use_one/')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(FilmStock.objects.filter(pk=film.pk).exists())

    def test_user_cannot_access_another_users_film(self):
        bob_film = make_film(self.bob)

        response = self.client.get(f'/api/materials/films/{bob_film.pk}/')

        self.assertEqual(response.status_code, 404)

class ChemicalApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.bob = make_user('bob')
        cls.chemical_type = ChemicalType.objects.create(name='Developer')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def chemical_payload(self, **overrides):
        payload = {
            'name': 'D-76',
            'brand': 'Kodak',
            'chemical_type': self.chemical_type.pk,
            'accounting_type': 'volume',
            'state': 'liquid',
            'initial_quantity': '1000',
            'quantity': '1000',
            'unit': 'ml',
            'is_working_solution': True,
            'dilution_ratio': '1:9',
        }
        payload.update(overrides)
        return payload

    def test_create_normalizes_dilution_ratio(self):
        response = self.client.post(
            '/api/materials/chemicals/', self.chemical_payload(), format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['dilution_ratio'], '1+9')
        self.assertEqual(
            ChemicalProduct.objects.get(pk=response.data['id']).dilution_ratio,
            '1+9',
        )

    @patch('notifications.tasks.notify_chemical_spent_task.delay')
    def test_volume_usage_decrements_quantity_and_creates_history(self, notify_mock):
        chemical = make_chemical(self.alice, self.chemical_type)

        response = self.client.post(
            f'/api/materials/chemicals/{chemical.pk}/use_chemical/',
            {'amount_used': '250', 'process_type': 'bw'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        chemical.refresh_from_db()
        self.assertEqual(chemical.quantity, 750)
        self.assertEqual(ChemicalUsage.objects.filter(chemical=chemical).count(), 1)
        usage = ChemicalUsage.objects.get(chemical=chemical)
        self.assertEqual(usage.unit, 'ml')
        self.assertEqual(usage.amount_used, 250)

    @patch('notifications.tasks.notify_chemical_spent_task.delay')
    def test_insufficient_quantity_returns_400_and_does_not_create_history(
        self, notify_mock
    ):
        chemical = make_chemical(self.alice, self.chemical_type, quantity='100')

        response = self.client.post(
            f'/api/materials/chemicals/{chemical.pk}/use_chemical/',
            {'amount_used': '101'},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        chemical.refresh_from_db()
        self.assertEqual(chemical.quantity, 100)
        self.assertFalse(ChemicalUsage.objects.filter(chemical=chemical).exists())

    @patch('notifications.tasks.notify_chemical_spent_task.delay')
    def test_resource_usage_increments_current_uses(self, notify_mock):
        chemical = make_chemical(
            self.alice,
            self.chemical_type,
            name='Developer working solution',
            accounting_type='resource',
            max_uses=3,
            current_uses=0,
            initial_quantity='1',
            quantity='1',
            is_working_solution=True,
        )

        response = self.client.post(
            f'/api/materials/chemicals/{chemical.pk}/use_chemical/',
            {},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        chemical.refresh_from_db()
        self.assertEqual(chemical.current_uses, 1)
        self.assertEqual(chemical.quantity, Decimal('0.99'))

    def test_filters_and_user_isolation(self):
        make_chemical(
            self.alice,
            self.chemical_type,
            name='Volume developer',
            is_working_solution=False,
        )
        make_chemical(
            self.alice,
            self.chemical_type,
            name='Working developer',
            is_working_solution=True,
            dilution_ratio='1:1',
        )
        make_chemical(
            self.bob,
            self.chemical_type,
            name='Bob developer',
            is_working_solution=True,
        )

        response = self.client.get(
            '/api/materials/chemicals/?is_working_solution=true'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            {item['name'] for item in response.data['results']},
            {'Working developer'},
        )

        bob_response = self.client.get(
            f'/api/materials/chemicals/{ChemicalProduct.objects.get(name="Bob developer").pk}/'
        )
        self.assertEqual(bob_response.status_code, 404)

    def test_chemicals_multi_filters(self):
        make_chemical(
            self.alice,
            self.chemical_type,
            name='Powder resource',
            state='powder',
            accounting_type='resource',
            is_working_solution=False,
        )
        make_chemical(
            self.alice,
            self.chemical_type,
            name='Liquid working',
            state='liquid',
            accounting_type='volume',
            is_working_solution=True,
        )

        by_state = self.client.get(
            '/api/materials/chemicals/?state=powder&state=liquid'
        )
        self.assertEqual(by_state.data['count'], 2)

        across = self.client.get(
            '/api/materials/chemicals/?state=liquid&accounting_type=volume'
        )
        self.assertEqual(
            [item['name'] for item in across.data['results']],
            ['Liquid working'],
        )

        by_solution = self.client.get(
            '/api/materials/chemicals/?is_working_solution=true&is_working_solution=false'
        )
        self.assertEqual(by_solution.data['count'], 2)

class MaterialsImportTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.chemical_type = ChemicalType.objects.create(name='Developer')

    def test_film_import_dry_run_and_append(self):
        rows = [
            {
                'name': 'HP5',
                'iso': '400',
                'format': '135',
                'film_type': 'Negative',
                'color_type': 'B&W',
                'quantity': '2',
            }
        ]

        dry_run = import_films(self.alice, rows, dry_run=True)
        self.assertEqual(dry_run['created'], 1)
        self.assertFalse(FilmStock.objects.filter(user=self.alice).exists())

        result = import_films(self.alice, rows)
        self.assertEqual(result['created'], 1)
        film = FilmStock.objects.get(user=self.alice, name='HP5')
        self.assertEqual(film.format, '135')
        self.assertEqual(film.quantity, 2)

    def test_film_import_accepts_month_expiry(self):
        """Срок годности пишут месяцем и годом: плёнка годна до конца месяца."""
        rows = [
            {
                'name': 'HP5',
                'iso': '400',
                'format': '135',
                'film_type': 'Negative',
                'color_type': 'B&W',
                'quantity': '1',
                'expiry_date': '05.2027',
            }
        ]

        result = import_films(self.alice, rows)

        self.assertEqual(result['errors'], [])
        film = FilmStock.objects.get(user=self.alice, name='HP5')
        self.assertEqual(film.expiry_date, date(2027, 5, 31))

    def test_film_export_writes_month_expiry(self):
        FilmStock.objects.create(
            user=self.alice,
            name='HP5',
            iso=400,
            format='135',
            film_type='negative',
            color_type='bw',
            quantity=1,
            expiry_date=date(2027, 5, 31),
        )

        ws = build_films_workbook(user=self.alice).active
        headers = [cell.value for cell in ws[1]]
        row = [cell.value for cell in ws[2]]
        data = dict(zip(headers[1:], row[1:]))

        # В файле — та же точность, что на коробке: месяц и год.
        self.assertEqual(data['Expiry date'], '05.2027')

    def test_chemical_import_normalizes_dilution(self):
        rows = [
            {
                'name': 'D-76',
                'chemical_type': 'Developer',
                'state': 'Liquid',
                'accounting_type': 'Volume',
                'unit': 'ml',
                'quantity': '1000',
                'is_working_solution': 'Yes',
                'dilution_ratio': '1:9',
            }
        ]

        result = import_chemicals(self.alice, rows)

        self.assertEqual(result['created'], 1)
        self.assertEqual(result['errors'], [])
        chemical = ChemicalProduct.objects.get(user=self.alice, name='D-76')
        self.assertEqual(chemical.dilution_ratio, '1+9')
        self.assertTrue(chemical.is_working_solution)

    def test_chemical_import_skips_duplicate_in_append_mode(self):
        row = {
            'name': 'D-76',
            'chemical_type': 'Developer',
            'state': 'Liquid',
            'accounting_type': 'Volume',
            'unit': 'ml',
            'quantity': '1000',
        }

        first = import_chemicals(self.alice, [row])
        second = import_chemicals(self.alice, [row])

        self.assertEqual(first['created'], 1)
        self.assertEqual(second['created'], 0)
        self.assertEqual(second['skipped'], 1)

    def test_import_accepts_english_values(self):
        film_rows = [
            {
                'name': 'HP5',
                'iso': '400',
                'format': '135',
                'film_type': 'Negative',
                'color_type': 'B&W',
                'quantity': '1',
            }
        ]
        chem_rows = [
            {
                'name': 'D-76',
                'chemical_type': 'Developer',
                'state': 'Liquid',
                'accounting_type': 'Volume',
                'unit': 'ml',
                'quantity': '1000',
            }
        ]

        with translation.override('en'):
            films_result = import_films(self.alice, film_rows)
            chems_result = import_chemicals(self.alice, chem_rows)

        self.assertEqual(films_result['created'], 1)
        self.assertEqual(films_result['errors'], [])
        self.assertEqual(chems_result['created'], 1)
        self.assertEqual(chems_result['errors'], [])
        film = FilmStock.objects.get(user=self.alice, name='HP5')
        self.assertEqual(film.film_type, 'negative')
        self.assertEqual(film.color_type, 'bw')
class MaterialsPaginationDashboardTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.chemical_type = ChemicalType.objects.create(name='Developer')

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def test_films_are_paginated(self):
        for index, name in enumerate(['Alpha', 'Beta', 'Gamma'], start=1):
            make_film(self.alice, name=name, quantity=index)

        response = self.client.get('/api/materials/films/?per_page=2&page=1')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 3)
        self.assertEqual(len(response.data['results']), 2)
        self.assertIn('next', response.data)

    def test_films_per_page_all_returns_flat_list(self):
        for name in ['Alpha', 'Beta', 'Gamma']:
            make_film(self.alice, name=name)

        response = self.client.get('/api/materials/films/?per_page=all')

        self.assertEqual(response.status_code, 200)
        # «Показать всё» — плоский список вместо страницы с count/results.
        self.assertIsInstance(response.data, list)
        self.assertEqual(len(response.data), 3)

    def test_film_dashboard_shows_month_expiry(self):
        """В дайджесте срок годности — месяц и год, как на коробке."""
        make_film(
            self.alice, name='HP5', quantity=1, expiry_date=date(2027, 5, 31)
        )

        response = self.client.get('/api/materials/films/dashboard_stats/')

        alerts = {
            alert['key']: alert['items'] for alert in response.data['alerts']
        }
        self.assertIn('до 05/2027', alerts['low_stock'][0]['meta'])

    def test_films_dashboard_uses_filters_but_ignores_page(self):
        make_film(
            self.alice,
            name='Alpha',
            format='135',
            color_type='bw',
            quantity=2,
            price_per_roll='100.00',
        )
        make_film(
            self.alice,
            name='Beta',
            format='135',
            color_type='color',
            quantity=3,
            price_per_roll='200.00',
        )
        make_film(
            self.alice,
            name='Gamma',
            format='120',
            quantity=5,
        )

        response = self.client.get(
            '/api/materials/films/dashboard_stats/'
            '?film_format=135&page=2&per_page=1'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['scope'], 'filtered')
        self.assertEqual(response.data['filtered_count'], 2)
        self.assertEqual(response.data['total_count'], 3)
        self.assertEqual(response.data['total_units'], 5)
        self.assertEqual(len(response.data['groups']), 1)
        group = response.data['groups'][0]
        self.assertEqual(group['key'], '135')
        self.assertEqual(group['units'], 5)
        self.assertEqual(group['color_units'], 3)
        self.assertEqual(group['bw_units'], 2)
        self.assertEqual(group['value'], 800.0)

    def test_chemicals_are_paginated(self):
        for index, name in enumerate(['Alpha', 'Beta', 'Gamma'], start=1):
            make_chemical(
                self.alice,
                self.chemical_type,
                name=name,
                quantity=str(index * 100),
                initial_quantity='1000',
            )

        response = self.client.get(
            '/api/materials/chemicals/?per_page=2&page=1'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 3)
        self.assertEqual(len(response.data['results']), 2)

    def test_chemicals_dashboard_uses_filters(self):
        make_chemical(
            self.alice,
            self.chemical_type,
            name='Working',
            is_working_solution=True,
            quantity='500',
            initial_quantity='1000',
        )
        make_chemical(
            self.alice,
            self.chemical_type,
            name='Concentrate',
            is_working_solution=False,
            quantity='1000',
            initial_quantity='1000',
        )

        response = self.client.get(
            '/api/materials/chemicals/dashboard_stats/'
            '?is_working_solution=true&page=1&per_page=1'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['scope'], 'filtered')
        self.assertEqual(response.data['filtered_count'], 1)
        self.assertEqual(response.data['total_count'], 2)
        self.assertEqual(response.data['groups'][0]['working'], 1)
        self.assertAlmostEqual(
            response.data['groups'][0]['remaining_percentage'], 50.0
        )

    def test_chemicals_dashboard_handles_resource_accounting(self):
        make_chemical(
            self.alice,
            self.chemical_type,
            name='Resource',
            accounting_type='resource',
            max_uses=4,
            current_uses=2,
            quantity='1',
            initial_quantity='1',
        )

        response = self.client.get(
            '/api/materials/chemicals/dashboard_stats/'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['filtered_count'], 1)
        self.assertEqual(response.data['groups'][0]['remaining_percentage'], 50.0)


    def test_films_export_respects_filters(self):
        make_film(self.alice, name='Alpha', format='135')
        make_film(self.alice, name='Beta', format='120')

        response = self.client.get(
            '/api/materials/films/export_xlsx/?film_format=135'
        )

        self.assertEqual(response.status_code, 200)
        workbook = load_workbook(BytesIO(response.content))
        sheet = workbook['Films']
        names = [
            row[1]
            for row in sheet.iter_rows(min_row=2, values_only=True)
            if row[1]
        ]
        self.assertEqual(names, ['Alpha'])

    def test_chemical_alerts_include_product_context(self):
        make_chemical(
            self.alice,
            self.chemical_type,
            name='D-76',
            brand='Kodak',
            state='powder',
            quantity='100',
            initial_quantity='1000',
            unit='g',
            storage_location='Шкаф',
        )

        response = self.client.get(
            '/api/materials/chemicals/dashboard_stats/'
        )

        self.assertEqual(response.status_code, 200)
        item = response.data['alerts'][0]['items'][0]
        self.assertEqual(item['label'], 'D-76')
        self.assertIn('Kodak', item['meta'])
        self.assertIn('Developer', item['meta'])
        self.assertIn('Порошок', item['meta'])
        self.assertIn('Шкаф', item['meta'])
        self.assertIn('10.0%', item['meta'])


class ChemicalTypeLanguageTests(APITestCase):
    """Двуязычный справочник типов химикатов (name / name_en)."""

    @classmethod
    def setUpTestData(cls):
        cls.alice = make_user('alice')
        cls.chem_type = ChemicalType.objects.create(
            name='Проявитель (Ч/Б)', name_en='Developer (B&W)'
        )

    def setUp(self):
        self.client.force_authenticate(self.alice)

    def test_display_name_falls_back_to_russian(self):
        self.assertEqual(self.chem_type.display_name('en'), 'Developer (B&W)')
        self.assertEqual(self.chem_type.display_name('es'), 'Developer (B&W)')
        self.assertEqual(self.chem_type.display_name('ru'), 'Проявитель (Ч/Б)')

        self.chem_type.name_en = ''
        self.assertEqual(self.chem_type.display_name('en'), 'Проявитель (Ч/Б)')

    def test_chemical_types_api_exposes_both_names(self):
        response = self.client.get('/api/materials/chemical-types/')

        self.assertEqual(response.status_code, 200)
        rows = response.data['results'] if 'results' in response.data else response.data
        row = next(item for item in rows if item['id'] == self.chem_type.pk)
        self.assertEqual(row['name'], 'Проявитель (Ч/Б)')
        self.assertEqual(row['name_en'], 'Developer (B&W)')
        self.assertNotIn('description', row)

    def test_serialized_type_name_follows_language(self):
        chemical = make_chemical(self.alice, self.chem_type)
        chemical.refresh_from_db()

        with translation.override('en'):
            data = ChemicalProductSerializer(chemical).data
        self.assertEqual(data['chemical_type_name'], 'Developer (B&W)')

        with translation.override('ru'):
            data = ChemicalProductSerializer(chemical).data
        self.assertEqual(data['chemical_type_name'], 'Проявитель (Ч/Б)')

    def test_import_matches_chemical_type_by_english_name(self):
        rows = [
            {
                'name': 'D-76',
                'chemical_type': 'Unique English Type',
                'state': 'Liquid',
                'accounting_type': 'Volume',
                'unit': 'ml',
                'quantity': '1000',
            }
        ]
        chem_type = ChemicalType.objects.create(
            name='Уникальный тип', name_en='Unique English Type'
        )

        result = import_chemicals(self.alice, rows)

        self.assertEqual(result['created'], 1)
        self.assertEqual(result['errors'], [])
        chemical = ChemicalProduct.objects.get(user=self.alice, name='D-76')
        self.assertEqual(chemical.chemical_type_id, chem_type.pk)



class ChemicalTypeNamesTests(TestCase):
    """Справочник английских названий типов и команда бэкфилла."""

    def run_command(self, *args):
        stdout = StringIO()
        call_command('fill_chemical_type_names', *args, stdout=stdout)
        return stdout.getvalue()

    def test_normalize_handles_dashes_and_spaces(self):
        self.assertEqual(
            normalize_type_name('Стоп\u00a0–\u00a0ванна '),
            'стоп-ванна',
        )
        self.assertEqual(
            normalize_type_name('  Проявитель   (Ч/Б) '),
            'проявитель (ч/б)',
        )
        self.assertEqual(normalize_type_name(None), '')

    def test_seeded_types_have_english_names(self):
        self.assertEqual(
            ChemicalType.objects.get(name='Стоп-ванна').name_en,
            'Stop bath',
        )
        self.assertEqual(
            ChemicalType.objects.get(name='Проявитель (Ч/Б)').name_en,
            'Developer (B&W)',
        )
        self.assertEqual(
            ChemicalType.objects.get(name='Блидер/Фиксаж (C-41)').name_en,
            'Bleach-Fix (C-41)',
        )

    def test_standard_types_exist_with_english_names(self):
        for ru_name, en_name in STANDARD_TYPES:
            with self.subTest(name=ru_name):
                chem_type = ChemicalType.objects.get(name=ru_name)
                self.assertEqual(chem_type.name_en, en_name)
                self.assertEqual(
                    NAME_EN_MAP[normalize_type_name(ru_name)], en_name
                )

    def test_standard_types_are_unique(self):
        keys = [
            normalize_type_name(chem_type.name)
            for chem_type in ChemicalType.objects.all()
        ]

        self.assertEqual(len(keys), len(set(keys)))

    def test_command_fills_missing_english_name(self):
        chem_type = ChemicalType.objects.create(name='Стоп–ванна')

        output = self.run_command()

        chem_type.refresh_from_db()
        self.assertEqual(chem_type.name_en, 'Stop bath')
        self.assertIn('Стоп–ванна -> Stop bath', output)

    def test_command_dry_run_does_not_write(self):
        chem_type = ChemicalType.objects.create(name='Проявитель  (Ч/Б)')

        output = self.run_command('--dry-run')

        chem_type.refresh_from_db()
        self.assertEqual(chem_type.name_en, '')
        self.assertIn('DRY RUN', output)

    def test_command_keeps_custom_translation(self):
        chem_type = ChemicalType.objects.create(
            name='Фиксаж (Ч/Б)', name_en='My Fixer'
        )

        self.run_command()
        chem_type.refresh_from_db()
        self.assertEqual(chem_type.name_en, 'My Fixer')

        self.run_command('--overwrite')
        chem_type.refresh_from_db()
        self.assertEqual(chem_type.name_en, 'Fixer (B&W)')

    def test_command_reports_unknown_types(self):
        ChemicalType.objects.create(name='Секретный реактив')

        output = self.run_command()

        self.assertIn('Секретный реактив', output)
        self.assertIn('Нет английского названия', output)


class ImportDiagnosticsLanguageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = make_user('importer')

    def test_film_diagnostic_is_translated(self):
        with translation.override('en'):
            result = import_films(self.user, [{'iso': 400}])

        message = result['errors'][0]['message']
        self.assertIn('Field', message)
        self.assertIn('name', message)
        self.assertNotIn('Поле', message)

    def test_cell_parse_diagnostic_is_translated(self):
        row = {
            'name': 'HP5',
            'iso': 400,
            'format': '135',
            'film_type': 'negative',
            'color_type': 'bw',
            'quantity': 1,
            'expiry_date': 'not-a-date',
        }
        with translation.override('en'):
            result = import_films(self.user, [row])

        message = result['errors'][0]['message']
        self.assertIn('Invalid date', message)
        self.assertNotIn('Некорректная дата', message)

