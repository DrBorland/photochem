# backend\devchart\tests.py
# Тесты приложения devchart.
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import translation
from rest_framework.test import APITestCase

from photochem_backend.core.dilution_utils import normalize_dilution
from photochem_backend.core.time_utils import (
    duration_to_minutes,
    format_duration,
    parse_duration,
)
from photochem_backend.core.xlsx_export import (
    parse_bool,
    parse_date,
    parse_decimal,
    parse_int,
)
from .models import UserRecipe, TimerPreset
from .seed_data import SEED_RECIPES
from .import_service import import_recipes


class DilutionUtilsTests(SimpleTestCase):
    def test_colon_and_plus_are_normalized(self):
        self.assertEqual(normalize_dilution('1:100'), '1+100')
        self.assertEqual(normalize_dilution('1 + 50'), '1+50')
        self.assertEqual(normalize_dilution('1:1:50'), '1+1+50')

    def test_three_components_and_decimal_comma(self):
        self.assertEqual(normalize_dilution('1,5 : 1 + 50'), '1.5+1+50')

    def test_free_text_is_preserved(self):
        self.assertEqual(normalize_dilution('stock'), 'stock')
        self.assertEqual(normalize_dilution('по инструкции'), 'по инструкции')


class TimeUtilsTests(SimpleTestCase):
    def test_parse_duration_accepts_colon_and_decimal_minutes(self):
        self.assertEqual(parse_duration('8:15'), (8, 15))
        self.assertEqual(parse_duration('8.5'), (8, 30))
        self.assertEqual(parse_duration(9.25), (9, 15))

    def test_format_duration_is_canonical_mm_ss(self):
        self.assertEqual(format_duration('8:15'), '8:15')
        self.assertEqual(format_duration(8.5), '8:30')
        self.assertEqual(format_duration('8'), '8:00')

    def test_duration_to_minutes(self):
        self.assertEqual(duration_to_minutes('8:30'), 8.5)
        self.assertEqual(duration_to_minutes('8'), 8.0)
        self.assertIsNone(duration_to_minutes('bad'))

    def test_invalid_values(self):
        self.assertIsNone(parse_duration('bad'))
        self.assertIsNone(parse_duration('-1'))
        self.assertIsNone(parse_duration(True))


class XlsxParsingTests(SimpleTestCase):
    def test_parse_date_accepts_ru_iso_and_excel_serial(self):
        self.assertEqual(parse_date('31.12.2025').isoformat(), '2025-12-31')
        self.assertEqual(parse_date('2025-12-31').isoformat(), '2025-12-31')
        self.assertEqual(parse_date(46022).isoformat(), '2025-12-31')

    def test_parse_numbers_and_bool(self):
        self.assertEqual(parse_int('42'), 42)
        self.assertEqual(parse_int(42.0), 42)
        self.assertEqual(parse_decimal('1,5'), parse_decimal(1.5))
        self.assertTrue(parse_bool('Yes'))
        self.assertFalse(parse_bool('no'))

    def test_parse_invalid_values_raise(self):
        with self.assertRaises(ValueError):
            parse_int('42.5')
        with self.assertRaises(ValueError):
            parse_bool('maybe')

class RecipeApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = User.objects.create_user(
            username='alice', password='StrongPass!234', email='alice@example.com'
        )
        cls.bob = User.objects.create_user(
            username='bob', password='StrongPass!234', email='bob@example.com'
        )

    def setUp(self):
        # При создании пользователя devchart seeds демо-рецепты; для тестов
        # API они не нужны и мешают проверкам количества.
        UserRecipe.objects.filter(user__in=(self.alice, self.bob)).delete()
        self.client.force_authenticate(self.alice)

    @staticmethod
    def recipe_payload(**overrides):
        payload = {
            'name': 'HP5 + D-76',
            'film_name': 'HP5',
            'developer_name': 'D-76',
            'dilution': '1:1',
            'process_type': 'bw',
            'time_135': '8:15',
            'time_120': '9:00',
        }
        payload.update(overrides)
        return payload

    def test_create_recipe_normalizes_dilution_and_time(self):
        response = self.client.post(
            '/api/recipes/', self.recipe_payload(), format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['dilution'], '1+1')
        self.assertEqual(response.data['time_135'], '8:15')
        recipe = UserRecipe.objects.get(pk=response.data['id'])
        self.assertEqual(recipe.dilution, '1+1')

    def test_push_pull_fields_are_saved(self):
        response = self.client.post(
            '/api/recipes/',
            self.recipe_payload(shot_iso=1600, push_stops=2),
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        recipe = UserRecipe.objects.get(pk=response.data['id'])
        self.assertEqual(recipe.shot_iso, 1600)
        self.assertEqual(recipe.push_stops, 2)

    def test_push_stops_out_of_range_is_rejected(self):
        response = self.client.post(
            '/api/recipes/', self.recipe_payload(push_stops=7), format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('push_stops', response.data)

    def test_push_pull_filter(self):
        UserRecipe.objects.create(
            user=self.alice, **self.recipe_payload(name='Push +2', push_stops=2)
        )
        UserRecipe.objects.create(
            user=self.alice, **self.recipe_payload(name='Pull -1', push_stops=-1)
        )
        UserRecipe.objects.create(
            user=self.alice, **self.recipe_payload(name='Nominal')
        )

        def names(value):
            response = self.client.get('/api/recipes/', {'push': value})
            self.assertEqual(response.status_code, 200)
            data = response.data
            rows = data['results'] if isinstance(data, dict) else data
            return {row['name'] for row in rows}

        self.assertEqual(names('push'), {'Push +2'})
        self.assertEqual(names('pull'), {'Pull -1'})
        self.assertEqual(names('none'), {'Nominal'})

        both_response = self.client.get(
            '/api/recipes/?push=push&push=none'
        )
        self.assertEqual(both_response.status_code, 200)
        self.assertEqual(
            {row['name'] for row in both_response.data['results']},
            {'Push +2', 'Nominal'},
        )

    def test_invalid_time_is_rejected(self):
        response = self.client.post(
            '/api/recipes/', self.recipe_payload(time_135='восемь'), format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('time_135', response.data)
        self.assertFalse(UserRecipe.objects.filter(user=self.alice).exists())

    def test_process_type_cannot_be_changed_after_creation(self):
        recipe = UserRecipe.objects.create(user=self.alice, **self.recipe_payload())

        response = self.client.patch(
            f'/api/recipes/{recipe.pk}/', {'process_type': 'c41'}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('process_type', response.data)
        recipe.refresh_from_db()
        self.assertEqual(recipe.process_type, 'bw')

    def test_recipes_are_isolated_between_users(self):
        alice_recipe = UserRecipe.objects.create(
            user=self.alice, **self.recipe_payload(name='Alice recipe')
        )
        bob_recipe = UserRecipe.objects.create(
            user=self.bob,
            **self.recipe_payload(name='Bob recipe', film_name='Tri-X'),
        )

        list_response = self.client.get('/api/recipes/')
        self.assertEqual(list_response.status_code, 200)
        ids = {item['id'] for item in list_response.data['results']}
        self.assertEqual(ids, {alice_recipe.pk})
        self.assertNotIn(bob_recipe.pk, ids)

        detail_response = self.client.get(f'/api/recipes/{bob_recipe.pk}/')
        self.assertEqual(detail_response.status_code, 404)

    def test_recipes_per_page_all_returns_flat_list(self):
        for index in range(3):
            UserRecipe.objects.create(
                user=self.alice, **self.recipe_payload(name=f'Recipe {index}')
            )

        response = self.client.get('/api/recipes/?per_page=all')

        self.assertEqual(response.status_code, 200)
        # «Показать всё» — плоский список вместо страницы с count/results.
        self.assertIsInstance(response.data, list)
        self.assertEqual(len(response.data), 3)

    def test_recipe_filters_and_filter_options(self):
        UserRecipe.objects.create(
            user=self.alice, **self.recipe_payload(name='BW recipe', film_name='HP5')
        )
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='Color recipe',
                film_name='Portra',
                developer_name='C-41 kit',
                process_type='c41',
            ),
        )
        UserRecipe.objects.create(
            user=self.bob,
            **self.recipe_payload(name='Bob recipe', film_name='Tri-X'),
        )

        response = self.client.get('/api/recipes/?process_type=bw')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [item['name'] for item in response.data['results']], ['BW recipe']
        )

        options = self.client.get('/api/recipes/filter_options/?process_type=bw')
        self.assertEqual(options.status_code, 200)
        self.assertEqual(options.data['films'], ['HP5'])
        self.assertEqual(options.data['developers'], ['D-76'])

    def test_recipe_multi_filters_for_films_and_developers(self):
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='HP5 D-76', film_name='HP5', developer_name='D-76'
            ),
        )
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='Tri-X D-76', film_name='Tri-X', developer_name='D-76'
            ),
        )
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='Portra C41',
                film_name='Portra',
                developer_name='C-41 kit',
                process_type='c41',
            ),
        )

        by_films = self.client.get(
            '/api/recipes/?film_name=HP5&film_name=Tri-X'
        )
        self.assertEqual(
            {item['name'] for item in by_films.data['results']},
            {'HP5 D-76', 'Tri-X D-76'},
        )

        across = self.client.get(
            '/api/recipes/?film_name=Tri-X&developer_name=D-76'
        )
        self.assertEqual(
            [item['name'] for item in across.data['results']],
            ['Tri-X D-76'],
        )

    def test_recipe_multi_process_type_iso_and_options(self):
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='BW 80', film_name='Pan F', iso='80', process_type='bw'
            ),
        )
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='BW 400', film_name='HP5', iso='400', process_type='bw'
            ),
        )
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='C41 400',
                film_name='Portra',
                developer_name='C-41 kit',
                iso='400',
                process_type='c41',
            ),
        )
        UserRecipe.objects.create(
            user=self.alice,
            **self.recipe_payload(
                name='E6 100',
                film_name='Ektachrome',
                developer_name='E-6 kit',
                iso='100',
                process_type='e6',
            ),
        )

        by_types = self.client.get(
            '/api/recipes/?process_type=bw&process_type=c41'
        )
        self.assertEqual(
            {item['name'] for item in by_types.data['results']},
            {'BW 80', 'BW 400', 'C41 400'},
        )

        by_iso = self.client.get('/api/recipes/?iso=400&iso=100')
        self.assertEqual(
            {item['name'] for item in by_iso.data['results']},
            {'BW 400', 'C41 400', 'E6 100'},
        )

        across = self.client.get('/api/recipes/?iso=400&process_type=c41')
        self.assertEqual(
            [item['name'] for item in across.data['results']],
            ['C41 400'],
        )

        options = self.client.get(
            '/api/recipes/filter_options/?process_type=bw&process_type=c41'
        )
        self.assertEqual(options.status_code, 200)
        self.assertEqual(options.data['films'], ['HP5', 'Pan F', 'Portra'])
        self.assertEqual(
            options.data['developers'], ['C-41 kit', 'D-76']
        )
        self.assertEqual(options.data['isos'], ['80', '400'])

        all_options = self.client.get('/api/recipes/filter_options/')
        self.assertEqual(all_options.data['isos'], ['80', '100', '400'])

    def test_recipe_xlsx_export_returns_file(self):
        UserRecipe.objects.create(user=self.alice, **self.recipe_payload())

        response = self.client.get('/api/recipes/export_xlsx/')

        self.assertEqual(response.status_code, 200)
        self.assertIn('spreadsheetml', response['Content-Type'])
        self.assertGreater(len(response.content), 0)

class SeedRecipesSignalTests(TestCase):
    def test_new_user_gets_seed_recipes_and_deleted_are_not_recreated(self):
        user = User.objects.create_user(
            username='newbie', password='StrongPass!234', email='newbie@example.com'
        )

        self.assertEqual(
            UserRecipe.objects.filter(user=user).count(), len(SEED_RECIPES)
        )
        self.assertEqual(
            TimerPreset.objects.filter(user=user).count(), len(SEED_RECIPES)
        )

        UserRecipe.objects.filter(user=user).delete()

        # Любое последующее сохранение пользователя (не создание) не должно
        # возвращать удалённые базовые рецепты.
        user.first_name = 'Updated'
        user.save()

        self.assertFalse(UserRecipe.objects.filter(user=user).exists())
        self.assertFalse(TimerPreset.objects.filter(user=user).exists())


class TimerPresetApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = User.objects.create_user(
            username='alice', password='StrongPass!234', email='alice@example.com'
        )

    def setUp(self):
        # Демо-рецепты и их пресеты из сигналов пользователю не нужны.
        UserRecipe.objects.filter(user=self.alice).delete()
        self.client.force_authenticate(self.alice)

    @staticmethod
    def stages():
        return [
            {
                'key': 'developer',
                'name': 'Developer',
                'enabled': True,
                'minutes': 8,
                'seconds': 0,
                'agitationType': 'standard',
            }
        ]

    def test_create_personal_preset_without_recipe(self):
        response = self.client.post(
            '/api/timer-presets/',
            {
                'name': 'Мой пресет',
                'process_type': 'bw',
                'stages': self.stages(),
                'auto_advance': False,
                'advance_delay': 5,
            },
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        preset = TimerPreset.objects.get(pk=response.data['id'])
        self.assertIsNone(preset.recipe)
        self.assertEqual(preset.user, self.alice)
        self.assertEqual(preset.name, 'Мой пресет')

    def test_update_recipe_preset_keeps_recipe_link(self):
        recipe = UserRecipe.objects.create(
            user=self.alice,
            name='HP5 + D-76',
            film_name='HP5',
            developer_name='D-76',
            process_type='bw',
        )
        preset = TimerPreset.objects.create(
            user=self.alice,
            recipe=recipe,
            name=recipe.name,
            process_type='bw',
            stages=self.stages(),
        )
        stages = self.stages()
        stages[0]['minutes'] = 9

        response = self.client.put(
            f'/api/timer-presets/{preset.id}/',
            {
                'name': recipe.name,
                'process_type': 'bw',
                'stages': stages,
                'auto_advance': True,
                'advance_delay': 3,
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        preset.refresh_from_db()
        self.assertEqual(preset.recipe, recipe)
        self.assertEqual(preset.stages[0]['minutes'], 9)
        self.assertTrue(preset.auto_advance)

    def test_patch_renames_preset_and_keeps_stages(self):
        preset = TimerPreset.objects.create(
            user=self.alice,
            name='Старое имя',
            process_type='bw',
            stages=self.stages(),
            auto_advance=True,
            advance_delay=3,
        )

        response = self.client.patch(
            f'/api/timer-presets/{preset.id}/',
            {'name': 'Новое имя'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        preset.refresh_from_db()
        self.assertEqual(preset.name, 'Новое имя')
        self.assertEqual(preset.process_type, 'bw')
        self.assertEqual(preset.stages[0]['minutes'], 8)
        self.assertTrue(preset.auto_advance)
        self.assertEqual(preset.advance_delay, 3)


class RecipeImportLanguageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = User.objects.create_user(
            username='alice', password='StrongPass!234', email='alice@example.com'
        )
        # Сигнал devchart создаёт демо-рецепты — для проверки импорта не нужны.
        UserRecipe.objects.filter(user=cls.alice).delete()

    def test_import_accepts_english_values(self):
        rows = [
            {
                'film_name': 'Film',
                'developer_name': 'Developer',
                'process_type': 'B&W',
                'time_135': '8:00',
            }
        ]

        with translation.override('en'):
            result = import_recipes(self.alice, rows)

        self.assertEqual(result['created'], 1)
        self.assertEqual(result['errors'], [])
        recipe = UserRecipe.objects.get(user=self.alice, film_name='Film')
        self.assertEqual(recipe.process_type, 'bw')

    def test_import_diagnostic_is_translated(self):
        with translation.override('en'):
            result = import_recipes(
                self.alice, [{'developer_name': 'D-76'}]
            )

        message = result['errors'][0]['message']
        self.assertIn('Field', message)
        self.assertIn('film_name', message)
        self.assertNotIn('Поле', message)

