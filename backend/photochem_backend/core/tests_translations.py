# backend/photochem_backend/core/tests_translations.py
"""Тест покрытия gettext-строк английским каталогом."""
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase
from django.utils import translation

from .languages import DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES
from .translation_check import check_translations

CATALOG = Path(settings.BASE_DIR) / 'locale' / 'en' / 'LC_MESSAGES' / 'django.po'


class LanguageConfigTests(SimpleTestCase):
    def test_settings_use_central_language_list(self):
        self.assertEqual(settings.LANGUAGE_CODE, DEFAULT_LANGUAGE)
        self.assertEqual(
            tuple(code for code, _label in settings.LANGUAGES),
            SUPPORTED_LANGUAGES,
        )

    def test_jazzmin_labels_follow_language(self):
        with translation.override('en'):
            self.assertEqual(
                str(settings.JAZZMIN_SETTINGS['site_title']),
                'Administration',
            )


class TranslationCoverageTests(SimpleTestCase):
    def test_english_catalog_covers_all_source_strings(self):
        report = check_translations(
            CATALOG,
            Path(settings.BASE_DIR),
            check_obsolete=False,
        )

        self.assertEqual(
            report.missing,
            [],
            'Добавьте переводы в backend/locale/en/LC_MESSAGES/django.po',
        )
        self.assertEqual(report.empty, [], 'Пустые msgstr в django.po')
        self.assertEqual(report.fuzzy, [], 'Fuzzy-переводы в django.po')
