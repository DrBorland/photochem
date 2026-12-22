# backend/knowledge/reference_service.py
"""Сводные списки проявителей и плёнок: история + личные карточки."""
from collections import defaultdict

from .models import DeveloperCard, FilmCard, LabCard, normalize_knowledge_name
from .service import _canonical_name, _find_similar_name


def _collect_from_queries(queries):
    """Собирает использования из пар (queryset, extract).

    Возвращает ``{name_key: {name, count, first_use, last_use, counts}}``.
    """
    usage = {}
    for queryset, extract, source in queries:
        for row in queryset:
            values = extract(row)
            seen = set()
            for token, when in values:
                if hasattr(when, 'date'):
                    when = when.date()
                key = normalize_knowledge_name(token)
                if not key or key in seen:
                    continue
                seen.add(key)
                entry = usage.setdefault(
                    key,
                    {
                        'variants': defaultdict(int),
                        'count': 0,
                        'first_use': None,
                        'last_use': None,
                        'counts': defaultdict(int),
                    },
                )
                entry['variants'][token] += 1
                entry['count'] += 1
                entry['counts'][source] += 1
                if when is not None:
                    if entry['first_use'] is None or when < entry['first_use']:
                        entry['first_use'] = when
                    if entry['last_use'] is None or when > entry['last_use']:
                        entry['last_use'] = when
    for entry in usage.values():
        entry['name'] = _canonical_name(entry.pop('variants'))
        entry['counts'] = dict(entry['counts'])
    return usage


def _single_extract(field_name, fallback_date=None):
    def extract(obj):
        value = getattr(obj, field_name, '') or ''
        value = value.strip()
        when = getattr(obj, fallback_date, None) if fallback_date else None
        return [(value, when)] if value else []
    return extract


def _stock_summary(user):
    from django.utils import timezone

    from materials.models import FilmStock

    today = timezone.localdate()
    summary = {}
    for stock in FilmStock.objects.filter(user=user):
        key = normalize_knowledge_name(stock.name)
        item = summary.setdefault(
            key,
            {
                'rolls': 0,
                'items': 0,
                'formats': set(),
                'by_format': {},
                'iso': None,
                'color_type': '',
                'film_type': '',
                'low': False,
                'expired': False,
            },
        )
        rolls = stock.quantity or 0
        item['rolls'] += rolls
        item['items'] += 1
        fmt = stock.format or ''
        if fmt:
            item['formats'].add(fmt)
        format_entry = item['by_format'].setdefault(
            fmt, {'rolls': 0, 'low': False, 'expired': False}
        )
        format_entry['rolls'] += rolls
        row_low = stock.quantity is not None and stock.quantity <= 1
        row_expired = bool(stock.expiry_date and stock.expiry_date < today)
        if row_low:
            item['low'] = True
            format_entry['low'] = True
        if row_expired:
            item['expired'] = True
            format_entry['expired'] = True
        if stock.iso and item['iso'] is None:
            item['iso'] = stock.iso
        if stock.color_type and not item['color_type']:
            item['color_type'] = stock.color_type
        if stock.film_type and not item['film_type']:
            item['film_type'] = stock.film_type
    return summary


def _collect_usage(user, kind):
    from devchart.models import UserRecipe
    from scans.models import Scan, ScanDraft

    if kind == 'developer':
        queries = [
            (
                Scan.objects.filter(user=user).only('id', 'developer', 'scan_date'),
                _single_extract('developer', 'scan_date'),
                'scans',
            ),
            (
                ScanDraft.objects.filter(user=user).only(
                    'id', 'developer', 'created_at'
                ),
                _single_extract('developer', 'created_at'),
                'drafts',
            ),
            (
                UserRecipe.objects.filter(user=user).only(
                    'id', 'developer_name', 'created_at'
                ),
                _single_extract('developer_name', 'created_at'),
                'recipes',
            ),
        ]
    elif kind == 'film':
        queries = [
            (
                Scan.objects.filter(user=user).only('id', 'film', 'scan_date'),
                _single_extract('film', 'scan_date'),
                'scans',
            ),
            (
                ScanDraft.objects.filter(user=user).only('id', 'film', 'created_at'),
                _single_extract('film', 'created_at'),
                'drafts',
            ),
            (
                UserRecipe.objects.filter(user=user).only(
                    'id', 'film_name', 'created_at'
                ),
                _single_extract('film_name', 'created_at'),
                'recipes',
            ),
        ]
    else:  # lab
        queries = [
            (
                Scan.objects.filter(user=user)
                .exclude(lab_name__isnull=True)
                .exclude(lab_name='')
                .only('id', 'lab_name', 'scan_date'),
                _single_extract('lab_name', 'scan_date'),
                'scans',
            ),
            (
                ScanDraft.objects.filter(user=user)
                .exclude(lab_name__isnull=True)
                .exclude(lab_name='')
                .only('id', 'lab_name', 'created_at'),
                _single_extract('lab_name', 'created_at'),
                'drafts',
            ),
        ]
    return _collect_from_queries(queries)


def build_reference_overview(user, kind):
    models = {
        'developer': DeveloperCard,
        'film': FilmCard,
        'lab': LabCard,
    }
    if kind not in models:
        raise ValueError(f'Unsupported reference kind: {kind!r}')

    model = models[kind]
    usage = _collect_usage(user, kind)
    cards = {item.name_key: item for item in model.objects.filter(user=user)}
    stock = _stock_summary(user) if kind == 'film' else {}

    rows = []
    for key in set(usage) | set(cards):
        entry = usage.get(key)
        card = cards.get(key)
        row = {
            'name_key': key,
            'name': card.name if card else entry['name'],
            'count': entry['count'] if entry else 0,
            'counts': entry['counts'] if entry else {},
            'first_use': entry['first_use'] if entry else None,
            'last_use': entry['last_use'] if entry else None,
            'card': card,
            'suggested': (
                _find_similar_name(key, usage)
                if card is not None
                else None
            ),
        }
        if kind == 'film':
            stock_info = stock.get(key)
            row['stock'] = (
                {
                    'rolls': stock_info['rolls'],
                    'items': stock_info['items'],
                    'formats': sorted(stock_info['formats']),
                    'by_format': [
                        {
                            'format': fmt,
                            'rolls': data['rolls'],
                            'low': data['low'],
                            'expired': data['expired'],
                        }
                        for fmt, data in sorted(stock_info['by_format'].items())
                    ],
                    'iso': stock_info['iso'],
                    'color_type': stock_info['color_type'],
                    'film_type': stock_info['film_type'],
                    'low': stock_info['low'],
                    'expired': stock_info['expired'],
                }
                if stock_info
                else None
            )
        rows.append(row)

    rows.sort(key=lambda item: item['name'].casefold())
    return rows


def build_reference_summary(user, kind):
    models = {
        'developer': DeveloperCard,
        'film': FilmCard,
        'lab': LabCard,
    }
    model = models.get(kind, DeveloperCard)
    queryset = model.objects.filter(user=user)
    return {
        'total': queryset.count(),
        'rated': queryset.exclude(rating__isnull=True).count(),
        'with_notes': queryset.exclude(notes='').count(),
    }
