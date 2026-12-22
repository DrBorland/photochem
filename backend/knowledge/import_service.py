# backend/knowledge/import_service.py
"""Импорт карточек техники из распарсенных XLSX-строк.

Правила те же, что у остальных импортов: `dry_run`, режимы `append`/`replace`,
ошибки по строкам не останавливают остальные. Отличие от плёнок — дедупликация
по `name_key` (регистр и лишние пробелы не важны), потому что в БД уникальность
именно такая.
"""
from decimal import Decimal

from django.db import transaction
from django.utils.translation import gettext as _

from photochem_backend.core.logger import get_logger
from photochem_backend.core.photo_formats import FORMAT_CHOICES
from photochem_backend.core.xlsx_export import (
    parse_choice,
    parse_date,
    parse_decimal,
    parse_int,
)

from .models import (
    Camera,
    DeveloperCard,
    FilmCard,
    LabCard,
    Lens,
    normalize_knowledge_name,
)

logger = get_logger(__name__)


class RowError(Exception):
    """Строка не прошла валидацию; остальные продолжают обрабатываться."""


STATUS_ALIASES = {
    'in use': 'in_use',
    'in_use': 'in_use',
    'inuse': 'in_use',
    'used': 'in_use',
    'active': 'in_use',
    'wishlist': 'wishlist',
    'wish list': 'wishlist',
    'wanted': 'wishlist',
    # Взято у знакомых на тест — статус появился позже, но старые выгрузки
    # с такими подписями встречаются.
    'borrowed': 'borrowed',
    'borrow': 'borrowed',
    'on loan': 'borrowed',
    'on_loan': 'borrowed',
    'for test': 'borrowed',
    'test': 'borrowed',
    'sold': 'sold',
    'not working': 'broken',
    'not_working': 'broken',
    'broken': 'broken',
    'faulty': 'broken',
}

CONDITION_ALIASES = {
    'excellent': 'excellent',
    'good': 'good',
    'fair': 'fair',
    'poor': 'poor',
    'for parts': 'parts',
    'for_parts': 'parts',
    'parts': 'parts',
}

LENS_TYPE_ALIASES = {
    'prime': 'prime',
    'fixed': 'prime',
    'zoom': 'zoom',
}

COLOR_TYPE_ALIASES = {
    'color': 'color',
    'colour': 'color',
    'цветная': 'color',
    'bw': 'bw',
    'b&w': 'bw',
    'b & w': 'bw',
    'black and white': 'bw',
    'ч/б': 'bw',
    'чб': 'bw',
}

FILM_TYPE_ALIASES = {
    'negative': 'negative',
    'neg': 'negative',
    'reversal': 'reversal',
    'reverse': 'reversal',
    'slide': 'slide',
    'slides': 'slide',
}

# Код формата и его английская метка («Sheet» вместо «Листовая»).
FORMAT_ALIASES = {}
for _code, _label in FORMAT_CHOICES:
    FORMAT_ALIASES[_code] = _code
    if _code == 'sheet':
        FORMAT_ALIASES['sheet film'] = 'sheet'

NAME_MAX = 100
ADDRESS_MAX = 255
URL_MAX = 2048
BRAND_MAX = 50
MOUNT_MAX = 50
SERIAL_MAX = 100
YEARS_MAX = 50
FOCAL_MIN, FOCAL_LIMIT = 1, 5000
APERTURE_MIN = Decimal('0.5')
APERTURE_LIMIT = Decimal('99.9')
PRICE_LIMIT = Decimal('99999999.99')


def _to_str(value, max_len, column):
    if value is None:
        return ''
    text = str(value).strip()
    if max_len and len(text) > max_len:
        raise RowError(
            _(
                'Слишком длинное значение в колонке «%(column)s»: '
                'максимум %(max)s символов'
            )
            % {'column': column, 'max': max_len}
        )
    return text


def _parse_years(row):
    """Годы выпуска — свободный текст.

    Старые файлы содержали две числовые колонки «Year from»/«Year to»:
    если новой колонки нет, собираем строку из них, чтобы импорт не терял
    данные.
    """
    years = _to_str(row.get('years'), YEARS_MAX, 'Years')
    if years:
        return years
    start = _to_str(row.get('year_from'), 4, 'Year from')
    end = _to_str(row.get('year_to'), 4, 'Year to')
    if start and end:
        return f'{start}–{end}'
    return start or end


def _parse_focal(value):
    focal = parse_int(value)
    if focal is None:
        return None
    if focal < FOCAL_MIN or focal > FOCAL_LIMIT:
        raise RowError(
            _('Фокусное расстояние должно быть целым числом 1–5000 мм: %(value)r')
            % {'value': value}
        )
    return focal


def _parse_aperture(value):
    aperture = parse_decimal(value)
    if aperture is None:
        return None
    if aperture != aperture.quantize(Decimal('0.1')):
        raise RowError(
            _(
                'Диафрагма должна быть от 0.5 до 99.9 '
                '(не больше одного знака после запятой): %(value)r'
            )
            % {'value': value}
        )
    if aperture < APERTURE_MIN or aperture > APERTURE_LIMIT:
        raise RowError(
            _(
                'Диафрагма должна быть от 0.5 до 99.9 '
                '(не больше одного знака после запятой): %(value)r'
            )
            % {'value': value}
        )
    return aperture


def _parse_price(value):
    price = parse_decimal(value)
    if price is None:
        return None
    if price < 0:
        raise RowError(_('Цена не может быть отрицательной'))
    if price > PRICE_LIMIT:
        raise RowError(_('Слишком большая цена: %(value)r') % {'value': value})
    return price


def _normalize_common(row):
    if not isinstance(row, dict):
        raise RowError(_('Строка должна быть объектом'))

    name = _to_str(row.get('name'), NAME_MAX, 'Name')
    if not name:
        raise RowError(_('Поле «Название» обязательно'))

    return {
        'name': name,
        'brand': _to_str(row.get('brand'), BRAND_MAX, 'Brand'),
        'mount': _to_str(row.get('mount'), MOUNT_MAX, 'Mount'),
        'serial_number': _to_str(
            row.get('serial_number'), SERIAL_MAX, 'Serial number'
        ),
        'status': parse_choice(
            row.get('status'), STATUS_ALIASES, 'Status'
        )
        or 'in_use',
        'condition': parse_choice(
            row.get('condition'), CONDITION_ALIASES, 'Condition'
        )
        or '',
        'purchase_date': parse_date(row.get('purchase_date')),
        'purchase_price': _parse_price(row.get('purchase_price')),
        'notes': str(row.get('notes') or '').strip(),
    }


def _normalize_camera(row):
    data = _normalize_common(row)
    data['format'] = parse_choice(
        row.get('format'), FORMAT_ALIASES, 'Format'
    ) or ''
    data['years'] = _parse_years(row)
    return data


def _normalize_lens(row):
    data = _normalize_common(row)
    data['lens_type'] = parse_choice(
        row.get('lens_type'), LENS_TYPE_ALIASES, 'Lens type'
    ) or ''
    data['focal_min'] = _parse_focal(row.get('focal_min'))
    data['focal_max'] = _parse_focal(row.get('focal_max'))
    if (
        data['focal_min'] is not None
        and data['focal_max'] is not None
        and data['focal_min'] > data['focal_max']
    ):
        raise RowError(_('Фокусное «от» больше «до»'))
    data['aperture_min'] = _parse_aperture(row.get('aperture_min'))
    data['aperture_max'] = _parse_aperture(row.get('aperture_max'))
    data['years'] = _parse_years(row)
    return data


def _parse_rating(value):
    rating = parse_int(value)
    if rating is None:
        return None
    if rating < 1 or rating > 5:
        raise RowError(_('Рейтинг должен быть от 1 до 5'))
    return rating


def _parse_tags(value):
    if value is None:
        return []
    if isinstance(value, list):
        raw_tags = value
    else:
        raw_tags = str(value).split(',')
    cleaned = []
    seen = set()
    for raw_tag in raw_tags:
        tag = str(raw_tag).strip()
        if not tag:
            continue
        key = tag.casefold()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(tag[:50])
    return cleaned


def _normalize_developer(row):
    if not isinstance(row, dict):
        raise RowError(_('Строка должна быть объектом'))
    name = _to_str(row.get('name'), NAME_MAX, 'Name')
    if not name:
        raise RowError(_('Поле «Название» обязательно'))
    return {
        'name': name,
        'rating': _parse_rating(row.get('rating')),
        'tags': _parse_tags(row.get('tags')),
        'notes': str(row.get('notes') or '').strip(),
    }


def _normalize_lab(row):
    data = _normalize_developer(row)
    data['address'] = _to_str(row.get('address'), ADDRESS_MAX, 'Address')
    url = _to_str(row.get('url'), URL_MAX, 'URL')
    if url and not (url.startswith('http://') or url.startswith('https://')):
        raise RowError(
            _('Ссылка должна начинаться с http:// или https://: %(link)r')
            % {'link': url}
        )
    data['url'] = url
    return data


def _parse_iso(value):
    try:
        iso = parse_int(value)
    except ValueError as e:
        raise RowError(_('ISO: %(error)s') % {'error': e})
    if iso is not None and iso <= 0:
        raise RowError(
            _('Поле %(field)s обязательно (положительное целое)')
            % {'field': 'ISO'}
        )
    return iso


def _normalize_film(row):
    data = _normalize_developer(row)
    data.update(
        {
            'iso': _parse_iso(row.get('iso')),
            'color_type': parse_choice(
                row.get('color_type'), COLOR_TYPE_ALIASES, 'Color type'
            )
            or '',
            'film_type': parse_choice(
                row.get('film_type'), FILM_TYPE_ALIASES, 'Film type'
            )
            or '',
        }
    )
    return data


KINDS = {
    'camera': {'model': Camera, 'normalize': _normalize_camera},
    'lens': {'model': Lens, 'normalize': _normalize_lens},
    'developer': {'model': DeveloperCard, 'normalize': _normalize_developer},
    'film': {'model': FilmCard, 'normalize': _normalize_film},
    'lab': {'model': LabCard, 'normalize': _normalize_lab},
}


def import_items(kind, user, rows, mode='append', dry_run=False):
    """Импорт карточек техники.

    Args:
        kind: 'camera' | 'lens' | 'developer' | 'film' | 'lab'.
        user: владелец карточек.
        rows: список dict (распарсенные строки XLSX).
        mode: 'append' (существующие пропускаются) | 'replace' (удалить и создать).
        dry_run: True — только валидация и подсчёт, без записи.

    Returns:
        {created, skipped, errors, deleted, dry_run, mode, will_delete?}
    """
    if kind not in KINDS:
        raise ValueError(f'Unsupported kind: {kind!r}')
    if mode not in ('append', 'replace'):
        raise ValueError(f'mode must be "append" or "replace", got {mode!r}')
    if not isinstance(rows, list):
        raise ValueError('rows must be a list')

    config = KINDS[kind]
    model = config['model']

    # 1. Валидируем все строки и отсекаем дубликаты внутри файла.
    valid = []
    errors = []
    seen = set()
    for idx, row in enumerate(rows, start=1):
        try:
            data = config['normalize'](row)
            key = normalize_knowledge_name(data['name'])
            if not key:
                raise RowError(_('Поле «Название» обязательно'))
            if key in seen:
                raise RowError(
                    _('Дубликат названия в файле: %(name)s')
                    % {'name': data['name']}
                )
            seen.add(key)
            valid.append((key, data))
        except (RowError, ValueError) as e:
            # parse_* из core поднимают ValueError — это ошибка строки, а не сбой.
            errors.append({'row': idx, 'message': str(e)})
        except Exception as e:
            logger.error(f'Import row {idx} failed: {e}', exc_info=True)
            errors.append({
                'row': idx,
                'message': _('Внутренняя ошибка: %(error)s') % {'error': e},
            })

    # 2. Сколько карточек реально создаём.
    existing = set()
    if mode == 'append':
        existing = set(
            model.objects.filter(user=user).values_list('name_key', flat=True)
        )
    to_create = [(key, data) for key, data in valid if key not in existing]
    skipped = len(valid) - len(to_create)
    will_delete = (
        model.objects.filter(user=user).count() if mode == 'replace' else 0
    )

    if dry_run:
        result = {
            'created': len(to_create),
            'skipped': skipped,
            'errors': errors,
            'deleted': 0,
            'dry_run': True,
            'mode': mode,
        }
        if mode == 'replace':
            result['will_delete'] = will_delete
        return result

    # 3. Запись. В режиме замены старые карточки удаляются только если есть
    #    что вставлять: файл целиком из ошибок не должен стирать коллекцию.
    deleted = 0
    if mode == 'replace' and to_create:
        with transaction.atomic():
            deleted = model.objects.filter(user=user).count()
            model.objects.filter(user=user).delete()
            for _key, data in to_create:
                model.objects.create(user=user, **data)
    else:
        with transaction.atomic():
            for _key, data in to_create:
                model.objects.create(user=user, **data)

    logger.info(
        f"Knowledge import | kind={kind}, user={user.username}, mode={mode}, "
        f"created={len(to_create)}, skipped={skipped}, "
        f"errors={len(errors)}, deleted={deleted}"
    )
    return {
        'created': len(to_create),
        'skipped': skipped,
        'errors': errors,
        'deleted': deleted,
        'dry_run': False,
        'mode': mode,
    }
