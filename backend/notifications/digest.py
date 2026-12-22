# backend\notifications\digest.py
"""Сбор данных для общего inventory-дайджеста."""
from zoneinfo import ZoneInfo

from django.conf import settings
from django.utils import timezone
from django.utils.translation import get_language, gettext as _, ngettext

from materials.dashboard_service import (
    build_chemicals_dashboard,
    build_films_dashboard,
)
from materials.models import ChemicalProduct, FilmStock
from photochem_backend.core.currencies import currency_symbol


def _user_tz(profile):
    tz_name = getattr(profile, 'timezone', '') or settings.TIME_ZONE
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return ZoneInfo(settings.TIME_ZONE)


def _money(value):
    return f'{float(value or 0):,.2f}'.replace(',', ' ')


def _date(value):
    return value.strftime('%d.%m.%Y') if value else '—'


def _film_rows(films, today):
    return [
        {
            'id': film.pk,
            'name': film.name,
            'format': _(film.get_format_display_short()),
            'type': _(film.get_film_type_display_short()),
            'color': _('Цветная') if film.color_type == 'color' else _('Ч/Б'),
            'iso': film.iso,
            'quantity': film.quantity,
            'expiry': _date(film.expiry_date),
            'expired': bool(film.expiry_date and film.expiry_date < today),
        }
        for film in films
    ]


def _film_groups(films, today):
    """Группирует плёнки по формату: 135 / 120 / sheet и т.д.

    Внутри группы сохраняется исходный порядок (срок годности, название,
    ISO). Форматы идут в порядке `FilmStock.FORMAT_CHOICES`, незнакомые —
    в конце. Пустые группы пропускаются.
    """
    by_format = {}
    for film in films:
        by_format.setdefault(film.format, []).append(film)

    format_labels = dict(FilmStock.FORMAT_CHOICES)
    order = [key for key, _ in FilmStock.FORMAT_CHOICES]
    order += [key for key in by_format if key not in order]

    groups = []
    for key in order:
        items = by_format.get(key)
        if not items:
            continue
        groups.append({
            'key': key,
            'title': _(format_labels.get(key, key)),
            'positions': len(items),
            'units': sum(film.quantity for film in items),
            'rows': _film_rows(items, today),
        })
    return groups


def _chemical_rows(chemicals):
    rows = []
    for chemical in chemicals:
        if chemical.accounting_type == 'resource':
            quantity = _('%(current)s/%(max)s использований') % {
                'current': chemical.current_uses,
                'max': chemical.max_uses,
            }
        else:
            quantity = f'{float(chemical.quantity or 0):g} {_(chemical.get_unit_display_short())}'
        rows.append({
            'id': chemical.pk,
            'name': chemical.name,
            'brand': chemical.brand,
            'type': (
                chemical.chemical_type.display_name(get_language() or 'ru')
                if chemical.chemical_type_id else _('Без типа')
            ),
            'state': _(chemical.get_state_display_short()),
            'solution': _('рабочий раствор') if chemical.is_working_solution else _('концентрат'),
            'quantity': quantity,
            'remaining': f'{float(chemical.remaining_percentage):.1f}%',
            'expiry': _date(chemical.expiry_date),
            'expired': chemical.is_expired,
            'storage': chemical.storage_location,
        })
    return rows


def build_digest_context(user, profile, ns):
    """Контекст для HTML/text шаблонов дайджеста."""
    films_qs = (
        FilmStock.objects.filter(user=user)
        .order_by('format', 'expiry_date', 'name', 'iso')
    )
    chemicals_qs = (
        ChemicalProduct.objects.filter(user=user)
        .select_related('chemical_type')
        .order_by('name')
    )
    films = list(films_qs)
    chemicals = list(chemicals_qs)
    film_stats = build_films_dashboard(user, films_qs)
    chemical_stats = build_chemicals_dashboard(user, chemicals_qs)

    local_now = timezone.now().astimezone(_user_tz(profile))
    period_label = (
        _('Сводка за %(date)s') % {'date': f'{local_now:%d.%m.%Y}'}
        if ns.digest_frequency == 'daily'
        else _('Сводка за неделю · %(date)s') % {'date': f'{local_now:%d.%m.%Y}'}
    )

    film_summary = {
        'positions': len(films),
        'units': film_stats.get('total_units', 0),
        'value': _money(film_stats.get('total_value', 0)),
    }
    chemical_summary = {
        'positions': len(chemicals),
        'value': _money(chemical_stats.get('total_value', 0)),
    }
    total_value = _money(
        float(film_stats.get('total_value', 0) or 0)
        + float(chemical_stats.get('total_value', 0) or 0)
    )

    attention = []
    if ns.digest_include_attention:
        for alert in (film_stats.get('alerts') or []) + (chemical_stats.get('alerts') or []):
            if alert.get('items'):
                attention.append(alert)

    filtered_summary = '%s, %s' % (
        ngettext(
            '%(count)s позиция плёнки',
            '%(count)s позиций плёнок',
            film_summary['positions'],
        ) % {'count': film_summary['positions']},
        ngettext(
            '%(count)s позиция химии',
            '%(count)s позиций химии',
            chemical_summary['positions'],
        ) % {'count': chemical_summary['positions']},
    )

    return {
        'user': user,
        'profile': profile,
        'local_now': local_now,
        'period_label': period_label,
        'filtered_summary': filtered_summary,
        'films': _film_rows(films, local_now.date()),
        'film_groups': _film_groups(films, local_now.date()),
        'chemicals': _chemical_rows(chemicals),
        'film_summary': film_summary,
        'chemical_summary': chemical_summary,
        'total_value': total_value,
        'currency_symbol': currency_symbol(getattr(profile, 'currency', None)),
        'attention': attention,
        'include_films': ns.digest_include_films,
        'include_chemicals': ns.digest_include_chemicals,
        'include_value': ns.digest_include_value,
        'include_attention': ns.digest_include_attention,
    }
