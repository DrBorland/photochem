# backend/knowledge/rename_service.py
"""Массовая замена названия в связанных данных пользователя.

Поддерживаются камеры, объективы, проявители, плёнки и лаборатории. Ссылки
на карточки хранятся текстом, поэтому переименование карточки — отдельное
явное действие.
"""
from django.db import transaction

from photochem_backend.core.logger import get_logger

from .models import normalize_knowledge_name

logger = get_logger(__name__)

SUPPORTED_FIELDS = ('camera', 'lenses', 'developer', 'film', 'lab')


def _split_lenses(value):
    return [token.strip() for token in (value or '').split(',') if token.strip()]


def _replaced_lenses(raw, old_key, new_name):
    tokens = _split_lenses(raw)
    replaced = [
        new_name if normalize_knowledge_name(token) == old_key else token
        for token in tokens
    ]
    if replaced == tokens:
        return None
    return ', '.join(replaced)


def _exact_matches(queryset, attr, old_key):
    return [
        obj
        for obj in queryset.only('id', attr)
        if normalize_knowledge_name(getattr(obj, attr, '')) == old_key
    ]


def build_rename_plan(user, field, old_name, new_name):
    if field not in SUPPORTED_FIELDS:
        raise ValueError(f'Unsupported field: {field!r}')

    old_key = normalize_knowledge_name(old_name)
    if not old_key:
        raise ValueError('from must not be empty')
    new_name = (new_name or '').strip()
    if not new_name:
        raise ValueError('to must not be empty')

    from devchart.models import UserRecipe
    from materials.models import ChemicalProduct, FilmStock
    from scans.models import Scan, ScanDraft

    operations = []

    def add_simple(model, queryset, attr, source):
        for obj in _exact_matches(queryset, attr, old_key):
            operations.append(
                {
                    'source': source,
                    'model': model,
                    'obj': obj,
                    'set': {attr: new_name},
                    'update_fields': [attr, 'updated_at'],
                }
            )

    if field == 'camera':
        for scan in Scan.objects.filter(user=user).exclude(camera=''):
            if normalize_knowledge_name(scan.camera) == old_key:
                operations.append(
                    {
                        'source': 'scans',
                        'model': Scan,
                        'obj': scan,
                        'set': {'camera': new_name},
                        'update_fields': ['camera', 'updated_at'],
                    }
                )
    elif field == 'lenses':
        for scan in Scan.objects.filter(user=user).exclude(lenses=''):
            value = _replaced_lenses(scan.lenses, old_key, new_name)
            if value is not None:
                operations.append(
                    {
                        'source': 'scans',
                        'model': Scan,
                        'obj': scan,
                        'set': {'lenses': value},
                        'update_fields': ['lenses', 'updated_at'],
                    }
                )
    elif field == 'developer':
        for model, queryset, attr, source in (
            (Scan, Scan.objects.filter(user=user), 'developer', 'scans'),
            (ScanDraft, ScanDraft.objects.filter(user=user), 'developer', 'drafts'),
            (
                UserRecipe,
                UserRecipe.objects.filter(user=user),
                'developer_name',
                'recipes',
            ),
            (
                ChemicalProduct,
                ChemicalProduct.objects.filter(user=user),
                'name',
                'products',
            ),
        ):
            add_simple(model, queryset, attr, source)
    elif field == 'film':
        for model, queryset, attr, source in (
            (Scan, Scan.objects.filter(user=user), 'film', 'scans'),
            (ScanDraft, ScanDraft.objects.filter(user=user), 'film', 'drafts'),
            (UserRecipe, UserRecipe.objects.filter(user=user), 'film_name', 'recipes'),
            (FilmStock, FilmStock.objects.filter(user=user), 'name', 'stocks'),
        ):
            add_simple(model, queryset, attr, source)
    else:  # lab
        for model, queryset, attr, source in (
            (Scan, Scan.objects.filter(user=user), 'lab_name', 'scans'),
            (ScanDraft, ScanDraft.objects.filter(user=user), 'lab_name', 'drafts'),
        ):
            add_simple(model, queryset, attr, source)

    return operations


def rename_knowledge_value(user, field, old_name, new_name, dry_run=False):
    plan = build_rename_plan(user, field, old_name, new_name)
    counts = {}
    for op in plan:
        counts[op['source']] = counts.get(op['source'], 0) + 1

    if dry_run or not plan:
        return {
            'field': field,
            'matched': len(plan),
            'updated': 0 if dry_run else len(plan),
            'details': counts,
            'dry_run': dry_run,
        }

    with transaction.atomic():
        for op in plan:
            obj = op['obj']
            for attr, value in op['set'].items():
                setattr(obj, attr, value)
            obj.save(update_fields=op['update_fields'])

    logger.info(
        f"Knowledge values renamed | user={user.username}, field={field}, "
        f"rows={len(plan)}, details={counts}"
    )
    return {
        'field': field,
        'matched': len(plan),
        'updated': len(plan),
        'details': counts,
        'dry_run': False,
    }
