# backend/scans/rename_service.py
"""Массовая замена значения в каталоге сканов.

Нужна, когда пользователь переименовал карточку техники: ``Scan.camera`` и
``Scan.lenses`` хранят название текстом, поэтому «переименовать везде» —
отдельное явное действие, а не побочный эффект сохранения карточки.

Нумерация каталога не меняется: обновляются только ``camera`` / ``lenses``,
в ``update_fields`` нет ``scan_date`` — ``Scan.save()`` в этом случае не
пересчитывает номера (см. ``scans/models.py``).
"""
from django.db import transaction

from photochem_backend.core.logger import get_logger

logger = get_logger(__name__)

SUPPORTED_FIELDS = ('camera', 'lenses')


def normalize_value(value):
    """Ключ сравнения: регистр и лишние пробелы не важны."""
    return ' '.join((value or '').split()).casefold()


def _scan_model():
    from .models import Scan

    return Scan


def _split_lenses(value):
    return [token.strip() for token in (value or '').split(',') if token.strip()]


def _replaced_lenses(raw, old_key, new_name):
    """Новое значение ``lenses`` или ``None``, если объектив не найден."""
    tokens = _split_lenses(raw)
    replaced = [
        new_name if normalize_value(token) == old_key else token
        for token in tokens
    ]
    if replaced == tokens:
        return None
    return ', '.join(replaced)


def build_rename_plan(user, field, old_name, new_name):
    """Сканы, которые затронет замена: список ``(scan, new_value)``."""
    if field not in SUPPORTED_FIELDS:
        raise ValueError(f'Unsupported field: {field!r}')

    old_key = normalize_value(old_name)
    if not old_key:
        raise ValueError('from must not be empty')

    new_name = (new_name or '').strip()
    if not new_name:
        raise ValueError('to must not be empty')

    Scan = _scan_model()
    scans = (
        Scan.objects.filter(user=user)
        .exclude(**{f'{field}__isnull': True})
        .exclude(**{field: ''})
        .only('id', 'scan_date', field)
    )

    plan = []
    for scan in scans:
        if field == 'camera':
            if normalize_value(scan.camera) == old_key:
                plan.append((scan, new_name))
        else:
            value = _replaced_lenses(scan.lenses, old_key, new_name)
            if value is not None:
                plan.append((scan, value))

    return plan


def rename_scan_value(user, field, old_name, new_name, dry_run=False):
    """Заменяет значение во всех сканах пользователя.

    Возвращает ``{'field', 'matched', 'updated', 'dry_run'}``: ``matched`` —
    сколько записей подходит под старое название, ``updated`` — сколько
    реально изменено (0 при ``dry_run``).
    """
    plan = build_rename_plan(user, field, old_name, new_name)
    matched = len(plan)

    if dry_run or not plan:
        return {
            'field': field,
            'matched': matched,
            'updated': 0 if dry_run else matched,
            'dry_run': dry_run,
        }

    with transaction.atomic():
        for scan, value in plan:
            setattr(scan, field, value)
            scan.save(update_fields=[field, 'updated_at'])

    logger.info(
        f"Scan values renamed | user={user.username}, field={field}, "
        f"rows={matched}"
    )
    return {
        'field': field,
        'matched': matched,
        'updated': matched,
        'dry_run': False,
    }
