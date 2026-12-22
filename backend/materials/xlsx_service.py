# backend\materials\xlsx_service.py
"""Построение XLSX для Films и Chemicals: экспорт и шаблоны импорта.

В экспорте первая колонка — «№» (порядковый номер строки), при импорте
игнорируется (фронт не маппит этот ключ). В шаблонах её нет.
"""
from openpyxl import Workbook
from openpyxl.worksheet.datavalidation import DataValidation

from photochem_backend.core.xlsx_export import (
    INDEX_HEADER,
    add_info_sheet,
    auto_width_columns,
    freeze_header_row,
    style_header_row,
)
from photochem_backend.core.currencies import DEFAULT_CURRENCY
from photochem_backend.core.dilution_utils import format_dilution

from .models import ChemicalProduct, FilmStock


# ============================================================
# Films
# ============================================================

FILM_COLUMNS = [
    ('name', 'Name'),
    ('iso', 'ISO'),
    ('format', 'Format'),
    ('film_type', 'Film type'),
    ('color_type', 'Color type'),
    ('quantity', 'Quantity'),
    ('frames', 'Frames'),
    ('price_per_roll', 'Price per roll'),
    ('expiry_date', 'Expiry date'),
    ('notes', 'Notes'),
]


def _headers(columns):
    return [header for _field, header in columns]

FILM_FORMAT_LABELS = {
    '110': '110',
    '126': '126',
    '135': '135',
    '120': '120',
    '220': '220',
    'sheet': 'Sheet',
}
FILM_TYPE_LABELS = {
    'negative': 'Negative',
    'reversal': 'Reversal',
    'slide': 'Slide',
}
FILM_COLOR_LABELS = {
    'color': 'Color',
    'bw': 'B&W',
}


def _format_date(value):
    return value.strftime('%d.%m.%Y') if value else ''


def _format_month(value):
    """Срок годности плёнки — месяц и год, как на коробке: 06.2027."""
    return value.strftime('%m.%Y') if value else ''


def _format_decimal(value):
    return float(value) if value is not None else ''


def _film_to_row(film):
    return [
        film.name,
        film.iso,
        FILM_FORMAT_LABELS.get(film.format, film.format),
        FILM_TYPE_LABELS.get(film.film_type, film.film_type),
        FILM_COLOR_LABELS.get(film.color_type, film.color_type),
        film.quantity,
        film.frames if film.frames is not None else '',
        _format_decimal(film.price_per_roll),
        _format_month(film.expiry_date),
        film.notes or '',
    ]


def build_films_workbook(user=None, queryset=None):
    if queryset is None:
        queryset = FilmStock.objects.filter(user=user)
    films = queryset.order_by('name', 'iso')

    wb = Workbook()
    ws = wb.active
    ws.title = 'Films'
    ws.append([INDEX_HEADER] + _headers(FILM_COLUMNS))
    style_header_row(wb, ws)

    for idx, film in enumerate(films, start=1):
        ws.append([idx] + _film_to_row(film))

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)
    return wb


def build_films_template_workbook(currency=DEFAULT_CURRENCY):
    wb = Workbook()
    ws = wb.active
    ws.title = 'Films'
    ws.append(_headers(FILM_COLUMNS))
    style_header_row(wb, ws)

    ws.append([
        'Kodak Tri-X 400', 400, '135', 'Negative', 'B&W',
        10, 36, 850.00, '06.2027', 'Bought at a photo store',
    ])

    for col_letter, values, title, prompt in [
        ('C', list(FILM_FORMAT_LABELS.values()), 'Format',
         'Choose a format from the list'),
        ('D', list(FILM_TYPE_LABELS.values()), 'Film type',
         'Negative / Reversal / Slide'),
        ('E', list(FILM_COLOR_LABELS.values()), 'Color type',
         'Color / B&W'),
    ]:
        dv = DataValidation(
            type='list',
            formula1='"' + ','.join(values) + '"',
            allow_blank=False,
            showErrorMessage=True,
            showInputMessage=True,
        )
        dv.errorTitle = f'Invalid value: {title}'
        dv.error = 'Choose a value from the drop-down list'
        dv.promptTitle = title
        dv.prompt = prompt
        ws.add_data_validation(dv)
        dv.add(f'{col_letter}2:{col_letter}1000')

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)

    add_info_sheet(wb, 'Instructions', [
        'Photochem film import template',
        '',
        '1. One row = one film item.',
        '2. Required columns: Name, ISO, Format, Film type, Color type, Quantity.',
        '3. Quantity is an integer >= 1.',
        '4. Frames is optional: 36 or 24 for 135, 12 or 16 for 120;',
        '   for sheet film it is the number of sheets.',
        '5. Price and expiry date are optional. Expiry is a month: MM.YYYY',
        '   (the film is good through the end of that month).',
        f'   Prices are in {currency}; currency is display-only and is not converted.',
        '6. Format, Film type and Color type use drop-down lists.',
        '7. Import modes:',
        '   - Append: films with an existing name are skipped.',
        '   - Replace all: all current films are deleted and recreated.',
    ])
    return wb


# ============================================================
# Chemicals
# ============================================================

CHEM_COLUMNS = [
    ('name', 'Name'),
    ('brand', 'Brand'),
    ('chemical_type', 'Chemical type'),
    ('state', 'State'),
    ('accounting_type', 'Accounting type'),
    ('quantity', 'Quantity'),
    ('unit', 'Unit'),
    ('initial_quantity', 'Initial quantity'),
    ('max_uses', 'Max uses'),
    ('current_uses', 'Current uses'),
    ('manufacturer_recommendation', 'Manufacturer recommendation'),
    ('is_working_solution', 'Working solution'),
    ('dilution_ratio', 'Dilution ratio'),
    ('expiry_date', 'Expiry date'),
    ('storage_location', 'Storage location'),
    ('price', 'Price'),
    ('notes', 'Notes'),
]

CHEM_STATE_LABELS = {
    'powder': 'Powder',
    'liquid': 'Liquid',
    'concentrate': 'Concentrate',
}
CHEM_ACCOUNTING_LABELS = {
    'volume': 'Volume',
    'resource': 'Resource',
}
CHEM_UNIT_LABELS = {
    'ml': 'ml',
    'l': 'l',
    'g': 'g',
    'kg': 'kg',
}


def _chemical_to_row(chem):
    return [
        chem.name,
        chem.brand or '',
        chem.chemical_type.display_name('en') if chem.chemical_type_id else '',
        CHEM_STATE_LABELS.get(chem.state, chem.state),
        CHEM_ACCOUNTING_LABELS.get(chem.accounting_type, chem.accounting_type),
        float(chem.quantity) if chem.quantity is not None else '',
        CHEM_UNIT_LABELS.get(chem.unit, chem.unit),
        float(chem.initial_quantity) if chem.initial_quantity is not None else '',
        chem.max_uses if chem.accounting_type == 'resource' else '',
        chem.current_uses if chem.accounting_type == 'resource' else '',
        chem.manufacturer_recommendation or '',
        'Yes' if chem.is_working_solution else 'No',
        format_dilution(chem.dilution_ratio or '', ''),
        _format_date(chem.expiry_date),
        chem.storage_location or '',
        _format_decimal(chem.price),
        chem.notes or '',
    ]


def build_chemicals_workbook(user=None, queryset=None):
    if queryset is None:
        queryset = ChemicalProduct.objects.filter(user=user)
    chems = (
        queryset
        .select_related('chemical_type')
        .order_by('chemical_type__name', 'name')
    )

    wb = Workbook()
    ws = wb.active
    ws.title = 'Chemicals'
    ws.append([INDEX_HEADER] + _headers(CHEM_COLUMNS))
    style_header_row(wb, ws)

    for idx, chem in enumerate(chems, start=1):
        ws.append([idx] + _chemical_to_row(chem))

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)
    return wb


def build_chemicals_template_workbook(currency=DEFAULT_CURRENCY):
    wb = Workbook()
    ws = wb.active
    ws.title = 'Chemicals'
    ws.append(_headers(CHEM_COLUMNS))
    style_header_row(wb, ws)

    ws.append([
        'D-76', 'Kodak', 'Developer (B&W)', 'Powder', 'Volume',
        5.0, 'l', 5.0, '', '', '',
        'No', '', '15.06.2027', 'Fridge', 1200.00, '',
    ])

    for col_letter, values, title in [
        ('D', list(CHEM_STATE_LABELS.values()), 'State'),
        ('E', list(CHEM_ACCOUNTING_LABELS.values()), 'Accounting type'),
        ('G', list(CHEM_UNIT_LABELS.values()), 'Unit'),
        ('L', ['Yes', 'No'], 'Working solution'),
    ]:
        dv = DataValidation(
            type='list',
            formula1='"' + ','.join(values) + '"',
            allow_blank=False,
            showErrorMessage=True,
            showInputMessage=True,
        )
        dv.errorTitle = f'Invalid value: {title}'
        dv.error = 'Choose a value from the drop-down list'
        dv.promptTitle = title
        dv.prompt = title
        ws.add_data_validation(dv)
        dv.add(f'{col_letter}2:{col_letter}1000')

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)

    add_info_sheet(wb, 'Instructions', [
        'Photochem chemical import template',
        '',
        '1. One row = one chemical item.',
        '2. Required columns: Name, Chemical type, State, Accounting type,',
        '   Quantity, Unit.',
        '3. Chemical type comes from the reference list (admin-managed).',
        '   If the type is missing, ask the administrator to add it.',
        '   Import with an unknown type is rejected.',
        '4. Accounting type:',
        '   - Volume: fill in Initial quantity.',
        '   - Resource: fill in Max uses and Current uses.',
        '5. Working solution: Yes or No.',
        '   Dilution ratio: 1+1, 1+50, 1+1+50 or stock;',
        '   the colon form 1:50 is accepted too.',
        '6. Date format: DD.MM.YYYY.',
        f'   Prices are in {currency}; currency is display-only and is not converted.',
        '7. Import modes:',
        '   - Append: chemicals with an existing name are skipped.',
        '   - Replace all: all current chemicals are deleted and recreated.',
    ])
    return wb