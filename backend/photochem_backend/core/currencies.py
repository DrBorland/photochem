# backend/photochem_backend/core/currencies.py
"""Валюты для отображения денежных сумм.

В БД суммы хранятся числами; валюта — пользовательская настройка
отображения. Конвертации между валютами нет.
"""
from __future__ import annotations

from decimal import Decimal, InvalidOperation

DEFAULT_CURRENCY = 'RUB'

CURRENCY_CHOICES = [
    ('RUB', 'Russian ruble'),
    ('USD', 'US dollar'),
    ('EUR', 'Euro'),
]

CURRENCY_SYMBOLS = {
    'RUB': '₽',
    'USD': '$',
    'EUR': '€',
}


def currency_symbol(code: str | None) -> str:
    code = (code or DEFAULT_CURRENCY).upper()
    return CURRENCY_SYMBOLS.get(code, code)


def format_money(value, currency: str | None = None) -> str:
    """Форматирует сумму для писем: ``1 234,56 ₽``."""
    currency = (currency or DEFAULT_CURRENCY).upper()
    try:
        amount = Decimal(str(value or 0))
    except (InvalidOperation, TypeError, ValueError):
        amount = Decimal('0')
    number = f'{amount:.2f}'.replace('.', ',')
    integer, decimal = number.split(',')
    groups = []
    while len(integer) > 3:
        groups.insert(0, integer[-3:])
        integer = integer[:-3]
    groups.insert(0, integer)
    return f'{" ".join(groups)},{decimal} {currency_symbol(currency)}'
