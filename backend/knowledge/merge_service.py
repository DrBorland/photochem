# backend/knowledge/merge_service.py
"""Ручное слияние двух строк базы знаний.

Автоматическая подсказка ловит только вложенные названия («Nikkor 28-105» ⊂
«Nikkor 28-105 mm …»). Два произвольных написания одного и того же
(«Nikkor 85 1.8» и «Nikon 85/1.8») сливаются вручную: пользователь выбирает
исходную строку и строку-цель, а сервер в одной транзакции переносит все
связанные записи (сканы, черновики, рецепты, запасы/химию — зависит от
раздела) и объединяет карточки, если они есть у обеих строк.
"""
from django.db import transaction

from photochem_backend.core.logger import get_logger

from .models import (
    Camera,
    DeveloperCard,
    FilmCard,
    LabCard,
    Lens,
    normalize_knowledge_name,
)
from .reference_service import build_reference_overview
from .rename_service import rename_knowledge_value
from .service import build_overview

logger = get_logger(__name__)

# kind -> (модель карточки, поле, в котором название хранится в истории)
MODELS = {
    'camera': (Camera, 'camera'),
    'lens': (Lens, 'lenses'),
    'developer': (DeveloperCard, 'developer'),
    'film': (FilmCard, 'film'),
    'lab': (LabCard, 'lab'),
}

# Поля, которые не переносятся «пустое → взять из исходной»: у заметок,
# тегов и рейтинга свои правила, а status — осознанный выбор пользователя
# (и у него есть значение по умолчанию, поэтому «пустым» он не бывает).
SPECIAL_FIELDS = {
    'id', 'user', 'name', 'name_key',
    'notes', 'rating', 'tags',
    'created_at', 'updated_at', 'status',
}


def _is_empty(value):
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, (list, dict)):
        return not value
    return False


def _merged_notes(target_notes, source_notes):
    target_notes = (target_notes or '').strip()
    source_notes = (source_notes or '').strip()
    if not source_notes:
        return target_notes
    if not target_notes:
        return source_notes
    if target_notes == source_notes:
        return target_notes
    return f'{target_notes}\n\n{source_notes}'


def _merged_tags(target_tags, source_tags):
    merged = []
    seen = set()
    for tag in list(target_tags or []) + list(source_tags or []):
        text = str(tag).strip()
        if not text:
            continue
        key = text.casefold()
        if key in seen:
            continue
        seen.add(key)
        merged.append(text)
    return merged


def merge_cards(target, source):
    """Переносит данные исходной карточки в целевую и удаляет исходную.

    Целевая карточка главнее: её непустые поля не трогаем, пустые заполняем
    из исходной. Заметки дописываются через пустую строку, теги складываются
    без дублей, рейтинг берётся у цели, если он был.
    """
    for field in target._meta.concrete_fields:
        name = field.name
        if name in SPECIAL_FIELDS:
            continue
        if _is_empty(getattr(target, name)) and not _is_empty(
            getattr(source, name)
        ):
            setattr(target, name, getattr(source, name))
    target.notes = _merged_notes(target.notes, source.notes)
    target.tags = _merged_tags(target.tags, source.tags)
    if target.rating is None and source.rating is not None:
        target.rating = source.rating
    target.save()
    source.delete()


def _rows_by_key(user, kind):
    if kind in ('camera', 'lens'):
        rows = build_overview(user, kind)
    else:
        rows = build_reference_overview(user, kind)
    return {row['name_key']: row for row in rows}


def merge_knowledge_names(user, kind, source_name, target_name):
    """Слить строку ``source_name`` в строку ``target_name``.

    ``ValueError`` — некорректные аргументы (одинаковые имена, пустое имя);
    ``LookupError`` — исходной или целевой строки нет в списке.
    """
    if kind not in MODELS:
        raise ValueError(f'Unsupported kind: {kind!r}')
    model, rename_field = MODELS[kind]

    source_name = (source_name or '').strip()
    target_name = (target_name or '').strip()
    source_key = normalize_knowledge_name(source_name)
    target_key = normalize_knowledge_name(target_name)
    if not source_key:
        raise ValueError('from must not be empty')
    if not target_key:
        raise ValueError('to must not be empty')
    if source_key == target_key:
        raise ValueError('from and to must differ')

    rows = _rows_by_key(user, kind)
    if source_key not in rows:
        raise LookupError('Source row not found')
    if target_key not in rows:
        raise LookupError('Target row not found')

    source_card = rows[source_key]['card']
    target_card = rows[target_key]['card']
    # Написание цели фиксируем по карточке, если она есть: карточка —
    # источник истины для названия, строка истории может быть опечаткой.
    final_name = target_card.name if target_card else rows[target_key]['name']
    old_name = source_card.name if source_card else rows[source_key]['name']

    with transaction.atomic():
        rename_result = rename_knowledge_value(
            user, rename_field, old_name, final_name
        )
        if source_card is not None and target_card is not None:
            merge_cards(target_card, source_card)
        elif source_card is not None:
            source_card.name = final_name
            source_card.save()
        # Исходной карточки нет — переносить нечего: история уже
        # переименована, а цель остаётся как была (карточкой или строкой).

    logger.info(
        f"Knowledge rows merged | user={user.username}, kind={kind}, "
        f"source={old_name!r}, target={final_name!r}, "
        f"rows={rename_result['updated']}, details={rename_result['details']}"
    )
    return {
        'merged': True,
        'name': final_name,
        'renamed': rename_result['updated'],
        'details': rename_result['details'],
    }
