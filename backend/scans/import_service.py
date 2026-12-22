# backend\scans\import_service.py
"""Импорт Scan из распарсенных XLSX-строк.

Использует bulk_create (обходит Scan.save()) и затем один пересчёт номеров:
в режиме «Заменить всё» номера 1..n назначаются сразу при вставке,
в режиме «Дополнить» — один renumber_all в конце.

Дубликаты в режиме «Дополнить» НЕ проверяются — это осознанное решение:
каталог сканов = журнал съёмок, дубли означают реальную повторную съёмку.

Безопасность: при mode='replace' старые записи удаляются ТОЛЬКО если
есть хотя бы одна валидная строка для вставки, и удаление происходит
в той же транзакции, что и вставка (rollback при ошибке).
"""
from django.db import transaction
from django.utils.translation import gettext as _

from photochem_backend.core.logger import get_logger
from photochem_backend.core.photo_formats import FORMAT_ALIASES
from photochem_backend.core.xlsx_export import parse_choice, parse_date, parse_int
from photochem_backend.core.dilution_utils import normalize_dilution
from photochem_backend.core.time_utils import duration_to_minutes

from .models import Scan
from .numbering import renumber_all

logger = get_logger(__name__)


class RowError(Exception):
    """Строка не прошла валидацию; остальные продолжают обрабатываться."""


DEV_TYPE_ALIASES = {
    'home': 'home',
    'lab': 'lab',
}

# Canonical English field keys.
FIELD_DATE = 'scan_date'
FIELD_LOCATION = 'location'
FIELD_FILM = 'film'
FIELD_DEV_TYPE = 'development_type'


def _to_str(value, max_len=None):
    if value is None:
        return ''
    s = str(value).strip()
    return s[:max_len] if max_len else s


def _normalize_scan_row(row):
    if not isinstance(row, dict):
        raise RowError(_('Строка должна быть объектом'))

    try:
        scan_date = parse_date(row.get('scan_date'))
    except ValueError as e:
        raise RowError(_('Дата: %(error)s') % {'error': e})
    if scan_date is None:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_DATE})

    location = _to_str(row.get('location'), 100)
    if not location:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_LOCATION})

    film = _to_str(row.get('film'), 50)
    if not film:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_FILM})

    try:
        film_format = parse_choice(
            row.get('film_format'), FORMAT_ALIASES, 'Film format'
        )
    except ValueError as e:
        raise RowError(str(e))

    try:
        frames = parse_int(row.get('frames'))
    except ValueError as e:
        raise RowError(_('Кадров на катушке: %(error)s') % {'error': e})
    if frames is not None and frames < 1:
        raise RowError(_('Кадров на катушке должно быть не менее 1'))

    try:
        dev_type = parse_choice(
            row.get('development_type'), DEV_TYPE_ALIASES, FIELD_DEV_TYPE
        )
    except ValueError as e:
        raise RowError(str(e))
    if not dev_type:
        raise RowError(
            _('Поле %(field)s обязательно') % {'field': FIELD_DEV_TYPE}
        )

    dev_time = None
    if row.get('development_time') not in (None, ''):
        dev_time = duration_to_minutes(row.get('development_time'))
        if dev_time is None:
            raise RowError(
                _('Время проявки: укажите MM:SS (например, 9:15) или минуты')
            )

    link = _to_str(row.get('link'))
    if link and not (link.startswith('http://') or link.startswith('https://')):
        raise RowError(
            _('Ссылка должна начинаться с http:// или https://: %(link)r')
            % {'link': link}
        )

    return {
        'scan_date': scan_date,
        'location': location,
        'film': film,
        'film_format': film_format or '',
        'frames': frames,
        'development_type': dev_type,
        'camera': _to_str(row.get('camera'), 50),
        'lenses': _to_str(row.get('lenses')),
        'developer': _to_str(row.get('developer'), 50),
        'dilution': normalize_dilution(_to_str(row.get('dilution'), 50)),
        'development_time': dev_time,
        'lab_name': _to_str(row.get('lab_name'), 100),
        'comments': _to_str(row.get('comments')),
        'link': link,
    }


def import_scans(user, rows, mode='append', dry_run=False):
    """Импорт сканов.

    Args:
        user: владелец.
        rows: список dict (распарсенные строки XLSX).
        mode: 'append' (только добавить) | 'replace' (удалить всё + создать).
        dry_run: True — только валидация.

    Returns:
        {created, skipped, errors, deleted, dry_run, mode, will_delete?}
    """
    if mode not in ('append', 'replace'):
        raise ValueError(f'mode must be "append" or "replace", got {mode!r}')
    if not isinstance(rows, list):
        raise ValueError('rows must be a list')

    # 1. Сначала валидируем ВСЕ строки (без записи в БД)
    errors = []
    valid_rows = []
    for idx, row in enumerate(rows, start=1):
        try:
            valid_rows.append(_normalize_scan_row(row))
        except RowError as e:
            errors.append({'row': idx, 'message': str(e)})
        except Exception as e:
            logger.error(f'Import row {idx} failed: {e}', exc_info=True)
            errors.append({'row': idx, 'message': _('Внутренняя ошибка: %(error)s') % {'error': e}})

    created = 0
    deleted_count = 0

    # 2. Запись: удаление + вставка в одной транзакции.
    #    Если валидных строк нет — НЕ трогаем старые данные.
    if not dry_run and valid_rows:
        with transaction.atomic():
            if mode == 'replace':
                qs = Scan.objects.filter(user=user)
                deleted_count = qs.count()
                # _raw_delete: без post_delete, номера назначаем сами.
                qs._raw_delete(qs.db)
                logger.info(
                    f"Replace mode: deleted {deleted_count} scans for {user.username}"
                )
                # Каталог пуст: сразу назначаем номера 1..n по хронологии.
                ordered = sorted(valid_rows, key=lambda r: r['scan_date'])
                scans = [
                    Scan(user=user, catalog_number=idx, **r)
                    for idx, r in enumerate(ordered, start=1)
                ]
                Scan.objects.bulk_create(scans)
            else:
                scans = [
                    Scan(user=user, catalog_number=None, **r)
                    for r in valid_rows
                ]
                Scan.objects.bulk_create(scans)
                renumber_all(user.id)
            created = len(scans)
    elif dry_run:
        created = len(valid_rows)

    result = {
        'created': created,
        'skipped': 0,
        'errors': errors,
        'deleted': deleted_count,
        'dry_run': dry_run,
        'mode': mode,
    }
    if mode == 'replace' and dry_run:
        result['will_delete'] = Scan.objects.filter(user=user).count()
    return result