# backend\scans\xlsx_service.py
"""Построение XLSX для сканов: экспорт и шаблон импорта.

В экспорте первая колонка — «№», содержащая реальный catalog_number
(номер физического сливера, вычисляется по хронологии). При импорте
эта колонка игнорируется — catalog_number пересчитывается автоматически.
В шаблоне её нет.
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
from photochem_backend.core.time_utils import format_duration
from photochem_backend.core.dilution_utils import format_dilution
from photochem_backend.core.photo_formats import FORMAT_LABELS

from .models import Scan


SCAN_COLUMNS = [
    ('scan_date', 'Date'),
    ('location', 'Location'),
    ('film', 'Film'),
    ('film_format', 'Film format'),
    ('frames', 'Frames'),
    ('ei', 'EI'),
    ('development_type', 'Development type'),
    ('camera', 'Camera'),
    ('lenses', 'Lenses'),
    ('developer', 'Developer'),
    ('dilution', 'Dilution'),
    ('development_time', 'Time (MM:SS)'),
    ('lab_name', 'Lab name'),
    ('comments', 'Comments'),
    ('link', 'Link'),
]


def _headers(columns):
    return [header for _field, header in columns]

DEV_TYPE_LABELS = {
    'home': 'Home',
    'lab': 'Lab',
}


def _scan_to_row(scan):
    return [
        scan.scan_date,
        scan.location or '',
        scan.film or '',
        FORMAT_LABELS.get(scan.film_format, scan.film_format or ''),
        scan.frames if scan.frames is not None else '',
        scan.ei if scan.ei is not None else '',
        DEV_TYPE_LABELS.get(scan.development_type, scan.development_type),
        scan.camera or '',
        scan.lenses or '',
        scan.developer or '',
        format_dilution(scan.dilution or '', ''),
        format_duration(scan.development_time, '') if scan.development_time is not None else '',
        scan.lab_name or '',
        scan.comments or '',
        scan.link or '',
    ]


def _apply_date_format_to_column(ws, col_letter, first_row=2, last_row=1000):
    for row in range(first_row, last_row + 1):
        cell = ws[f'{col_letter}{row}']
        cell.number_format = 'DD.MM.YYYY'


def build_scans_workbook(user):
    scans = (
        Scan.objects.filter(user=user)
        .order_by('scan_date', 'catalog_number')
    )

    wb = Workbook()
    ws = wb.active
    ws.title = 'Scans'
    ws.append([INDEX_HEADER] + _headers(SCAN_COLUMNS))
    style_header_row(wb, ws)

    for scan in scans:
        # «№» = реальный номер сливера, а не порядковый в файле
        ws.append([scan.catalog_number] + _scan_to_row(scan))

    # Дата теперь во второй колонке (B), потому что A = «№»
    if ws.max_row >= 2:
        _apply_date_format_to_column(ws, 'B', first_row=2, last_row=ws.max_row)

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)
    return wb


def build_scans_template_workbook():
    wb = Workbook()
    ws = wb.active
    ws.title = 'Scans'
    ws.append(_headers(SCAN_COLUMNS))
    style_header_row(wb, ws)

    ws.append([
        '2024-06-15',
        'Gorky Park',
        'Kodak Tri-X 400',
        '135',
        36,
        '',
        'Home',
        'Nikon FM2',
        '50mm, 85mm',
        'D-76',
        '1+1',
        '9:30',
        '',
        'Sunset shoot',
        'https://example.com/p/1',
    ])
    _apply_date_format_to_column(ws, 'A', first_row=2, last_row=2)

    dv = DataValidation(
        type='list',
        formula1='"' + ','.join(DEV_TYPE_LABELS.values()) + '"',
        allow_blank=False,
        showErrorMessage=True,
        showInputMessage=True,
    )
    dv.errorTitle = 'Invalid value: Development type'
    dv.error = 'Choose Home or Lab'
    dv.promptTitle = 'Development type'
    dv.prompt = 'Home or Lab'
    ws.add_data_validation(dv)
    # Формат и кадры стоят сразу после Film, поэтому тип проявки — колонка F.
    dv.add('F2:F1000')

    format_dv = DataValidation(
        type='list',
        formula1='"' + ','.join(FORMAT_LABELS.values()) + '"',
        allow_blank=True,
        showErrorMessage=True,
        showInputMessage=True,
    )
    format_dv.errorTitle = 'Invalid value: Film format'
    format_dv.error = 'Choose a format from the drop-down list'
    format_dv.promptTitle = 'Film format'
    format_dv.prompt = '135 / 120 / 220 / 110 / 126 / Sheet'
    ws.add_data_validation(format_dv)
    format_dv.add('D2:D1000')

    auto_width_columns(ws, max_width=50)
    freeze_header_row(ws)

    add_info_sheet(wb, 'Instructions', [
        'Photochem scan catalog import template',
        '',
        '1. One row = one shooting session (one sleeve).',
        '2. Required columns: Date, Location, Film, Development type.',
        '   Optional: Film format (drop-down list) and Frames — how many',
        '   frames were actually shot (36, 24, 5...); for sheet film the',
        '   number of sheets.',
        '3. The catalog number is NOT entered - it is recalculated',
        '   chronologically by shooting date. Inserting a record in the',
        '   middle shifts all following numbers.',
        '4. Development type: Home or Lab (drop-down list).',
        '5. For Home: fill in Developer, Dilution, Time (MM:SS).',
        '   Dilution: 1+1, 1+50, 1+1+50 or stock;',
        '   the colon form 1:50 is accepted too.',
        '   For Lab: fill in Lab name.',
        '6. Lenses: comma-separated, e.g. "50mm, 85mm".',
        '7. Date format: DD.MM.YYYY.',
        '8. Import modes:',
        '   - Append: new records are added to existing ones.',
        '     Duplicates are NOT checked - importing twice doubles records.',
        '     Use Replace all to overwrite.',
        '   - Replace all: the whole catalog is deleted and recreated.',
    ])
    return wb