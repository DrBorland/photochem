# backend\devchart\xlsx_service.py
"""Построение XLSX-книг для рецептов: экспорт и шаблон импорта.

Экспорт содержит колонку «№» (порядковый номер строки) + 11 плоских
колонок + служебную колонку «Этапы (не редактировать)» с JSON
{stages, auto_advance, advance_delay}. Колонка «Этапы» позволяет
сохранить кастомные этапы таймера при экспорте-импорте (бэкап).

В шаблоне импорта нет ни «№», ни «Этапы» — там этапы генерируются
по стандарту из process_type + time_135. Колонка «№» при импорте
игнорируется (фронт не маппит этот ключ).
"""
import json

from openpyxl import Workbook
from openpyxl.utils import get_column_letter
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

from .models import UserRecipe

FLAT_COLUMNS = [
    ('name', 'Name'),
    ('film_name', 'Film'),
    ('developer_name', 'Developer'),
    ('dilution', 'Dilution'),
    ('iso', 'ISO'),
    ('shot_iso', 'Shooting EI'),
    ('push_stops', 'Push/pull (stops)'),
    ('process_type', 'Process type'),
    ('time_135', 'Time 135'),
    ('time_120', 'Time 120'),
    ('time_sheet', 'Time sheet'),
    ('temp_c', 'Temperature'),
    ('notes', 'Notes'),
]

STAGES_JSON_HEADER = 'Stages (do not edit)'

PROCESS_TYPE_LABELS = {
    'bw': 'B&W',
    'bw_reversal': 'B&W reversal',
    'e6': 'E-6 (Slide)',
    'c41': 'C-41 (Negative)',
}

PROCESS_TYPE_COLUMN_INDEX = next(
    i for i, (field, _header) in enumerate(FLAT_COLUMNS)
    if field == 'process_type'
)


def _headers(columns):
    return [header for _field, header in columns]


def _serialize_stages(timer_preset):
    if timer_preset is None:
        return ''
    return json.dumps(
        {
            'stages': timer_preset.stages,
            'auto_advance': timer_preset.auto_advance,
            'advance_delay': timer_preset.advance_delay,
        },
        ensure_ascii=False,
        separators=(',', ':'),
    )


def _recipe_to_flat_row(recipe):
    row = []
    for field, header in FLAT_COLUMNS:
        value = getattr(recipe, field, None)
        if field == 'process_type':
            value = PROCESS_TYPE_LABELS.get(value, value)
        elif field == 'dilution' and value:
            value = format_dilution(value, value)
        elif field in ('time_135', 'time_120', 'time_sheet') and value:
            value = format_duration(value, value)
        row.append(value if value is not None else '')
    return row


def build_recipes_workbook(user):
    """Экспорт всех рецептов пользователя — № + плоские поля + stages JSON."""
    recipes = (
        UserRecipe.objects
        .filter(user=user)
        .select_related('timer_preset')
        .order_by('name')
    )

    wb = Workbook()
    ws = wb.active
    ws.title = 'Recipes'

    header = [INDEX_HEADER] + _headers(FLAT_COLUMNS) + [STAGES_JSON_HEADER]
    ws.append(header)
    style_header_row(wb, ws)

    for idx, recipe in enumerate(recipes, start=1):
        row = [idx] + _recipe_to_flat_row(recipe)
        row.append(_serialize_stages(getattr(recipe, 'timer_preset', None)))
        ws.append(row)

    auto_width_columns(ws, max_width=60)
    # Служебная колонка — узкая, машинная. Она всегда последняя.
    stages_col_letter = get_column_letter(ws.max_column)
    ws.column_dimensions[stages_col_letter].width = 20
    freeze_header_row(ws)
    return wb


def build_recipes_template_workbook():
    """Шаблон для импорта чужих рецептов — без «№» и без «Этапы».

    Этапы генерируются по стандарту из process_type + time_135.
    """
    wb = Workbook()
    ws = wb.active
    ws.title = 'Recipes'

    ws.append(_headers(FLAT_COLUMNS))
    style_header_row(wb, ws)

    ws.append([
        'Tri-X + D-76',
        'Kodak Tri-X 400',
        'D-76',
        'stock',
        '400',
        'B&W',
        '6:45',
        '7:30',
        '6:45',
        20,
        'Classic combination. Baseline for Tri-X.',
    ])

    col_letter = chr(ord('A') + PROCESS_TYPE_COLUMN_INDEX)
    dv = DataValidation(
        type='list',
        formula1='"' + ','.join(PROCESS_TYPE_LABELS.values()) + '"',
        allow_blank=False,
        showErrorMessage=True,
        showInputMessage=True,
    )
    dv.errorTitle = 'Invalid process type'
    dv.error = 'Choose a value from the drop-down list'
    dv.promptTitle = 'Process type'
    dv.prompt = 'B&W, B&W reversal, E-6 (Slide) or C-41 (Negative)'
    ws.add_data_validation(dv)
    dv.add(f'{col_letter}2:{col_letter}1000')

    auto_width_columns(ws)
    freeze_header_row(ws)

    add_info_sheet(wb, 'Instructions', [
        'Photochem recipe import template',
        '',
        '1. Fill in the "Recipes" sheet. One row = one recipe.',
        '2. Required columns: Film, Developer, Process type.',
        '   Name may be empty - it is generated as "Film + Developer"',
        '   (with a numeric suffix on collisions).',
        '3. Times use "6:45" (minutes:seconds) or "8" (minutes only).',
        '   Dilution: 1+1, 1+50, 1+1+50 or stock;',
        '   the colon form 1:50 is accepted too.',
        '4. Timer stages are generated from the process type and 135 mm time',
        '   (or 120 / sheet if 135 is empty).',
        '   If no time is set, the recipe is created without a timer preset.',
        '5. Process type is selected from the drop-down list.',
        '6. The example in the first row can be kept or deleted.',
        '',
        'Import modes:',
        '  - Append: recipes with existing names are skipped.',
        '  - Replace all: all current recipes are deleted and recreated.',
        '',
        'Custom timer stages:',
        '  Use a file from "Export to Excel" - it has the service column',
        '  "Stages (do not edit)". Do not modify it unless you know what',
        '  you are doing. An empty column means stages are generated.',
    ])
    return wb