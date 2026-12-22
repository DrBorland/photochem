# backend/knowledge/xlsx_service.py
"""XLSX для базы знаний: экспорт карточек и шаблоны импорта.

Контракт формата общий для проекта: заголовки, примеры строк и инструкции —
всегда английские, независимо от языка интерфейса. Первая колонка «No.» есть
только в экспорте и при импорте игнорируется (фронт её не маппит).
"""
from openpyxl import Workbook
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from photochem_backend.core.currencies import DEFAULT_CURRENCY
from photochem_backend.core.photo_formats import FORMAT_CHOICES
from photochem_backend.core.xlsx_export import (
    INDEX_HEADER,
    add_info_sheet,
    auto_width_columns,
    freeze_header_row,
    style_header_row,
)

from .models import Camera, DeveloperCard, FilmCard, LabCard, Lens

STATUS_LABELS = {
    'in_use': 'In use',
    'borrowed': 'Borrowed',
    'wishlist': 'Wishlist',
    'sold': 'Sold',
    'broken': 'Not working',
}

CONDITION_LABELS = {
    'excellent': 'Excellent',
    'good': 'Good',
    'fair': 'Fair',
    'poor': 'Poor',
    'parts': 'For parts',
}

LENS_TYPE_LABELS = {
    'prime': 'Prime',
    'zoom': 'Zoom',
}

COLOR_TYPE_LABELS = {
    'color': 'Color',
    'bw': 'B&W',
}

FILM_TYPE_LABELS = {
    'negative': 'Negative',
    'reversal': 'Reversal',
    'slide': 'Slide',
}

FORMAT_LABELS = {
    code: ('Sheet' if code == 'sheet' else code) for code, _label in FORMAT_CHOICES
}

CAMERA_COLUMNS = [
    ('name', 'Name'),
    ('brand', 'Brand'),
    ('format', 'Format'),
    ('mount', 'Mount'),
    ('years', 'Years'),
    ('serial_number', 'Serial number'),
    ('status', 'Status'),
    ('condition', 'Condition'),
    ('purchase_date', 'Purchase date'),
    ('purchase_price', 'Purchase price'),
    ('notes', 'Notes'),
]

LENS_COLUMNS = [
    ('name', 'Name'),
    ('brand', 'Brand'),
    ('mount', 'Mount'),
    ('years', 'Years'),
    ('lens_type', 'Lens type'),
    ('focal_min', 'Focal min (mm)'),
    ('focal_max', 'Focal max (mm)'),
    ('aperture_min', 'Aperture from'),
    ('aperture_max', 'Max aperture'),
    ('serial_number', 'Serial number'),
    ('status', 'Status'),
    ('condition', 'Condition'),
    ('purchase_date', 'Purchase date'),
    ('purchase_price', 'Purchase price'),
    ('notes', 'Notes'),
]

DEVELOPER_COLUMNS = [
    ('name', 'Name'),
    ('rating', 'Rating'),
    ('tags', 'Tags'),
    ('notes', 'Notes'),
]

FILM_COLUMNS = [
    ('name', 'Name'),
    ('iso', 'ISO'),
    ('color_type', 'Color type'),
    ('film_type', 'Film type'),
    ('rating', 'Rating'),
    ('tags', 'Tags'),
    ('notes', 'Notes'),
]

LAB_COLUMNS = [
    ('name', 'Name'),
    ('address', 'Address'),
    ('url', 'URL'),
    ('rating', 'Rating'),
    ('tags', 'Tags'),
    ('notes', 'Notes'),
]

KNOWLEDGE_COLUMNS = {
    'camera': CAMERA_COLUMNS,
    'lens': LENS_COLUMNS,
    'developer': DEVELOPER_COLUMNS,
    'film': FILM_COLUMNS,
    'lab': LAB_COLUMNS,
}
KNOWLEDGE_MODELS = {
    'camera': Camera,
    'lens': Lens,
    'developer': DeveloperCard,
    'film': FilmCard,
    'lab': LabCard,
}
SHEET_TITLES = {
    'camera': 'Cameras',
    'lens': 'Lenses',
    'developer': 'Developers',
    'film': 'Films',
    'lab': 'Labs',
}
ENDPOINT_NAMES = {
    'camera': 'cameras',
    'lens': 'lenses',
    'developer': 'developers',
    'film': 'films',
    'lab': 'labs',
}


def _headers(columns):
    return [header for _field, header in columns]


def _column_letter(columns, field):
    fields = [column_field for column_field, _header in columns]
    return get_column_letter(fields.index(field) + 1)


def _format_date(value):
    return value.strftime('%d.%m.%Y') if value else ''


def _format_decimal(value):
    return float(value) if value is not None else ''


def _format_int(value):
    return value if value is not None else ''


def _camera_to_row(camera):
    return [
        camera.name,
        camera.brand or '',
        FORMAT_LABELS.get(camera.format, camera.format) if camera.format else '',
        camera.mount or '',
        camera.years or '',
        camera.serial_number or '',
        STATUS_LABELS.get(camera.status, camera.status),
        CONDITION_LABELS.get(camera.condition, camera.condition)
        if camera.condition
        else '',
        _format_date(camera.purchase_date),
        _format_decimal(camera.purchase_price),
        camera.notes or '',
    ]


def _lens_to_row(lens):
    return [
        lens.name,
        lens.brand or '',
        lens.mount or '',
        lens.years or '',
        LENS_TYPE_LABELS.get(lens.lens_type, lens.lens_type)
        if lens.lens_type
        else '',
        _format_int(lens.focal_min),
        _format_int(lens.focal_max),
        _format_decimal(lens.aperture_min),
        _format_decimal(lens.aperture_max),
        lens.serial_number or '',
        STATUS_LABELS.get(lens.status, lens.status),
        CONDITION_LABELS.get(lens.condition, lens.condition)
        if lens.condition
        else '',
        _format_date(lens.purchase_date),
        _format_decimal(lens.purchase_price),
        lens.notes or '',
    ]


def _developer_to_row(card):
    return [
        card.name,
        _format_int(card.rating),
        ', '.join(card.tags or []),
        card.notes or '',
    ]


def _film_to_row(card):
    return [
        card.name,
        _format_int(card.iso),
        COLOR_TYPE_LABELS.get(card.color_type, card.color_type)
        if card.color_type
        else '',
        FILM_TYPE_LABELS.get(card.film_type, card.film_type)
        if card.film_type
        else '',
        _format_int(card.rating),
        ', '.join(card.tags or []),
        card.notes or '',
    ]


def _lab_to_row(card):
    return [
        card.name,
        card.address or '',
        card.url or '',
        _format_int(card.rating),
        ', '.join(card.tags or []),
        card.notes or '',
    ]


ROW_BUILDERS = {
    'camera': _camera_to_row,
    'lens': _lens_to_row,
    'developer': _developer_to_row,
    'film': _film_to_row,
    'lab': _lab_to_row,
}


def build_workbook(kind, user=None, queryset=None):
    """Экспорт карточек базы знаний в XLSX."""
    columns = KNOWLEDGE_COLUMNS[kind]
    model = KNOWLEDGE_MODELS[kind]
    if queryset is None:
        queryset = model.objects.filter(user=user)
    items = queryset.order_by('name')
    to_row = ROW_BUILDERS[kind]

    wb = Workbook()
    ws = wb.active
    ws.title = SHEET_TITLES[kind]
    ws.append([INDEX_HEADER] + _headers(columns))
    style_header_row(wb, ws)

    for idx, item in enumerate(items, start=1):
        ws.append([idx] + to_row(item))

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)
    return wb


def _add_validation(ws, letter, values, title, prompt):
    validation = DataValidation(
        type='list',
        formula1='"' + ','.join(values) + '"',
        allow_blank=True,
        showErrorMessage=True,
        showInputMessage=True,
    )
    validation.errorTitle = f'Invalid value: {title}'
    validation.error = 'Choose a value from the drop-down list'
    validation.promptTitle = title
    validation.prompt = prompt
    ws.add_data_validation(validation)
    validation.add(f'{letter}2:{letter}1000')


def build_template(kind, currency=DEFAULT_CURRENCY):
    """Шаблон импорта: заголовки, пример строки, списки и инструкции."""
    columns = KNOWLEDGE_COLUMNS[kind]
    wb = Workbook()
    ws = wb.active
    ws.title = SHEET_TITLES[kind]
    ws.append(_headers(columns))
    style_header_row(wb, ws)

    if kind == 'camera':
        ws.append([
            'Nikon FM2', 'Nikon', '135', 'Nikon F', '1977–2001', 'N1234567',
            'In use', 'Good', '15.06.2024', 18000.00, 'Bought used',
        ])
        validations = [
            ('format', list(FORMAT_LABELS.values()), 'Format',
             '135 / 120 / Sheet'),
            ('status', list(STATUS_LABELS.values()), 'Status',
             'In use / Borrowed / Wishlist / Sold / Not working'),
            ('condition', list(CONDITION_LABELS.values()), 'Condition',
             'Excellent / Good / Fair / Poor / For parts'),
        ]
        info = [
            'Photochem camera import template',
            '',
            '1. One row = one camera card.',
            '2. Required column: Name.',
            '3. Optional: Brand, Format, Mount, Years, Serial number,',
            '   Status, Condition, Purchase date, Purchase price, Notes.',
            '4. Years is free text: 1977-2001, since 1985, unknown.',
            '5. Status: In use / Borrowed / Wishlist / Sold / Not working.',
            '   Default: In use.',
            '6. Condition: Excellent / Good / Fair / Poor / For parts.',
            '7. Date format: DD.MM.YYYY.',
            f'   Prices are in {currency}; currency is display-only and is not converted.',
            '8. Import modes:',
            '   - Append: cameras with an existing name (case-insensitive) are skipped.',
            '   - Replace all: all current camera cards are deleted and recreated.',
        ]
    elif kind == 'lens':
        ws.append([
            'Nikkor 28-105mm f/3.5-4.5 D', 'Nikon', 'Nikon F', '1992–2001',
            'Zoom', 28, 105, 3.5, 4.5, 'N1234567', 'In use', 'Good',
            '15.06.2024', 12000.00, 'Bought used',
        ])
        validations = [
            ('lens_type', list(LENS_TYPE_LABELS.values()), 'Lens type',
             'Prime / Zoom'),
            ('status', list(STATUS_LABELS.values()), 'Status',
             'In use / Borrowed / Wishlist / Sold / Not working'),
            ('condition', list(CONDITION_LABELS.values()), 'Condition',
             'Excellent / Good / Fair / Poor / For parts'),
        ]
        info = [
            'Photochem lens import template',
            '',
            '1. One row = one lens card.',
            '2. Required column: Name.',
            '3. Optional: Brand, Mount, Years, Lens type, Focal min,',
            '   Focal max, Aperture from, Max aperture, Serial number, Status,',
            '   Condition, Purchase date, Purchase price, Notes.',
            '4. Lens type: Prime / Zoom.',
            '5. Years is free text: 1986-2005, since 2001, unknown.',
            '6. Status: In use / Borrowed / Wishlist / Sold / Not working.',
            '   Default: In use.',
            '7. Condition: Excellent / Good / Fair / Poor / For parts.',
            '8. Focal lengths are integers (mm). Aperture: for a zoom fill',
            '   "Aperture from" and "Max aperture" (3.5 and 4.5 for f/3.5-4.5);',
            '   for a prime fill only "Max aperture" (1.8).',
            '9. Date format: DD.MM.YYYY.',
            f'   Prices are in {currency}; currency is display-only and is not converted.',
            '10. Import modes:',
            '   - Append: lenses with an existing name (case-insensitive) are skipped.',
            '   - Replace all: all current lens cards are deleted and recreated.',
        ]
    elif kind == 'lab':
        ws.append([
            'Photo Lab', 'Moscow, Example st. 1', 'https://example.com', 5,
            'color, e-6', 'Development and scanning',
        ])
        validations = [
            ('rating', ['1', '2', '3', '4', '5'], 'Rating', '1 to 5'),
        ]
        info = [
            'Photochem lab card import template',
            '',
            '1. One row = one lab card.',
            '2. Required column: Name.',
            '3. Optional: Address, URL, Rating, Tags, Notes.',
            '4. URL must start with http:// or https://.',
            '5. Rating is an integer from 1 to 5.',
            '6. Tags are comma-separated: color, e-6.',
            '7. Import modes:',
            '   - Append: labs with an existing name (case-insensitive) are skipped.',
            '   - Replace all: all current lab cards are deleted and recreated.',
        ]
    elif kind == 'developer':
        ws.append(['D-76', 5, 'b&w, classic', 'Classic black-and-white developer'])
        validations = [
            ('rating', ['1', '2', '3', '4', '5'], 'Rating', '1 to 5'),
        ]
        info = [
            'Photochem developer card import template',
            '',
            '1. One row = one developer card.',
            '2. Required column: Name.',
            '3. Optional: Rating, Tags, Notes.',
            '4. Rating is an integer from 1 to 5.',
            '5. Tags are comma-separated: b&w, classic.',
            '6. Import modes:',
            '   - Append: developers with an existing name (case-insensitive) are skipped.',
            '   - Replace all: all current developer cards are deleted and recreated.',
        ]
    else:  # film
        ws.append([
            'Ilford HP5 Plus 400', 400, 'B&W', 'Negative', 5,
            'b&w, reportage', 'Flexible black-and-white film',
        ])
        validations = [
            ('color_type', list(COLOR_TYPE_LABELS.values()), 'Color type',
             'Color / B&W'),
            ('film_type', list(FILM_TYPE_LABELS.values()), 'Film type',
             'Negative / Reversal / Slide'),
            ('rating', ['1', '2', '3', '4', '5'], 'Rating', '1 to 5'),
        ]
        info = [
            'Photochem film card import template',
            '',
            '1. One row = one film card.',
            '2. Required column: Name.',
            '3. Optional: ISO, Color type, Film type, Rating, Tags, Notes.',
            '4. Color type: Color / B&W.',
            '5. Film type: Negative / Reversal / Slide.',
            '6. Rating is an integer from 1 to 5.',
            '7. Tags are comma-separated: b&w, reportage.',
            '8. Import modes:',
            '   - Append: films with an existing name (case-insensitive) are skipped.',
            '   - Replace all: all current film cards are deleted and recreated.',
        ]

    for field, values, title, prompt in validations:
        _add_validation(ws, _column_letter(columns, field), values, title, prompt)

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)
    add_info_sheet(wb, 'Instructions', info)
    return wb
