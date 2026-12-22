# backend\photochem_backend\core\xlsx_export.py
"""Общие хелперы для экспорта/импорта XLSX через openpyxl.

Используется всеми аппами (devchart, materials, scans): экспорт — через
build_*_workbook в каждом аппе, парсинг ячеек — через helpers ниже.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from django.http import HttpResponse
from django.utils.translation import gettext as _
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from .logger import get_logger

logger = get_logger(__name__)

XLSX_CONTENT_TYPE = (
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
)

DEFAULT_HEADER_FILL = '34495E'
DEFAULT_HEADER_FONT = 'FFFFFF'

# Заголовок колонки порядкового номера. Присутствует только в экспорте,
# при импорте игнорируется (фронт не маппит этот ключ).
INDEX_HEADER = 'No.'


# --- Writing helpers ---

def create_xlsx_response(filename):
    response = HttpResponse(content_type=XLSX_CONTENT_TYPE)
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response


def save_workbook_to_response(workbook, response):
    workbook.save(response)
    return response


def style_header_row(workbook, sheet, fill_color=DEFAULT_HEADER_FILL,
                     font_color=DEFAULT_HEADER_FONT):
    fill = PatternFill(start_color=fill_color, end_color=fill_color,
                       fill_type='solid')
    font = Font(color=font_color, bold=True)
    align = Alignment(horizontal='center', vertical='center')
    for cell in sheet[1]:
        cell.fill = fill
        cell.font = font
        cell.alignment = align


def auto_width_columns(sheet, min_width=10, max_width=50):
    for column in sheet.columns:
        col_letter = get_column_letter(column[0].column)
        max_len = 0
        for cell in column:
            if cell.value is not None:
                max_len = max(max_len, len(str(cell.value)))
        width = min(max(max_len + 2, min_width), max_width)
        sheet.column_dimensions[col_letter].width = width


def freeze_header_row(sheet):
    sheet.freeze_panes = 'A2'


def add_info_sheet(workbook, title, rows):
    sheet = workbook.create_sheet(title)
    sheet.column_dimensions['A'].width = 80
    for row in rows:
        sheet.append([row])
    return sheet


def log_export_start(document_type, item_count):
    logger.info(f"XLSX export start | type={document_type} | items={item_count}")


def log_export_success(document_type, item_count):
    logger.info(f"XLSX export success | type={document_type} | items={item_count}")


def log_export_error(document_type, error):
    logger.error(f"XLSX export error | type={document_type} | error={error}",
                 exc_info=True)


# --- Parsing helpers (used by import_service of each app) ---

def _last_day_of_month(value):
    """Последний день месяца — «годен до конца месяца»."""
    if value.month == 12:
        return value.replace(day=31)
    return value.replace(day=1).replace(month=value.month + 1) - timedelta(days=1)


def parse_date(value):
    if value is None or value == '':
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        try:
            return (datetime(1899, 12, 30) + timedelta(days=float(value))).date()
        except (ValueError, OverflowError):
            raise ValueError(
                _('Некорректная дата (Excel serial): %(value)r')
                % {'value': value}
            )
    s = str(value).strip()
    if not s:
        return None
    iso_part = s.split('T', 1)[0]
    try:
        return datetime.strptime(iso_part, '%Y-%m-%d').date()
    except ValueError:
        pass
    for fmt in ('%d.%m.%Y', '%d.%m.%y'):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    # Срок годности плёнки указывают месяцем и годом — как на коробке
    # (05.2027, 05/2027). Числа в таком случае нет, поэтому считаем, что
    # плёнка годна до конца этого месяца.
    for fmt in ('%m.%Y', '%m.%y'):
        try:
            return _last_day_of_month(datetime.strptime(s.replace('/', '.'), fmt).date())
        except ValueError:
            continue
    raise ValueError(
        _('Некорректная дата: %(value)r. Ожидалось ДД.ММ.ГГГГ, ГГГГ-ММ-ДД или ММ.ГГГГ')
        % {'value': value}
    )


def parse_decimal(value):
    if value is None or value == '':
        return None
    if isinstance(value, bool):
        raise ValueError(
            _('Ожидалось число, получено: %(value)r') % {'value': value}
        )
    if isinstance(value, (int, float)):
        return Decimal(str(value))
    if isinstance(value, Decimal):
        return value
    s = str(value).strip().replace(',', '.')
    if not s:
        return None
    try:
        return Decimal(s)
    except InvalidOperation:
        raise ValueError(
            _('Некорректное число: %(value)r') % {'value': value}
        )


def parse_int(value):
    if value is None or value == '':
        return None
    if isinstance(value, bool):
        raise ValueError(
            _('Ожидалось целое число, получено: %(value)r') % {'value': value}
        )
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if value.is_integer():
            return int(value)
        raise ValueError(
            _('Ожидалось целое число, получено: %(value)r') % {'value': value}
        )
    s = str(value).strip()
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        try:
            f = float(s.replace(',', '.'))
            if f.is_integer():
                return int(f)
        except ValueError:
            pass
    raise ValueError(
        _('Ожидалось целое число, получено: %(value)r') % {'value': value}
    )


def parse_bool(value):
    if value is None or value == '':
        return None
    if isinstance(value, bool):
        return value
    s = str(value).strip().lower()
    if s in ('yes', 'true', '1', 'y'):
        return True
    if s in ('no', 'false', '0', 'n'):
        return False
    raise ValueError(
        _('Ожидалось «Yes» или «No», получено: %(value)r') % {'value': value}
    )


def parse_choice(value, aliases, field_label):
    if value is None or value == '':
        return None
    s = str(value).strip().lower()
    if s in aliases:
        return aliases[s]
    allowed = ', '.join(sorted(set(aliases.values())))
    raise ValueError(
        _('Некорректное значение %(field)s: %(value)r. Допустимые: %(allowed)s')
        % {'field': field_label, 'value': value, 'allowed': allowed}
    )