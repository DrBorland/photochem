# backend/knowledge/service.py
"""Агрегация справочника техники.

Карточки (``Camera`` / ``Lens``) хранят только то, что пользователь ввёл сам.
Всё остальное — «сколько кадров снято этой камерой, когда впервые и в
последний раз» — считается по истории сканов на чтение. Поэтому:

* новых записей при сохранении скана не создаётся;
* опечатка в скане не превращается в карточку, а исчезает вместе с
  исправленной записью;
* миграция-бэкфилл для существующих пользователей не нужна.
"""
from collections import Counter
from decimal import Decimal

from django.db.models import Count, Max, Min, Sum

from .models import Camera, Lens, normalize_knowledge_name


def _scan_model():
    """Ленивый импорт: ``scans`` не должен зависеть от ``gear``."""
    from scans.models import Scan

    return Scan


def _camera_tokens(raw):
    value = (raw or '').strip()
    return [value] if value else []


def _lens_tokens(raw):
    return [token.strip() for token in (raw or '').split(',') if token.strip()]


def _canonical_name(variants):
    """Самое частое написание; при равенстве — более длинное (информативнее)."""
    ordered = sorted(
        variants.items(),
        key=lambda item: (-item[1], -len(item[0]), item[0].casefold()),
    )
    return ordered[0][0]


MIN_SIMILAR_LENGTH = 6


def _find_similar_name(card_key, usage):
    """Похожее название из истории для карточки без записей.

    Срабатывает, когда одно название целиком входит в другое: «Nikon Nikkor
    28-105 mm» ↔ «Nikkor 28-105 mm». Так ловятся карточки, переименованные
    до появления массовой замены, и не предлагается склеить разные объективы
    («Nikkor 50 mm» ↔ «Nikkor 85 mm» — ни одно не входит в другое).
    """
    candidates = []
    for key, entry in usage.items():
        if key == card_key:
            continue
        shorter, longer = (
            (card_key, key) if len(card_key) <= len(key) else (key, card_key)
        )
        if len(shorter) < MIN_SIMILAR_LENGTH or shorter not in longer:
            continue
        candidates.append((len(shorter), key, entry))

    if not candidates:
        return None

    _, _, best = max(candidates, key=lambda item: (item[0], item[1]))
    return {'name': best['name'], 'count': best['count']}


def _collect_usage(user, field, extract):
    """Использование техники по истории сканов.

    Возвращает ``{name_key: {name, count, first_use, last_use}}``.
    Внутри одного скана одинаковые значения считаются один раз, чтобы
    счётчик не раздувался на «Nikkor 50, Nikkor 50».
    """
    Scan = _scan_model()
    rows = Scan.objects.filter(user=user).values_list('scan_date', field)

    usage = {}
    for scan_date, raw in rows:
        seen = set()
        for token in extract(raw):
            key = normalize_knowledge_name(token)
            if not key or key in seen:
                continue
            seen.add(key)

            entry = usage.setdefault(
                key,
                {
                    'variants': Counter(),
                    'count': 0,
                    'first_use': None,
                    'last_use': None,
                },
            )
            entry['variants'][token] += 1
            entry['count'] += 1
            if scan_date is not None:
                if entry['first_use'] is None or scan_date < entry['first_use']:
                    entry['first_use'] = scan_date
                if entry['last_use'] is None or scan_date > entry['last_use']:
                    entry['last_use'] = scan_date

    for entry in usage.values():
        entry['name'] = _canonical_name(entry.pop('variants'))
    return usage


KINDS = {
    'camera': {'model': Camera, 'field': 'camera', 'extract': _camera_tokens},
    'lens': {'model': Lens, 'field': 'lenses', 'extract': _lens_tokens},
}


def normalize_kind(kind):
    """Неизвестный/отсутствующий ``kind`` — камеры."""
    return kind if kind in KINDS else 'camera'


def build_overview(user, kind):
    """Строки страницы «Техника»: история + сохранённые карточки.

    ``card`` — объект модели или ``None`` (строка есть только в истории).
    """
    config = KINDS[normalize_kind(kind)]
    model = config['model']

    usage = _collect_usage(user, config['field'], config['extract'])
    cards = {item.name_key: item for item in model.objects.filter(user=user)}

    rows = []
    for key in set(usage) | set(cards):
        entry = usage.get(key)
        card = cards.get(key)
        rows.append(
            {
                'name_key': key,
                'name': card.name if card else entry['name'],
                'count': entry['count'] if entry else 0,
                'first_use': entry['first_use'] if entry else None,
                'last_use': entry['last_use'] if entry else None,
                'card': card,
                # Похожее название из истории для карточки: подсказываем в
                # том числе и карточкам с записями — при объединении связанные
                # записи переименуются вместе с ней.
                'suggested': (
                    _find_similar_name(key, usage)
                    if card is not None
                    else None
                ),
            }
        )

    rows.sort(key=lambda row: row['name'].casefold())
    return rows


def build_summary(user, kind):
    """Сводка по сохранённым карточкам (производные строки не считаем)."""
    model = KINDS[normalize_kind(kind)]['model']
    queryset = model.objects.filter(user=user)

    by_status = {
        status: count
        for status, count in queryset.values('status').annotate(
            count=Count('id')
        ).values_list('status', 'count')
    }
    # «Потрачено» — деньги, которые реально ушли: проданная техника их вернула,
    # хотелка ещё не куплена, а взятая на тест у знакомых не покупалась вовсе.
    spent = queryset.exclude(
        status__in=['sold', 'wishlist', 'borrowed']
    ).aggregate(total=Sum('purchase_price'))['total']

    return {
        'total': queryset.count(),
        'in_use': by_status.get('in_use', 0),
        'borrowed': by_status.get('borrowed', 0),
        'wishlist': by_status.get('wishlist', 0),
        'sold': by_status.get('sold', 0),
        'broken': by_status.get('broken', 0),
        'spent': str(spent if spent is not None else Decimal('0')),
    }
