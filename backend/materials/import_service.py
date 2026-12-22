# backend\materials\import_service.py
"""Импорт FilmStock и ChemicalProduct из распарсенных XLSX-строк."""
from django.db import transaction
from django.utils.translation import gettext as _

from photochem_backend.core.dilution_utils import normalize_dilution
from photochem_backend.core.photo_formats import FORMAT_ALIASES
from photochem_backend.core.logger import get_logger
from photochem_backend.core.xlsx_export import (
    parse_bool,
    parse_choice,
    parse_date,
    parse_decimal,
    parse_int,
)

from .models import ChemicalProduct, ChemicalType, FilmStock

logger = get_logger(__name__)


class RowError(Exception):
    """Строка не прошла валидацию; остальные продолжают обрабатываться."""


# --- Алиасы для choice-полей (lowercase → канонический код) ---

FILM_FORMAT_ALIASES = dict(FORMAT_ALIASES)
FILM_TYPE_ALIASES = {
    'negative': 'negative',
    'reversal': 'reversal',
    'slide': 'slide',
}
FILM_COLOR_ALIASES = {
    'color': 'color',
    'bw': 'bw', 'b&w': 'bw', 'black and white': 'bw',
}
CHEM_STATE_ALIASES = {
    'powder': 'powder',
    'liquid': 'liquid',
    'concentrate': 'concentrate',
}
CHEM_ACCOUNTING_ALIASES = {
    'volume': 'volume',
    'resource': 'resource',
}
CHEM_UNIT_ALIASES = {
    'ml': 'ml',
    'l': 'l',
    'g': 'g',
    'kg': 'kg',
}

# Field keys in canonical English import files.
FIELD_NAME = 'name'
FIELD_ISO = 'iso'
FIELD_FORMAT = 'format'
FIELD_FILM_TYPE = 'film_type'
FIELD_COLOR = 'color_type'
FIELD_QUANTITY = 'quantity'
FIELD_FRAMES = 'frames'
FIELD_CHEM_TYPE = 'chemical_type'
FIELD_STATE = 'state'
FIELD_ACCOUNTING = 'accounting_type'
FIELD_UNIT = 'unit'


def _to_str(value, max_len=None):
    if value is None:
        return ''
    s = str(value).strip()
    return s[:max_len] if max_len else s


def _run_import(user, rows, mode, dry_run, model, normalize_row, create_fn,
                doc_type):
    """Общий движок импорта: дедуп по name, dry-run, обработка ошибок."""
    if mode not in ('append', 'replace'):
        raise ValueError(f'mode must be "append" or "replace", got {mode!r}')
    if not isinstance(rows, list):
        raise ValueError('rows must be a list')

    deleted_count = 0
    if mode == 'replace' and not dry_run:
        deleted_count = model.objects.filter(user=user).count()
        model.objects.filter(user=user).delete()
        logger.info(f"Replace mode: deleted {deleted_count} {doc_type} for {user.username}")

    existing_names = set()
    if mode == 'append':
        existing_names = {
            n.lower()
            for n in model.objects.filter(user=user).values_list('name', flat=True)
        }

    created = 0
    skipped = 0
    errors = []

    for idx, row in enumerate(rows, start=1):
        try:
            normalized = normalize_row(row)
            name_key = normalized['name'].lower()
            if mode == 'append' and name_key in existing_names:
                skipped += 1
                continue
            if not dry_run:
                with transaction.atomic():
                    create_fn(user, normalized)
            created += 1
            existing_names.add(name_key)
        except RowError as e:
            errors.append({'row': idx, 'message': str(e)})
        except Exception as e:
            logger.error(f'Import row {idx} failed: {e}', exc_info=True)
            errors.append({'row': idx, 'message': _('Внутренняя ошибка: %(error)s') % {'error': e}})

    result = {
        'created': created,
        'skipped': skipped,
        'errors': errors,
        'deleted': deleted_count,
        'dry_run': dry_run,
        'mode': mode,
    }
    if mode == 'replace' and dry_run:
        result['will_delete'] = model.objects.filter(user=user).count()
    return result


# ============================================================
# Films
# ============================================================

def _normalize_film_row(row):
    if not isinstance(row, dict):
        raise RowError(_('Строка должна быть объектом'))

    name = _to_str(row.get('name'), 100)
    if not name:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_NAME})

    try:
        iso = parse_int(row.get('iso'))
    except ValueError as e:
        raise RowError(_('ISO: %(error)s') % {'error': e})
    if not iso or iso <= 0:
        raise RowError(
            _('Поле %(field)s обязательно (положительное целое)')
            % {'field': FIELD_ISO}
        )

    try:
        fmt = parse_choice(row.get('format'), FILM_FORMAT_ALIASES, FIELD_FORMAT)
        ftype = parse_choice(row.get('film_type'), FILM_TYPE_ALIASES, FIELD_FILM_TYPE)
        color = parse_choice(row.get('color_type'), FILM_COLOR_ALIASES, FIELD_COLOR)
    except ValueError as e:
        raise RowError(str(e))
    if not fmt:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_FORMAT})
    if not ftype:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_FILM_TYPE})
    if not color:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_COLOR})

    try:
        qty = parse_int(row.get('quantity'))
    except ValueError as e:
        raise RowError(_('Количество: %(error)s') % {'error': e})
    if qty is None or qty < 1:
        raise RowError(
            _('Поле %(field)s обязательно (не менее %(minimum)s)')
            % {'field': FIELD_QUANTITY, 'minimum': 1}
        )

    try:
        frames = parse_int(row.get('frames'))
    except ValueError as e:
        raise RowError(_('Кадров на катушке: %(error)s') % {'error': e})
    if frames is not None and frames < 1:
        raise RowError(
            _('Поле %(field)s: целое число не менее %(minimum)s')
            % {'field': FIELD_FRAMES, 'minimum': 1}
        )

    try:
        price = parse_decimal(row.get('price_per_roll'))
        expiry = parse_date(row.get('expiry_date'))
    except ValueError as e:
        raise RowError(str(e))

    return {
        'name': name,
        'iso': iso,
        'format': fmt,
        'film_type': ftype,
        'color_type': color,
        'quantity': qty,
        'frames': frames,
        'price_per_roll': price,
        'expiry_date': expiry,
        'notes': _to_str(row.get('notes')),
    }


def _create_film(user, normalized):
    FilmStock.objects.create(user=user, **normalized)


def import_films(user, rows, mode='append', dry_run=False):
    return _run_import(
        user, rows, mode, dry_run,
        model=FilmStock,
        normalize_row=_normalize_film_row,
        create_fn=_create_film,
        doc_type='films',
    )


# ============================================================
# Chemicals
# ============================================================

def _lookup_chemical_type(name):
    """Строгий поиск типа по имени (case-insensitive)."""
    if not name:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_CHEM_TYPE})
    chem_type = (
        ChemicalType.objects.filter(name__iexact=name).first()
        or ChemicalType.objects.filter(name_en__iexact=name).first()
    )
    if chem_type is None:
        available = ', '.join(
            ChemicalType.objects.values_list('name', flat=True)[:20]
        )
        if available:
            message = _(
                'Тип химиката «%(name)s» не найден в справочнике. '
                'Доступные: %(available)s. Обратитесь к администратору, '
                'чтобы добавить тип.'
            ) % {'name': name, 'available': available}
        else:
            message = _(
                'Тип химиката «%(name)s» не найден в справочнике. '
                'Обратитесь к администратору, чтобы добавить тип.'
            ) % {'name': name}
        raise RowError(message)
    return chem_type


def _normalize_chemical_row(row):
    if not isinstance(row, dict):
        raise RowError(_('Строка должна быть объектом'))

    name = _to_str(row.get('name'), 100)
    if not name:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_NAME})

    chem_type = _lookup_chemical_type(_to_str(row.get('chemical_type'), 100))

    try:
        state = parse_choice(row.get('state'), CHEM_STATE_ALIASES, FIELD_STATE)
        accounting = parse_choice(
            row.get('accounting_type'), CHEM_ACCOUNTING_ALIASES, FIELD_ACCOUNTING
        )
        unit = parse_choice(row.get('unit'), CHEM_UNIT_ALIASES, FIELD_UNIT)
    except ValueError as e:
        raise RowError(str(e))
    if not state:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_STATE})
    if not accounting:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_ACCOUNTING})
    if not unit:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_UNIT})

    try:
        quantity = parse_decimal(row.get('quantity'))
    except ValueError as e:
        raise RowError(_('Количество: %(error)s') % {'error': e})
    if quantity is None or quantity < 0:
        raise RowError(
            _('Поле %(field)s обязательно (не менее %(minimum)s)')
            % {'field': FIELD_QUANTITY, 'minimum': 0}
        )

    try:
        initial_qty = parse_decimal(row.get('initial_quantity'))
        max_uses = parse_int(row.get('max_uses'))
        current_uses = parse_int(row.get('current_uses'))
        recommendation = parse_int(row.get('manufacturer_recommendation'))
        is_working = parse_bool(row.get('is_working_solution'))
        expiry = parse_date(row.get('expiry_date'))
        price = parse_decimal(row.get('price'))
    except ValueError as e:
        raise RowError(str(e))

    # Значения по умолчанию для необязательных полей
    if accounting == 'volume':
        if initial_qty is None:
            initial_qty = quantity
    else:  # resource
        if max_uses is None:
            max_uses = 1
        if current_uses is None:
            current_uses = 0
        if initial_qty is None:
            initial_qty = quantity

    return {
        'name': name,
        'brand': _to_str(row.get('brand'), 100),
        'chemical_type': chem_type,
        'state': state,
        'accounting_type': accounting,
        'quantity': quantity,
        'unit': unit,
        'initial_quantity': initial_qty,
        'max_uses': max_uses if max_uses is not None else 1,
        'current_uses': current_uses if current_uses is not None else 0,
        'manufacturer_recommendation': recommendation,
        'is_working_solution': bool(is_working) if is_working is not None else False,
        'dilution_ratio': normalize_dilution(_to_str(row.get('dilution_ratio'), 50)),
        'expiry_date': expiry,
        'storage_location': _to_str(row.get('storage_location'), 100),
        'price': price,
        'notes': _to_str(row.get('notes')),
    }


def _create_chemical(user, normalized):
    ChemicalProduct.objects.create(user=user, **normalized)


def import_chemicals(user, rows, mode='append', dry_run=False):
    return _run_import(
        user, rows, mode, dry_run,
        model=ChemicalProduct,
        normalize_row=_normalize_chemical_row,
        create_fn=_create_chemical,
        doc_type='chemicals',
    )