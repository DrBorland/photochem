# backend/photochem_backend/core/tests_xlsx_headers.py
"""XLSX templates always use canonical English headers."""
from django.test import SimpleTestCase
from django.utils import translation

from devchart.xlsx_service import build_recipes_template_workbook
from materials.xlsx_service import (
    build_chemicals_template_workbook,
    build_films_template_workbook,
)
from scans.xlsx_service import build_scans_template_workbook


def headers(workbook):
    return [cell.value for cell in workbook.active[1]]


class XlsxHeaderLanguageTests(SimpleTestCase):
    def test_template_headers_are_english(self):
        with translation.override('en'):
            self.assertEqual(
                headers(build_films_template_workbook())[:3],
                ['Name', 'ISO', 'Format'],
            )
            self.assertIn(
                'Chemical type',
                headers(build_chemicals_template_workbook()),
            )
            self.assertIn(
                'Process type',
                headers(build_recipes_template_workbook()),
            )
            self.assertIn(
                'Development type',
                headers(build_scans_template_workbook()),
            )

    def test_template_headers_do_not_depend_on_language(self):
        with translation.override('ru'):
            self.assertEqual(
                headers(build_films_template_workbook())[:3],
                ['Name', 'ISO', 'Format'],
            )
            self.assertIn(
                'Chemical type',
                headers(build_chemicals_template_workbook()),
            )
