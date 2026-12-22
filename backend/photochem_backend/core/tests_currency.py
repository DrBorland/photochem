# backend/photochem_backend/core/tests_currency.py
"""Money formatting for display currencies."""
from django.test import SimpleTestCase

from .currencies import currency_symbol, format_money


class CurrencyFormattingTests(SimpleTestCase):
    def test_symbols_and_formatting(self):
        self.assertEqual(currency_symbol('RUB'), '₽')
        self.assertEqual(currency_symbol('USD'), '$')
        self.assertEqual(format_money('1234.5', 'RUB'), '1 234,50 ₽')
        self.assertEqual(format_money('1000', 'USD'), '1 000,00 $')

    def test_unknown_currency_falls_back_to_code(self):
        self.assertEqual(currency_symbol('GBP'), 'GBP')
        self.assertEqual(format_money('10', 'GBP'), '10,00 GBP')
