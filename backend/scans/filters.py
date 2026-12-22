# backend/scans/filters.py
"""Общие фильтры каталога сканов.

Один и тот же набор параметров применяется к сканам и черновикам (после
миграции у них совпадают имена полей), а также к печати этикеток.

Мультивыбор передаётся повторяющимися параметрами
(``?film=HP5&film=Tri-X``) или через запятую (``?film=HP5,Tri-X``).
Внутри одного фильтра значения объединяются по OR, между фильтрами — по AND.
"""
import re

from django.db.models import Q

# Поля, по которым идёт обычный поиск (есть и у Scan, и у ScanDraft).
SEARCH_FIELDS = (
    'location',
    'camera',
    'lenses',
    'film',
    'developer',
    'lab_name',
    'comments',
)

MULTI_PARAMS = ('film', 'film_format', 'ei', 'camera', 'lenses')


def multi_param(query_params, name):
    """Все значения параметра: повторяющиеся и/или через запятую."""
    values = []
    for raw in query_params.getlist(name):
        values.extend(part.strip() for part in str(raw).split(',') if part.strip())
    return values


def _or_iexact(field, values):
    query = Q()
    for value in values:
        query |= Q(**{f'{field}__iexact': value})
    return query


def _or_lens_regex(values):
    query = Q()
    for value in values:
        # Значение приходит из данных пользователя: экранируем, иначе названия
        # вроде «Nikkor 35-70 mm (MKII)» или «f/1.8» ломают шаблон.
        pattern = r'(?i)(^|,)\s*{}\s*(,|$)'.format(re.escape(value))
        query |= Q(lenses__regex=pattern)
    return query


def apply_scan_filters(queryset, query_params):
    """Применить фильтры каталога к выборке Scan или ScanDraft."""
    search_term = (query_params.get('search') or '').strip()
    if search_term:
        search_query = Q()
        for field in SEARCH_FIELDS:
            search_query |= Q(**{f'{field}__icontains': search_term})
        queryset = queryset.filter(search_query)

    films = multi_param(query_params, 'film')
    if films:
        queryset = queryset.filter(_or_iexact('film', films))

    formats = multi_param(query_params, 'film_format')
    if formats:
        clauses = Q()
        real = [value for value in formats if value != 'none']
        if real:
            clauses |= Q(film_format__in=real)
        if 'none' in formats:
            clauses |= Q(film_format='') | Q(film_format__isnull=True)
        queryset = queryset.filter(clauses)

    ei_values = multi_param(query_params, 'ei')
    if ei_values:
        numbers = [int(value) for value in ei_values if value.isdigit()]
        clauses = Q()
        if numbers:
            clauses |= Q(ei__in=numbers)
        if 'none' in ei_values:
            clauses |= Q(ei__isnull=True)
        if numbers or 'none' in ei_values:
            queryset = queryset.filter(clauses)

    development_type = (query_params.get('development_type') or '').strip()
    if development_type:
        queryset = queryset.filter(development_type=development_type)

    cameras = multi_param(query_params, 'camera')
    if cameras:
        queryset = queryset.filter(_or_iexact('camera', cameras))

    lenses = multi_param(query_params, 'lenses')
    if lenses:
        queryset = queryset.filter(_or_lens_regex(lenses))

    from_date = (query_params.get('from_date') or '').strip()
    if from_date:
        queryset = queryset.filter(scan_date__gte=from_date)

    to_date = (query_params.get('to_date') or '').strip()
    if to_date:
        queryset = queryset.filter(scan_date__lte=to_date)

    return queryset


def describe_filters(query_params):
    """Короткое описание применённых фильтров для логов."""
    parts = []
    search = (query_params.get('search') or '').strip()
    if search:
        parts.append(f'search={search}')
    for name in MULTI_PARAMS:
        values = multi_param(query_params, name)
        if values:
            parts.append(f"{name}={'|'.join(values)}")
    for name in ('development_type', 'from_date', 'to_date'):
        value = (query_params.get(name) or '').strip()
        if value:
            parts.append(f'{name}={value}')
    return ', '.join(parts) or 'none'
