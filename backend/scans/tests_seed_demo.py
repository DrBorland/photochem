# backend/scans/tests_seed_demo.py
"""Тесты команды ``seed_demo`` — демо-данные для скриншотов.

Снимки для справки делаются именно на этом наборе, поэтому проверяем не
«сколько строк создалось», а свойства, на которые опирается спек съёмки:

* каталог сканов с непрерывной нумерацией (на нём список и пагинация);
* карточка техники с предложением объединения (снимок ``gear-merge``);
* рецепт с разными временами по форматам (модалка ``timer-format-modal``);
* идемпотентность: повторный прогон не должен удваивать данные.
"""
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from devchart.models import TimerPreset, UserRecipe
from knowledge.models import Camera, LabCard, Lens
from knowledge.service import build_overview
from materials.models import ChemicalProduct, ChemicalUsage, FilmStock
from scans.management.commands import seed_demo
from scans.models import Scan, ScanDraft

User = get_user_model()


class SeedDemoCommandTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='demo', password='demo-pass-123'
        )

    def run_seed(self, *args):
        out = StringIO()
        call_command('seed_demo', '--user', 'demo', *args, stdout=out)
        return out.getvalue()

    def snapshot(self):
        """Набор счётчиков, который должен совпадать у идемпотентных прогонов."""
        return {
            'films': FilmStock.objects.filter(user=self.user).count(),
            'chemicals': ChemicalProduct.objects.filter(user=self.user).count(),
            'usages': ChemicalUsage.objects.filter(user=self.user).count(),
            'scans': Scan.objects.filter(user=self.user).count(),
            'drafts': ScanDraft.objects.filter(user=self.user).count(),
            'labs': LabCard.objects.filter(user=self.user).count(),
            'recipes': UserRecipe.objects.filter(user=self.user).count(),
            'presets': TimerPreset.objects.filter(user=self.user).count(),
        }

    # --- наполнение -----------------------------------------------------

    def test_seed_fills_account_with_demo_data(self):
        output = self.run_seed()

        counts = self.snapshot()
        self.assertGreaterEqual(counts['films'], 5)
        self.assertGreaterEqual(counts['chemicals'], 4)
        self.assertGreaterEqual(counts['usages'], 2)
        self.assertGreaterEqual(counts['scans'], 10)
        self.assertGreaterEqual(counts['drafts'], 1)
        # У каждого рецепта свой пресет + один личный пресет без рецепта.
        self.assertEqual(counts['presets'], counts['recipes'] + 1)
        self.assertTrue(
            TimerPreset.objects.filter(
                user=self.user, recipe__isnull=True, name='Мой ч/б процесс'
            ).exists()
        )
        # В выводе — сводка, по которой видно, что ничего не «пусто».
        self.assertIn('Демо-данные', output)

    def test_seeded_rows_pass_model_validation(self):
        """SQLite не проверяет длину varchar — Postgres проверяет.

        Поэтому после сида прогоняем full_clean: так ловятся значения, которые
        проходят на SQLite и падают на боевой базе (например,
        unit='использований' в varchar(5) у ChemicalUsage).
        """
        self.run_seed()

        from knowledge.models import LabCard

        models = (
            FilmStock, ChemicalProduct, ChemicalUsage, Scan, ScanDraft,
            Camera, Lens, LabCard, UserRecipe, TimerPreset,
        )
        for model in models:
            for instance in model.objects.filter(user=self.user):
                try:
                    instance.full_clean()
                except ValidationError as error:
                    self.fail(
                        f'{model.__name__} #{instance.pk}: {error.message_dict}'
                    )

    # --- нейтральный профиль для снимков ---------------------------------

    def test_profile_identity_becomes_neutral(self):
        """Навбар показывает «Имя Фамилия» — личных данных в снимках быть не должно."""
        User.objects.filter(pk=self.user.pk).update(
            first_name='Одмен',
            last_name='Портальный',
            email='personal@example.com',
        )

        self.run_seed()

        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, 'Demo')
        self.assertEqual(self.user.last_name, 'User')
        self.assertEqual(self.user.email, 'demo.user@example.com')

    def test_profile_identity_can_be_overridden(self):
        self.run_seed(
            '--first-name', 'Anna',
            '--last-name', 'Ivanova',
            '--email', 'anna@example.com',
        )

        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, 'Anna')
        self.assertEqual(self.user.last_name, 'Ivanova')
        self.assertEqual(self.user.email, 'anna@example.com')

    def test_invalid_email_is_reported(self):
        with self.assertRaises(CommandError):
            self.run_seed('--email', 'not-an-email')

    # --- язык демо-данных ------------------------------------------------

    def test_russian_demo_data_is_default(self):
        self.run_seed()

        scan = Scan.objects.filter(user=self.user).order_by('scan_date').first()
        self.assertEqual(scan.location, 'Москва, ВДНХ')

    def test_english_demo_data(self):
        """Для --lang en данные должны быть английскими, включая этапы пресета."""
        self.run_seed('--data-lang', 'en')

        scan = Scan.objects.filter(user=self.user).order_by('scan_date').first()
        self.assertEqual(scan.location, 'Moscow, VDNKh')
        self.assertEqual(scan.comments, 'Morning light, shot while walking')

        film = FilmStock.objects.get(user=self.user, name='Ilford HP5 Plus 400')
        self.assertIn('reportage film', film.notes)

        preset = TimerPreset.objects.filter(user=self.user).first()
        names = [stage['name'] for stage in preset.stages]
        self.assertIn('Developer', names)
        self.assertFalse(
            [name for name in names if any('А' <= char <= 'я' for char in name)],
            f'в этапах остались русские названия: {names}',
        )

        recipe = UserRecipe.objects.filter(
            user=self.user, name='Tri-X + D-76'
        ).first()
        self.assertIn('Classic combination', recipe.notes)

        lab = LabCard.objects.get(user=self.user, name='“Plenka” photo lab')
        self.assertEqual(lab.address, 'Moscow, Profsoyuznaya st. 12')
        self.assertIn('Develop B&W and C-41', lab.notes)
        self.assertEqual(
            LabCard.objects.get(user=self.user, name='“Svet” photo centre').address,
            'Moscow, Tverskaya st. 18',
        )

    def test_catalog_numbers_are_continuous_and_chronological(self):
        self.run_seed()
        rows = list(
            Scan.objects.filter(user=self.user)
            .order_by('scan_date')
            .values_list('catalog_number', 'scan_date')
        )
        self.assertEqual(
            [number for number, _date in rows], list(range(1, len(rows) + 1))
        )
        dates = [scan_date for _number, scan_date in rows]
        self.assertEqual(dates, sorted(dates))

    def test_demo_data_supports_planned_screenshots(self):
        """Набор должен давать сюжеты для снимков, а не пустые экраны."""
        self.run_seed()

        # gear-merge: карточка без записей + похожее название в истории.
        camera_rows = build_overview(self.user, 'camera')
        self.assertTrue(
            [row for row in camera_rows if row['suggested']],
            'нужна карточка техники с предложением объединения',
        )

        # knowledge: карточки проявителей/плёнок/лабораторий с рейтингом,
        # тегами и заметками; у плёнок со склада есть карточки.
        from knowledge.models import DeveloperCard, FilmCard
        from knowledge.reference_service import build_reference_overview

        self.assertTrue(
            DeveloperCard.objects.filter(
                user=self.user, rating__isnull=False
            ).exists()
        )
        self.assertTrue(
            FilmCard.objects.filter(
                user=self.user, iso__isnull=False
            ).exists()
        )
        film_rows = build_reference_overview(self.user, 'film')
        self.assertTrue(
            any(row.get('stock') for row in film_rows),
            'нужна карточка плёнки со складским бейджем',
        )
        self.assertTrue(
            all(row['card'] for row in film_rows if row.get('stock')),
            'у каждой плёнки из склада должна быть карточка для скриншота',
        )
        lab_rows = build_reference_overview(self.user, 'lab')
        self.assertEqual(LabCard.objects.filter(user=self.user).count(), 3)
        self.assertTrue(
            all(
                row['card'] and row['card'].rating and row['card'].url
                for row in lab_rows
            ),
            'лаборатории должны быть с рейтингом, сайтом и адресом',
        )
        self.assertTrue(
            any((row.get('counts') or {}).get('scans') for row in lab_rows),
            'хотя бы одна лаборатория должна использоваться в сканах',
        )

        # timer-format-modal: рецепт с разными временами по форматам.
        formats_vary = UserRecipe.objects.filter(user=self.user).exclude(
            time_120=''
        ).exclude(time_135='')
        self.assertTrue(
            [
                recipe for recipe in formats_vary
                if recipe.time_135 != recipe.time_120
            ],
            'нужен рецепт с разными временами 135 и 120',
        )

        # Фильтры: значения должны быть разными, иначе панель неинтересна.
        formats = set(
            FilmStock.objects.filter(user=self.user).values_list(
                'format', flat=True
            )
        )
        self.assertGreater(len(formats), 1)

    def test_seeded_scans_have_cloud_links_for_qr_labels(self):
        """QR-этикетки должны содержать ссылки на облачные папки."""
        self.run_seed()

        links = list(
            Scan.objects.filter(user=self.user).values_list('link', flat=True)
        )
        self.assertEqual(len(links), 12)
        self.assertTrue(
            all(
                link and link.startswith('https://photos.example.com/')
                for link in links
            ),
            f'не у всех сканов есть ссылка для QR: {links}',
        )
        self.assertEqual(len(set(links)), len(links))

        draft = ScanDraft.objects.filter(user=self.user).exclude(link__isnull=True)
        self.assertTrue(
            draft.filter(link__startswith='https://photos.example.com/').exists()
        )

    # --- зачистка и повторные прогоны -----------------------------------

    def test_second_run_with_flush_does_not_duplicate(self):
        self.run_seed()
        first = self.snapshot()

        self.run_seed()

        self.assertEqual(self.snapshot(), first)

    def test_flush_touches_only_target_account(self):
        other = User.objects.create_user(username='other', password='other-12345')
        Scan.objects.create(
            user=other, scan_date='2026-01-01', location='Чужая запись',
            film='Ilford HP5 Plus 400',
        )

        self.run_seed()

        self.assertTrue(Scan.objects.filter(user=other).exists())

    def test_keep_adds_missing_and_does_not_delete(self):
        manual = Scan.objects.create(
            user=self.user, scan_date='2026-01-01', location='Ручная запись',
            film='Kodak Tri-X 400',
        )

        self.run_seed('--keep')
        first = self.snapshot()
        self.run_seed('--keep')

        self.assertEqual(self.snapshot(), first)
        self.assertTrue(Scan.objects.filter(pk=manual.pk).exists())

    # --- защита от боевой базы ------------------------------------------

    def test_flush_requires_force_when_debug_is_off(self):
        """Вне DEBUG и вне тестов зачистка требует --force."""
        with mock.patch.object(
            seed_demo, '_production_guard_required', return_value=True
        ):
            with self.assertRaises(CommandError):
                self.run_seed()

            self.run_seed('--force')

        self.assertGreater(Scan.objects.filter(user=self.user).count(), 0)

    def test_keep_needs_no_force(self):
        with mock.patch.object(
            seed_demo, '_production_guard_required', return_value=True
        ):
            self.run_seed('--keep')

        self.assertGreater(Scan.objects.filter(user=self.user).count(), 0)

    def test_unknown_user_is_reported(self):
        with self.assertRaises(CommandError):
            call_command('seed_demo', '--user', 'nobody', stdout=StringIO())
