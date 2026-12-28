# backend/knowledge/tests_reference.py
from datetime import date
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIClient

from devchart.models import UserRecipe
from materials.models import ChemicalProduct, ChemicalType, FilmStock
from scans.models import Scan, ScanDraft

from .models import Camera, DeveloperCard, FilmCard, LabCard, Lens
from .reference_service import build_reference_overview
from .rename_service import rename_knowledge_value
from .service import build_overview


class ReferenceOverviewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='alice', password='secret123'
        )
        UserRecipe.objects.filter(user=self.user).delete()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.scan = Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 1, 10),
            film='Ilford HP5 Plus 400',
            developer='D-76',
            camera='Nikon FM2',
        )
        ScanDraft.objects.create(
            user=self.user,
            scan_date=date(2026, 2, 1),
            film='Ilford HP5 Plus 400',
            developer='D-76',
        )
        UserRecipe.objects.create(
            user=self.user,
            name='HP5 + D-76',
            film_name='Ilford HP5 Plus 400',
            developer_name='D-76',
        )
        FilmStock.objects.create(
            user=self.user,
            name='Ilford HP5 Plus 400',
            iso=400,
            format='135',
            film_type='negative',
            color_type='bw',
            quantity=12,
        )
        self.chemical_type = ChemicalType.objects.create(name='Проявитель')
        ChemicalProduct.objects.create(
            user=self.user,
            name='D-76',
            chemical_type=self.chemical_type,
            initial_quantity=Decimal('1000'),
            quantity=Decimal('700'),
            unit='ml',
        )
        DeveloperCard.objects.create(
            user=self.user,
            name='D-76',
            rating=5,
            tags=['ч/б', 'классика'],
            notes='Классика',
        )
        FilmCard.objects.create(
            user=self.user,
            name='Ilford HP5 Plus 400',
            iso=400,
            color_type='bw',
            film_type='negative',
            rating=5,
            tags=['репортаж'],
        )

    def test_developer_overview_unions_history_and_cards(self):
        response = self.client.get('/api/knowledge/overview/?kind=developer')
        self.assertEqual(response.status_code, 200)
        rows = {row['name_key']: row for row in response.data['rows']}
        row = rows['d-76']
        self.assertEqual(row['count'], 3)
        self.assertEqual(row['counts']['scans'], 1)
        self.assertEqual(row['counts']['drafts'], 1)
        self.assertEqual(row['counts']['recipes'], 1)
        self.assertEqual(row['card']['rating'], 5)
        self.assertEqual(row['card']['tags'], ['ч/б', 'классика'])

    def test_lab_overview_unions_scans_drafts_and_card_fields(self):
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 4, 1),
            film='Ilford HP5 Plus 400',
            development_type='lab',
            lab_name='Максилаб',
        )
        ScanDraft.objects.create(
            user=self.user,
            scan_date=date(2026, 4, 2),
            film='Ilford HP5 Plus 400',
            development_type='lab',
            lab_name='Максилаб',
        )
        response = self.client.get('/api/knowledge/overview/?kind=lab')
        self.assertEqual(response.status_code, 200)
        rows = {row['name_key']: row for row in response.data['rows']}
        row = rows['максилаб']
        self.assertEqual(row['counts'], {'scans': 1, 'drafts': 1})
        self.assertIsNone(row['card'])
        self.assertEqual(
            self.client.post(
                '/api/knowledge/labs/',
                {
                    'name': 'Максилаб',
                    'address': 'Санкт-Петербург, ул. Примерная, 1',
                    'url': 'https://example.com',
                    'rating': 4,
                    'tags': ['цвет', 'скан'],
                    'notes': 'Быстро сканируют',
                },
                format='json',
            ).status_code,
            201,
        )
        response = self.client.get('/api/knowledge/overview/?kind=lab')
        row = {
            row['name_key']: row for row in response.data['rows']
        }['максилаб']
        self.assertEqual(row['card']['address'], 'Санкт-Петербург, ул. Примерная, 1')
        self.assertEqual(row['card']['url'], 'https://example.com')
        self.assertEqual(row['card']['rating'], 4)
        suggestions = self.client.get('/api/knowledge/suggestions/?kind=lab')
        self.assertIn('Максилаб', suggestions.data)

    def test_lab_card_with_history_suggests_similar_variant(self):
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 4, 3),
            film='Ilford HP5 Plus 400',
            development_type='lab',
            lab_name='Максилаб',
        )
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 4, 4),
            film='Ilford HP5 Plus 400',
            development_type='lab',
            lab_name='Максилаб, СПб',
        )
        LabCard.objects.create(user=self.user, name='Максилаб')
        rows = {
            row['name_key']: row
            for row in build_reference_overview(self.user, 'lab')
        }
        row = rows['максилаб']
        self.assertEqual(row['count'], 1)
        self.assertEqual(row['suggested']['name'], 'Максилаб, СПб')

    def test_lab_duplicate_name_returns_validation_error(self):
        LabCard.objects.create(user=self.user, name='Максилаб')
        response = self.client.post(
            '/api/knowledge/labs/',
            {'name': '  максилаб '},
            format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('name', response.data)

    def test_film_overview_includes_stock_badge_and_prefill_fields(self):
        response = self.client.get('/api/knowledge/overview/?kind=film')
        self.assertEqual(response.status_code, 200)
        rows = {row['name_key']: row for row in response.data['rows']}
        row = rows['ilford hp5 plus 400']
        self.assertEqual(row['counts'], {'scans': 1, 'drafts': 1, 'recipes': 1})
        self.assertEqual(row['stock']['rolls'], 12)
        self.assertEqual(row['stock']['formats'], ['135'])
        self.assertEqual(row['stock']['iso'], 400)
        self.assertEqual(row['stock']['color_type'], 'bw')
        self.assertEqual(row['stock']['film_type'], 'negative')
        self.assertEqual(row['card']['iso'], 400)

    def test_film_stock_breakdown_counts_each_format(self):
        FilmStock.objects.create(
            user=self.user,
            name='Ilford HP5 Plus 400',
            iso=400,
            format='120',
            film_type='negative',
            color_type='bw',
            quantity=1,
        )
        rows = build_reference_overview(self.user, 'film')
        row = next(
            item for item in rows
            if item['name_key'] == 'ilford hp5 plus 400'
        )
        stock = row['stock']
        self.assertEqual(stock['rolls'], 13)
        self.assertEqual(stock['formats'], ['120', '135'])
        self.assertEqual(
            stock['by_format'],
            [
                {'format': '120', 'rolls': 1, 'low': True, 'expired': False},
                {'format': '135', 'rolls': 12, 'low': False, 'expired': False},
            ],
        )
        self.assertTrue(stock['low'])

    def test_suggestions_include_cards_and_history(self):
        DeveloperCard.objects.create(user=self.user, name='Rodinal')
        response = self.client.get('/api/knowledge/suggestions/?kind=developer')
        self.assertEqual(response.status_code, 200)
        self.assertIn('D-76', response.data)
        self.assertIn('Rodinal', response.data)
        film_response = self.client.get('/api/knowledge/suggestions/?kind=film')
        self.assertEqual(film_response.status_code, 200)
        self.assertIn('Ilford HP5 Plus 400', film_response.data)

    def test_duplicate_card_returns_validation_error(self):
        response = self.client.post(
            '/api/knowledge/developers/',
            {'name': '  d-76  '},
            format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('name', response.data)

    def test_film_card_saves_optional_fields(self):
        response = self.client.post(
            '/api/knowledge/films/',
            {
                'name': 'Kodak Portra 400',
                'iso': 400,
                'color_type': 'color',
                'film_type': 'negative',
                'rating': 5,
                'tags': ['цвет', 'портрет', 'цвет'],
                'notes': 'Тёплые тона',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['tags'], ['цвет', 'портрет'])

    def test_old_gear_and_global_reference_endpoints_are_gone(self):
        for url in (
            '/api/gear/overview/?kind=camera',
            '/api/gear/cameras/',
            '/api/films/',
            '/api/developers/',
        ):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 404, url)


class KnowledgeRenameTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='bob', password='secret123'
        )
        UserRecipe.objects.filter(user=self.user).delete()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.scan = Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 1, 10),
            film='HP5',
            developer='D-76',
            camera='Nikon FM2',
            lenses='Nikkor 50/1.4, Nikkor 85/1.8',
        )
        self.draft = ScanDraft.objects.create(
            user=self.user,
            scan_date=date(2026, 2, 1),
            film='HP5',
            developer='D-76',
        )
        self.recipe = UserRecipe.objects.create(
            user=self.user,
            name='HP5 + D-76',
            film_name='HP5',
            developer_name='D-76',
        )
        self.stock = FilmStock.objects.create(
            user=self.user,
            name='HP5',
            iso=400,
            format='135',
            film_type='negative',
            color_type='bw',
            quantity=3,
        )
        chemical_type = ChemicalType.objects.create(name='Проявитель')
        self.product = ChemicalProduct.objects.create(
            user=self.user,
            name='D-76',
            chemical_type=chemical_type,
            initial_quantity=Decimal('1000'),
            quantity=Decimal('700'),
            unit='ml',
        )

    def test_developer_rename_dry_run_and_apply(self):
        dry = self.client.post(
            '/api/knowledge/rename/',
            {
                'field': 'developer',
                'from': '  d-76 ',
                'to': 'Kodak D-76',
                'dry_run': True,
            },
            format='json',
        )
        self.assertEqual(dry.status_code, 200)
        self.assertEqual(dry.data['matched'], 4)
        self.assertEqual(
            dry.data['details'],
            {'scans': 1, 'drafts': 1, 'recipes': 1, 'products': 1},
        )
        self.scan.refresh_from_db()
        self.assertEqual(self.scan.developer, 'D-76')

        applied = self.client.post(
            '/api/knowledge/rename/',
            {
                'field': 'developer',
                'from': 'D-76',
                'to': 'Kodak D-76',
            },
            format='json',
        )
        self.assertEqual(applied.status_code, 200)
        self.scan.refresh_from_db()
        self.draft.refresh_from_db()
        self.recipe.refresh_from_db()
        self.product.refresh_from_db()
        self.assertEqual(self.scan.developer, 'Kodak D-76')
        self.assertEqual(self.draft.developer, 'Kodak D-76')
        self.assertEqual(self.recipe.developer_name, 'Kodak D-76')
        self.assertEqual(self.product.name, 'Kodak D-76')

    def test_film_rename_updates_stock_and_history(self):
        result = rename_knowledge_value(
            self.user, 'film', 'hp5', 'Ilford HP5 Plus 400'
        )
        self.assertEqual(result['updated'], 4)
        self.scan.refresh_from_db()
        self.draft.refresh_from_db()
        self.recipe.refresh_from_db()
        self.stock.refresh_from_db()
        self.assertEqual(self.scan.film, 'Ilford HP5 Plus 400')
        self.assertEqual(self.draft.film, 'Ilford HP5 Plus 400')
        self.assertEqual(self.recipe.film_name, 'Ilford HP5 Plus 400')
        self.assertEqual(self.stock.name, 'Ilford HP5 Plus 400')

    def test_lens_rename_replaces_only_matching_token(self):
        result = rename_knowledge_value(
            self.user, 'lenses', 'Nikkor 50/1.4', 'Nikkor 50mm f/1.4'
        )
        self.assertEqual(result['updated'], 1)
        self.scan.refresh_from_db()
        self.assertEqual(
            self.scan.lenses, 'Nikkor 50mm f/1.4, Nikkor 85/1.8'
        )

    def test_lab_rename_updates_scans_and_drafts(self):
        self.scan.development_type = 'lab'
        self.scan.lab_name = 'Максилаб'
        self.scan.save(update_fields=['development_type', 'lab_name'])
        self.draft.development_type = 'lab'
        self.draft.lab_name = 'Максилаб'
        self.draft.save(update_fields=['development_type', 'lab_name'])

        dry = self.client.post(
            '/api/knowledge/rename/',
            {
                'field': 'lab',
                'from': ' Максилаб ',
                'to': 'Максилаб СПб',
                'dry_run': True,
            },
            format='json',
        )
        self.assertEqual(dry.status_code, 200)
        self.assertEqual(dry.data['matched'], 2)
        self.assertEqual(dry.data['details'], {'scans': 1, 'drafts': 1})

        applied = self.client.post(
            '/api/knowledge/rename/',
            {'field': 'lab', 'from': 'Максилаб', 'to': 'Максилаб СПб'},
            format='json',
        )
        self.assertEqual(applied.status_code, 200)
        self.scan.refresh_from_db()
        self.draft.refresh_from_db()
        self.assertEqual(self.scan.lab_name, 'Максилаб СПб')
        self.assertEqual(self.draft.lab_name, 'Максилаб СПб')

    def test_merge_lab_card_renames_related_records_atomically(self):
        self.scan.development_type = 'lab'
        self.scan.lab_name = 'Максилаб'
        self.scan.save(update_fields=['development_type', 'lab_name'])
        self.draft.development_type = 'lab'
        self.draft.lab_name = 'Максилаб'
        self.draft.save(update_fields=['development_type', 'lab_name'])
        card = LabCard.objects.create(user=self.user, name='Максилаб')

        response = self.client.post(
            '/api/knowledge/merge/',
            {
                'kind': 'lab',
                'card_id': card.id,
                'target_name': 'Максилаб, СПб',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['merged'])
        card.refresh_from_db()
        self.scan.refresh_from_db()
        self.draft.refresh_from_db()
        self.assertEqual(card.name, 'Максилаб, СПб')
        self.assertEqual(self.scan.lab_name, 'Максилаб, СПб')
        self.assertEqual(self.draft.lab_name, 'Максилаб, СПб')
        rows = build_reference_overview(self.user, 'lab')
        self.assertEqual([row['name'] for row in rows], ['Максилаб, СПб'])

    def test_merge_rejects_target_name_of_existing_card(self):
        LabCard.objects.create(user=self.user, name='Максилаб')
        target = LabCard.objects.create(user=self.user, name='Максилаб, СПб')
        response = self.client.post(
            '/api/knowledge/merge/',
            {
                'kind': 'lab',
                'card_id': target.id,
                'target_name': 'Максилаб',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 400)

    def test_reference_overview_similar_suggestion(self):
        scan = Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 3, 1),
            film='HP5',
            developer='Kodak D-76 Professional',
        )
        DeveloperCard.objects.create(
            user=self.user, name='D-76 Professional'
        )
        rows = build_reference_overview(self.user, 'developer')
        row = next(
            item for item in rows
            if item['name_key'] == 'd-76 professional'
        )
        self.assertEqual(row['suggested']['name'], 'Kodak D-76 Professional')
        self.assertEqual(scan.developer, 'Kodak D-76 Professional')



class KnowledgeSpreadsheetTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='spreadsheet-user', password='secret123'
        )
        UserRecipe.objects.filter(user=self.user).delete()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        DeveloperCard.objects.create(
            user=self.user,
            name='D-76',
            rating=5,
            tags=['b&w', 'classic'],
            notes='Classic developer',
        )
        FilmCard.objects.create(
            user=self.user,
            name='Ilford HP5 Plus 400',
            iso=400,
            color_type='bw',
            film_type='negative',
            rating=5,
            tags=['b&w', 'reportage'],
            notes='Flexible film',
        )
        LabCard.objects.create(
            user=self.user,
            name='Photo Lab',
            address='Moscow, Example st. 1',
            url='https://example.com',
            rating=4,
            tags=['color', 'scan'],
            notes='Fast scanning',
        )

    def test_lab_export_template_and_import(self):
        from io import BytesIO

        from openpyxl import load_workbook

        response = self.client.get('/api/knowledge/labs/export_xlsx/')
        self.assertEqual(response.status_code, 200)
        wb = load_workbook(BytesIO(response.content))
        ws = wb.active
        self.assertEqual(
            [cell.value for cell in ws[1]],
            ['No.', 'Name', 'Address', 'URL', 'Rating', 'Tags', 'Notes'],
        )
        self.assertEqual(ws[2][1].value, 'Photo Lab')
        self.assertEqual(ws[2][2].value, 'Moscow, Example st. 1')
        self.assertEqual(ws[2][3].value, 'https://example.com')
        self.assertEqual(ws[2][4].value, 4)
        self.assertEqual(ws[2][5].value, 'color, scan')

        template = self.client.get('/api/knowledge/labs/import_template/')
        self.assertEqual(template.status_code, 200)
        template_wb = load_workbook(BytesIO(template.content))
        self.assertEqual(
            [cell.value for cell in template_wb.active[1]],
            ['Name', 'Address', 'URL', 'Rating', 'Tags', 'Notes'],
        )

        applied = self.client.post(
            '/api/knowledge/labs/import_excel/',
            {
                'items': [
                    {
                        'name': 'New Lab',
                        'address': 'Tver, Sovetskaya st. 5',
                        'url': 'https://new.example.com',
                        'rating': 5,
                        'tags': 'slide, e-6',
                        'notes': 'E-6 only',
                    },
                    {'name': 'Bad URL Lab', 'url': 'new.example.com'},
                ],
                'mode': 'append',
                'dry_run': False,
            },
            format='json',
        )
        self.assertEqual(applied.status_code, 200)
        self.assertEqual(applied.data['created'], 1)
        self.assertEqual(len(applied.data['errors']), 1)
        lab = LabCard.objects.get(user=self.user, name='New Lab')
        self.assertEqual(lab.address, 'Tver, Sovetskaya st. 5')
        self.assertEqual(lab.url, 'https://new.example.com')
        self.assertEqual(lab.rating, 5)
        self.assertEqual(lab.tags, ['slide', 'e-6'])
        self.assertEqual(lab.notes, 'E-6 only')

    def test_developer_export_and_template(self):
        from io import BytesIO

        from openpyxl import load_workbook

        response = self.client.get('/api/knowledge/developers/export_xlsx/')
        self.assertEqual(response.status_code, 200)
        wb = load_workbook(BytesIO(response.content))
        ws = wb.active
        self.assertEqual(
            [cell.value for cell in ws[1]],
            ['No.', 'Name', 'Rating', 'Tags', 'Notes'],
        )
        self.assertEqual(ws[2][1].value, 'D-76')
        self.assertEqual(ws[2][2].value, 5)
        self.assertEqual(ws[2][3].value, 'b&w, classic')
        self.assertEqual(ws[2][4].value, 'Classic developer')

        template = self.client.get(
            '/api/knowledge/developers/import_template/'
        )
        self.assertEqual(template.status_code, 200)
        template_wb = load_workbook(BytesIO(template.content))
        self.assertEqual(
            [cell.value for cell in template_wb.active[1]],
            ['Name', 'Rating', 'Tags', 'Notes'],
        )

    def test_developer_import_dry_run_and_apply(self):
        payload = {
            'items': [
                {
                    'name': 'Rodinal',
                    'rating': 4,
                    'tags': 'b&w, contrast',
                    'notes': 'Sharp and grainy',
                },
                {'name': '  d-76  '},
            ],
            'mode': 'append',
        }
        dry = self.client.post(
            '/api/knowledge/developers/import_excel/',
            {**payload, 'dry_run': True},
            format='json',
        )
        self.assertEqual(dry.status_code, 200)
        self.assertEqual(dry.data['created'], 1)
        self.assertEqual(dry.data['skipped'], 1)
        self.assertFalse(
            DeveloperCard.objects.filter(user=self.user, name='Rodinal').exists()
        )

        applied = self.client.post(
            '/api/knowledge/developers/import_excel/',
            {**payload, 'dry_run': False},
            format='json',
        )
        self.assertEqual(applied.status_code, 200)
        self.assertEqual(applied.data['created'], 1)
        card = DeveloperCard.objects.get(user=self.user, name='Rodinal')
        self.assertEqual(card.rating, 4)
        self.assertEqual(card.tags, ['b&w', 'contrast'])
        self.assertEqual(card.notes, 'Sharp and grainy')

    def test_film_export_and_import(self):
        from io import BytesIO

        from openpyxl import load_workbook

        response = self.client.get('/api/knowledge/films/export_xlsx/')
        self.assertEqual(response.status_code, 200)
        wb = load_workbook(BytesIO(response.content))
        ws = wb.active
        self.assertEqual(
            [cell.value for cell in ws[1]],
            ['No.', 'Name', 'ISO', 'Color type', 'Film type', 'Rating',
             'Tags', 'Notes'],
        )
        self.assertEqual(ws[2][1].value, 'Ilford HP5 Plus 400')
        self.assertEqual(ws[2][2].value, 400)
        self.assertEqual(ws[2][3].value, 'B&W')
        self.assertEqual(ws[2][4].value, 'Negative')
        self.assertEqual(ws[2][5].value, 5)
        self.assertEqual(ws[2][6].value, 'b&w, reportage')

        template = self.client.get('/api/knowledge/films/import_template/')
        self.assertEqual(template.status_code, 200)
        template_wb = load_workbook(BytesIO(template.content))
        self.assertEqual(
            [cell.value for cell in template_wb.active[1]],
            ['Name', 'ISO', 'Color type', 'Film type', 'Rating', 'Tags',
             'Notes'],
        )

        applied = self.client.post(
            '/api/knowledge/films/import_excel/',
            {
                'items': [
                    {
                        'name': 'Kodak Portra 400',
                        'iso': 400,
                        'color_type': 'Color',
                        'film_type': 'Negative',
                        'rating': 5,
                        'tags': 'color, portrait',
                        'notes': 'Warm skin tones',
                    },
                    {
                        'name': 'Bad Film',
                        'iso': 400,
                        'color_type': 'Color',
                        'film_type': 'Negative',
                        'rating': 7,
                    },
                ],
                'mode': 'append',
                'dry_run': False,
            },
            format='json',
        )
        self.assertEqual(applied.status_code, 200)
        self.assertEqual(applied.data['created'], 1)
        self.assertEqual(len(applied.data['errors']), 1)
        film = FilmCard.objects.get(user=self.user, name='Kodak Portra 400')
        self.assertEqual(film.iso, 400)
        self.assertEqual(film.color_type, 'color')
        self.assertEqual(film.film_type, 'negative')
        self.assertEqual(film.rating, 5)
        self.assertEqual(film.tags, ['color', 'portrait'])
        self.assertEqual(film.notes, 'Warm skin tones')


class KnowledgeRowMergeTests(TestCase):
    """Ручное слияние двух строк базы знаний (без вложенности названий)."""

    def setUp(self):
        self.user = User.objects.create_user(
            username='merger', password='secret123'
        )
        UserRecipe.objects.filter(user=self.user).delete()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def merge(self, **payload):
        payload.setdefault('kind', 'camera')
        return self.client.post(
            '/api/knowledge/merge/', payload, format='json'
        )

    def test_merges_two_cards_and_renames_history(self):
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 1, 1),
            camera='Nikkor 85 1.8',
            film='HP5',
        )
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 1, 2),
            camera='Nikon 85/1.8',
            film='HP5',
        )
        source = Camera.objects.create(
            user=self.user,
            name='Nikkor 85 1.8',
            brand='Nikkor',
            condition='good',
            notes='резкий',
            rating=4,
            tags=['портрет', 'любимый'],
        )
        target = Camera.objects.create(
            user=self.user,
            name='Nikon 85/1.8',
            mount='Nikon F',
            notes='куплен б/у',
            tags=['портрет'],
        )

        response = self.merge(
            source_name='Nikkor 85 1.8', target_name='Nikon 85/1.8'
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['merged'])
        self.assertEqual(response.data['name'], 'Nikon 85/1.8')
        self.assertEqual(response.data['renamed'], 1)
        self.assertEqual(response.data['details'], {'scans': 1})

        self.assertFalse(Camera.objects.filter(pk=source.pk).exists())
        target.refresh_from_db()
        # Пустые поля цели заполнились из исходной карточки.
        self.assertEqual(target.brand, 'Nikkor')
        self.assertEqual(target.condition, 'good')
        self.assertEqual(target.rating, 4)
        # Непустые поля цели не тронуты; заметки и теги дополнены.
        self.assertEqual(target.mount, 'Nikon F')
        self.assertEqual(target.notes, 'куплен б/у\n\nрезкий')
        self.assertEqual(target.tags, ['портрет', 'любимый'])

        rows = build_overview(self.user, 'camera')
        self.assertEqual([row['name'] for row in rows], ['Nikon 85/1.8'])
        self.assertEqual(rows[0]['count'], 2)

    def test_history_row_merged_into_existing_card(self):
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 2, 1),
            camera='Nikon FM-2',
            film='HP5',
        )
        target = Camera.objects.create(
            user=self.user, name='Nikon FM2', brand='Nikon'
        )

        response = self.merge(source_name='Nikon FM-2', target_name='Nikon FM2')

        self.assertEqual(response.status_code, 200, response.data)
        scan = Scan.objects.get(user=self.user)
        self.assertEqual(scan.camera, 'Nikon FM2')
        target.refresh_from_db()
        self.assertEqual(target.name, 'Nikon FM2')
        rows = build_overview(self.user, 'camera')
        self.assertEqual([row['name'] for row in rows], ['Nikon FM2'])
        self.assertEqual(rows[0]['count'], 1)
        self.assertEqual(rows[0]['card'].pk, target.pk)

    def test_source_card_is_renamed_when_target_has_no_card(self):
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 3, 1),
            camera='Nikon 85/1.8',
            film='HP5',
        )
        source = Camera.objects.create(
            user=self.user,
            name='Nikkor 85 1.8',
            brand='Nikkor',
            notes='моя заметка',
            rating=5,
        )

        response = self.merge(
            source_name='Nikkor 85 1.8', target_name='Nikon 85/1.8'
        )

        self.assertEqual(response.status_code, 200, response.data)
        source.refresh_from_db()
        self.assertEqual(source.name, 'Nikon 85/1.8')
        self.assertEqual(source.brand, 'Nikkor')
        self.assertEqual(source.notes, 'моя заметка')
        rows = build_overview(self.user, 'camera')
        self.assertEqual([row['name'] for row in rows], ['Nikon 85/1.8'])
        self.assertEqual(rows[0]['card'].pk, source.pk)

    def test_lens_merge_replaces_only_the_matching_token(self):
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 4, 1),
            camera='Nikon FM2',
            lenses='Nikkor 85 1.8, Nikon 50/1.4',
            film='HP5',
        )
        Lens.objects.create(user=self.user, name='Nikon 85/1.8')

        response = self.merge(
            kind='lens',
            source_name='Nikkor 85 1.8',
            target_name='Nikon 85/1.8',
        )

        self.assertEqual(response.status_code, 200, response.data)
        scan = Scan.objects.get(user=self.user)
        self.assertEqual(scan.lenses, 'Nikon 85/1.8, Nikon 50/1.4')

    def test_developer_merge_updates_scans_drafts_recipes_and_products(self):
        chemical_type = ChemicalType.objects.create(name='Проявитель')
        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 5, 1),
            film='HP5',
            developer='D-76H',
        )
        ScanDraft.objects.create(
            user=self.user,
            scan_date=date(2026, 5, 2),
            film='HP5',
            developer='D-76H',
        )
        recipe = UserRecipe.objects.create(
            user=self.user,
            name='HP5 + D-76H',
            film_name='HP5',
            developer_name='D-76H',
        )
        product = ChemicalProduct.objects.create(
            user=self.user,
            name='D-76H',
            chemical_type=chemical_type,
            initial_quantity=Decimal('1000'),
        )
        source = DeveloperCard.objects.create(
            user=self.user, name='D-76H', notes='старая заметка', rating=3
        )
        target = DeveloperCard.objects.create(
            user=self.user, name='Kodak D-76', rating=5, tags=['классика']
        )

        response = self.merge(
            kind='developer',
            source_name='D-76H',
            target_name='Kodak D-76',
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(
            Scan.objects.get(user=self.user).developer, 'Kodak D-76'
        )
        self.assertEqual(
            ScanDraft.objects.get(user=self.user).developer, 'Kodak D-76'
        )
        recipe.refresh_from_db()
        product.refresh_from_db()
        self.assertEqual(recipe.developer_name, 'Kodak D-76')
        self.assertEqual(product.name, 'Kodak D-76')
        self.assertFalse(DeveloperCard.objects.filter(pk=source.pk).exists())
        target.refresh_from_db()
        self.assertEqual(target.rating, 5)
        self.assertEqual(target.notes, 'старая заметка')
        self.assertEqual(target.tags, ['классика'])

    def test_rejects_same_names_unknown_kind_and_missing_rows(self):
        Camera.objects.create(user=self.user, name='Nikon FM2')

        same = self.merge(
            source_name='Nikon FM2', target_name='  nikon   fm2 '
        )
        self.assertEqual(same.status_code, 400)
        bad_kind = self.merge(
            kind='spaceship', source_name='Nikon FM2', target_name='Nikon FM2b'
        )
        self.assertEqual(bad_kind.status_code, 400)
        missing_source = self.merge(
            source_name='Нет такого', target_name='Nikon FM2'
        )
        self.assertEqual(missing_source.status_code, 404)
        missing_target = self.merge(
            source_name='Nikon FM2', target_name='А этого нет'
        )
        self.assertEqual(missing_target.status_code, 404)
        empty_target = self.merge(source_name='Nikon FM2', target_name=' ')
        self.assertEqual(empty_target.status_code, 400)

    def test_other_users_rows_and_cards_are_untouched(self):
        other = User.objects.create_user(
            username='neighbour', password='secret123'
        )
        UserRecipe.objects.filter(user=other).delete()
        Scan.objects.create(
            user=other,
            scan_date=date(2026, 6, 1),
            camera='Nikkor 85 1.8',
            film='HP5',
        )
        other_card = Camera.objects.create(user=other, name='Nikkor 85 1.8')

        Scan.objects.create(
            user=self.user,
            scan_date=date(2026, 6, 2),
            camera='Nikkor 85 1.8',
            film='HP5',
        )
        Camera.objects.create(user=self.user, name='Nikon 85/1.8')

        response = self.merge(
            source_name='Nikkor 85 1.8', target_name='Nikon 85/1.8'
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(Scan.objects.get(user=other).camera, 'Nikkor 85 1.8')
        self.assertTrue(Camera.objects.filter(pk=other_card.pk).exists())
        self.assertEqual(
            Scan.objects.get(user=self.user).camera, 'Nikon 85/1.8'
        )

