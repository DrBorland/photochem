# backend\materials\dashboard_service.py
"""Агрегаты для дашбордов films/chemicals.

Дашборд считается по queryset, полученному из ViewSet.get_queryset(),
то есть с учётом фильтров, но без page/per_page.
"""
from collections import defaultdict
from decimal import Decimal

from django.utils import timezone
from django.utils.translation import get_language, gettext as _

from .models import ChemicalProduct, FilmStock


def _get_language():
    return get_language() or 'ru'


def has_active_filters(request):
    return any(
        str(value).strip()
        for key, value in request.query_params.items()
        if key not in ('page', 'per_page')
    )


def _film_format_label(value):
    return _(dict(FilmStock.FORMAT_CHOICES).get(value, value))


def _chemical_alert_item(chemical, remaining=None):
    parts = []
    if chemical.brand:
        parts.append(chemical.brand)
    if chemical.chemical_type_id:
        parts.append(chemical.chemical_type.display_name(_get_language()))
    parts.append(_(chemical.get_state_display_short()))
    if chemical.is_working_solution:
        parts.append(_('рабочий раствор'))
    if chemical.dilution_ratio:
        parts.append(_('разведение %(ratio)s') % {'ratio': chemical.dilution_ratio})
    if chemical.accounting_type == 'resource':
        parts.append(_('%(current)s/%(max)s использований') % {
            'current': chemical.current_uses,
            'max': chemical.max_uses,
        })
    else:
        unit = _(chemical.get_unit_display_short())
        parts.append(f'{float(chemical.quantity or 0):g} {unit}')
    if remaining is not None:
        parts.append(_('остаток %(percent)s%%') % {'percent': f'{remaining:.1f}'})
    if chemical.storage_location:
        parts.append(chemical.storage_location)
    if chemical.expiry_date:
        parts.append(_('до %(date)s') % {'date': f'{chemical.expiry_date:%d.%m.%Y}'})
    return {
        'id': chemical.pk,
        'label': chemical.name,
        'meta': ' · '.join(parts),
        'count': 1,
    }


def _film_alert_item(film):
    parts = [
        _film_format_label(film.format),
        f'ISO {film.iso}',
        _('Цветная') if film.color_type == 'color' else _('Ч/Б'),
        _('%(quantity)s шт.') % {'quantity': film.quantity},
    ]
    if film.expiry_date:
        # Срок годности плёнки — месяц и год, как на коробке.
        parts.append(_('до %(date)s') % {'date': f'{film.expiry_date:%m/%Y}'})
    return {
        'id': film.pk,
        'label': film.name,
        'meta': ' · '.join(parts),
        'count': 1,
    }


def _append_alert(items, index, item):
    """Схлопывает полностью одинаковые позиции в одну запись."""
    key = (item['label'], item['meta'])
    existing = index.get(key)
    if existing:
        existing['count'] += 1
        return
    index[key] = item
    items.append(item)


def build_films_dashboard(user, queryset, is_filtered=False):
    films = list(queryset.order_by('format', 'name', 'iso'))
    total_count = FilmStock.objects.filter(user=user).count()
    today = timezone.localdate()
    soon = today + timezone.timedelta(days=30)

    groups = defaultdict(lambda: {
        'count': 0,
        'units': 0,
        'color_units': 0,
        'bw_units': 0,
        'value': Decimal('0'),
    })
    total_units = 0
    total_value = Decimal('0')
    low_stock = []
    expired = []
    expiring_soon = []
    low_stock_index = {}
    expired_index = {}
    expiring_soon_index = {}

    for film in films:
        group = groups[film.format]
        group['count'] += 1
        group['units'] += film.quantity
        total_units += film.quantity

        if film.color_type == 'color':
            group['color_units'] += film.quantity
        else:
            group['bw_units'] += film.quantity

        if film.price_per_roll:
            value = film.price_per_roll * film.quantity
            group['value'] += value
            total_value += value

        alert_item = _film_alert_item(film)
        if film.quantity <= 2:
            _append_alert(low_stock, low_stock_index, dict(alert_item))
        if film.expiry_date:
            if film.expiry_date < today:
                _append_alert(expired, expired_index, dict(alert_item))
            elif film.expiry_date <= soon:
                _append_alert(expiring_soon, expiring_soon_index, dict(alert_item))

    group_order = [key for key, _ in FilmStock.FORMAT_CHOICES]
    group_items = []
    for key in group_order:
        data = groups.get(key)
        if not data:
            continue
        group_items.append({
            'key': key,
            'title': _film_format_label(key),
            **data,
            'value': float(data['value']),
        })
    for key, data in groups.items():
        if key not in group_order:
            group_items.append({
                'key': key,
                'title': _film_format_label(key),
                **data,
                'value': float(data['value']),
            })

    return {
        'scope': 'filtered' if is_filtered else 'all',
        'total_count': total_count,
        'filtered_count': len(films),
        'total_units': total_units,
        'total_value': float(total_value),
        'groups': group_items,
        'alerts': [
            {
                'key': 'low_stock',
                'title': _('Заканчиваются'),
                'tone': 'warning',
                'items': low_stock,
            },
            {
                'key': 'expired',
                'title': _('Просроченные'),
                'tone': 'danger',
                'items': expired,
            },
            {
                'key': 'expiring_soon',
                'title': _('Скоро истекают'),
                'tone': 'danger',
                'items': expiring_soon,
            },
        ],
    }


def build_chemicals_dashboard(user, queryset, is_filtered=False):
    chemicals = list(queryset.select_related('chemical_type'))
    total_count = ChemicalProduct.objects.filter(user=user).count()
    today = timezone.localdate()
    soon = today + timezone.timedelta(days=30)

    groups = defaultdict(lambda: {
        'title': _('Без типа'),
        'count': 0,
        'volume': 0,
        'resource': 0,
        'working': 0,
        'concentrate': 0,
        'quantity': Decimal('0'),
        'initial_quantity': Decimal('0'),
        'value': Decimal('0'),
        'remaining_total': Decimal('0'),
    })
    total_value = Decimal('0')
    remaining_values = []
    low_stock = []
    expired = []
    expiring_soon = []
    exhausted = []
    low_stock_index = {}
    expired_index = {}
    expiring_soon_index = {}
    exhausted_index = {}

    for chemical in chemicals:
        key = chemical.chemical_type_id or 'none'
        group = groups[key]
        group['title'] = (
            chemical.chemical_type.display_name(_get_language())
            if chemical.chemical_type_id else _('Без типа')
        )
        group['count'] += 1
        group['quantity'] += chemical.quantity or Decimal('0')
        group['initial_quantity'] += chemical.initial_quantity or Decimal('0')
        if chemical.accounting_type == 'volume':
            group['volume'] += 1
        else:
            group['resource'] += 1
        if chemical.is_working_solution:
            group['working'] += 1
        else:
            group['concentrate'] += 1
        if chemical.price:
            group['value'] += chemical.price
            total_value += chemical.price

        remaining = Decimal(str(chemical.remaining_percentage))
        group['remaining_total'] += remaining
        remaining_values.append(remaining)

        if chemical.is_expired:
            _append_alert(expired, expired_index, _chemical_alert_item(chemical))
        elif chemical.expiry_date and chemical.expiry_date <= soon:
            _append_alert(
                expiring_soon,
                expiring_soon_index,
                _chemical_alert_item(chemical),
            )

        if not chemical.can_be_used:
            _append_alert(exhausted, exhausted_index, _chemical_alert_item(chemical))
        elif remaining < 15:
            _append_alert(
                low_stock,
                low_stock_index,
                _chemical_alert_item(chemical, remaining=remaining),
            )

    group_items = []
    for key, data in groups.items():
        count = data['count'] or 1
        group_items.append({
            'key': str(key),
            'title': data['title'],
            'count': data['count'],
            'volume': data['volume'],
            'resource': data['resource'],
            'working': data['working'],
            'concentrate': data['concentrate'],
            'quantity': float(data['quantity']),
            'initial_quantity': float(data['initial_quantity']),
            'value': float(data['value']),
            'remaining_percentage': float(data['remaining_total'] / count),
        })
    group_items.sort(key=lambda item: item['title'].lower())

    avg_remaining = (
        float(sum(remaining_values) / len(remaining_values))
        if remaining_values else 0.0
    )

    return {
        'scope': 'filtered' if is_filtered else 'all',
        'total_count': total_count,
        'filtered_count': len(chemicals),
        'total_value': float(total_value),
        'average_remaining_percentage': avg_remaining,
        'groups': group_items,
        'alerts': [
            {
                'key': 'low_stock',
                'title': _('Заканчиваются'),
                'tone': 'warning',
                'items': low_stock,
            },
            {
                'key': 'expired',
                'title': _('Просроченные'),
                'tone': 'danger',
                'items': expired,
            },
            {
                'key': 'expiring_soon',
                'title': _('Скоро истекают'),
                'tone': 'danger',
                'items': expiring_soon,
            },
            {
                'key': 'exhausted',
                'title': _('Исчерпан ресурс'),
                'tone': 'dark',
                'items': exhausted,
            },
        ],
    }
