# backend\devchart\import_service.py
"""Импорт UserRecipe из распарсенного на фронте XLSX (JSON-массив).

Фронт парсит XLSX (SheetJS) и шлёт строки сюда. Валидация, нормализация,
генерация имени и этапов — на бэке.

Два сценария использования одного механизма:
  1. Импорт чужих рецептов (шаблон без колонки «Этапы») — этапы
     генерируются по стандарту из process_type + time_135.
  2. Восстановление своих рецептов из бэкапа (экспорт-файл с колонкой
     «Этапы») — кастомные этапы сохраняются как есть.
"""
import json

from django.utils.translation import gettext as _
from photochem_backend.core.logger import get_logger
from photochem_backend.core.dilution_utils import normalize_dilution
from photochem_backend.core.time_utils import format_duration
from .models import UserRecipe, TimerPreset
from .seed_data import build_stages_for_process, parse_time_string

logger = get_logger(__name__)


PROCESS_TYPE_ALIASES = {
    'bw': 'bw',
    'bw_reversal': 'bw_reversal',
    'b&w': 'bw',
    'b&w reversal': 'bw_reversal',
    'e6': 'e6',
    'e-6': 'e6',
    'e-6 (slide)': 'e6',
    'c41': 'c41',
    'c-41': 'c41',
    'c-41 (negative)': 'c41',
}

PROCESS_TYPE_INDEX = ['bw', 'bw_reversal', 'e6', 'c41']

NAME_MAX_LEN = 100
PRESET_NAME_MAX_LEN = 100

# Canonical English field/column names.
FIELD_FILM = 'film_name'
FIELD_DEVELOPER = 'developer_name'
STAGES_COLUMN = 'stages_json'

ALLOWED_PROCESS_TYPES = (
    'bw, bw_reversal, e6, c41 '
    '(or "B&W", "B&W reversal", "E-6 (Slide)", "C-41 (Negative)")'
)


class RowError(Exception):
    """Строка не прошла валидацию; остальные продолжают обрабатываться."""


def normalize_process_type(value):
    if value is None or value == '':
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        idx = int(value)
        if 0 <= idx < len(PROCESS_TYPE_INDEX):
            return PROCESS_TYPE_INDEX[idx]
        return None
    s = str(value).strip().lower()
    return PROCESS_TYPE_ALIASES.get(s)


def _to_int_or_none(value):
    if value is None or value == '':
        return None
    try:
        return int(float(str(value).strip()))
    except (ValueError, TypeError):
        return None


def _to_str(value, max_len=None):
    if value is None:
        return ''
    s = str(value).strip()
    return s[:max_len] if max_len else s


def _parse_stages_json(raw):
    """Парсит и валидирует служебную колонку «Этапы».

    Возвращает dict {stages, auto_advance, advance_delay} или None
    если колонка пуста.
    """
    if raw is None or raw == '':
        return None

    try:
        parsed = json.loads(raw) if isinstance(raw, str) else raw
    except (json.JSONDecodeError, TypeError) as e:
        raise RowError(
            _('Колонка %(column)s содержит некорректный JSON: %(error)s')
            % {'column': STAGES_COLUMN, 'error': e}
        )

    if not isinstance(parsed, dict):
        raise RowError(
            _('Колонка %(column)s должна содержать JSON-объект')
            % {'column': STAGES_COLUMN}
        )

    stages_list = parsed.get('stages')
    if not isinstance(stages_list, list) or not stages_list:
        raise RowError(
            _('Колонка %(column)s: поле «stages» должно быть непустым массивом')
            % {'column': STAGES_COLUMN}
        )
    for i, stage in enumerate(stages_list, start=1):
        if not isinstance(stage, dict):
            raise RowError(
                _('Колонка %(column)s: этап #%(number)s должен быть объектом')
                % {'column': STAGES_COLUMN, 'number': i}
            )
        if not stage.get('key'):
            raise RowError(
                _('Колонка %(column)s: у этапа #%(number)s нет поля «key»')
                % {'column': STAGES_COLUMN, 'number': i}
            )

    return {
        'stages': stages_list,
        'auto_advance': bool(parsed.get('auto_advance', False)),
        'advance_delay': int(parsed.get('advance_delay', 5)),
    }


def _normalize_row(row):
    """Возвращает (normalized_fields, parsed_stages_or_None).

    name может быть пустым — его сгенерирует importer после проверки
    на коллизии с существующими именами.
    """
    if not isinstance(row, dict):
        raise RowError(_('Строка должна быть объектом'))

    film_name = _to_str(row.get('film_name'), 100)
    if not film_name:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_FILM})

    developer_name = _to_str(row.get('developer_name'), 100)
    if not developer_name:
        raise RowError(_('Поле %(field)s обязательно') % {'field': FIELD_DEVELOPER})

    process_type = normalize_process_type(row.get('process_type'))
    if not process_type:
        raise RowError(
            _(
                'Не удалось распознать тип процесса: %(value)r. '
                'Допустимые: %(allowed)s'
            ) % {
                'value': row.get('process_type'),
                'allowed': ALLOWED_PROCESS_TYPES,
            }
        )

    parsed_stages = _parse_stages_json(row.get('stages_json'))

    normalized = {
        'name': _to_str(row.get('name'), NAME_MAX_LEN),
        'film_name': film_name,
        'developer_name': developer_name,
        'dilution': normalize_dilution(_to_str(row.get('dilution'), 50)),
        'iso': _to_str(row.get('iso'), 20),
        'process_type': process_type,
        'time_135': format_duration(_to_str(row.get('time_135'), 20), _to_str(row.get('time_135'), 20)),
        'time_120': format_duration(_to_str(row.get('time_120'), 20), _to_str(row.get('time_120'), 20)),
        'time_sheet': format_duration(_to_str(row.get('time_sheet'), 20), _to_str(row.get('time_sheet'), 20)),
        'temp_c': _to_int_or_none(row.get('temp_c')),
        'notes': _to_str(row.get('notes')),
    }
    return normalized, parsed_stages


def _generate_name(normalized, existing_names):
    """«Плёнка + Проявитель», при коллизии — с суффиксом « (2)», « (3)»..."""
    base = f"{normalized['film_name']} + {normalized['developer_name']}"
    base = base[:NAME_MAX_LEN]
    if base.lower() not in existing_names:
        return base
    for i in range(2, 1000):
        suffix = f' ({i})'
        max_base_len = NAME_MAX_LEN - len(suffix)
        candidate = base[:max_base_len] + suffix
        if candidate.lower() not in existing_names:
            return candidate
    raise RowError(_('Не удалось сгенерировать уникальное имя (1000 коллизий)'))


def _has_dev_time(normalized):
    """Есть ли хоть одно валидное время проявки."""
    for field in ('time_135', 'time_120', 'time_sheet'):
        if normalized[field] and parse_time_string(normalized[field]) != (0, 0):
            return True
    return False


def _determine_recipe_type(normalized, parsed_stages):
    """'custom' | 'generated' | 'none' — без записи в БД."""
    if parsed_stages:
        return 'custom'
    if _has_dev_time(normalized):
        return 'generated'
    return 'none'


def _pick_dev_time(normalized):
    """Первое непустое время: 135 → 120 → лист."""
    for field in ('time_135', 'time_120', 'time_sheet'):
        if normalized[field] and parse_time_string(normalized[field]) != (0, 0):
            return normalized[field]
    return None


def _create_recipe(user, normalized, parsed_stages):
    """Создаёт UserRecipe + TimerPreset. Возвращает recipe_type."""
    recipe = UserRecipe.objects.create(user=user, **normalized)
    preset_name = (
        f"{normalized['film_name']} + {normalized['developer_name']}"
    )[:PRESET_NAME_MAX_LEN]

    if parsed_stages:
        TimerPreset.objects.create(
            user=user,
            recipe=recipe,
            name=preset_name,
            process_type=normalized['process_type'],
            stages=parsed_stages['stages'],
            auto_advance=parsed_stages['auto_advance'],
            advance_delay=parsed_stages['advance_delay'],
        )
        return 'custom'

    dev_time_str = _pick_dev_time(normalized)
    if dev_time_str:
        m, s = parse_time_string(dev_time_str)
        stages = build_stages_for_process(normalized['process_type'], m, s)
        TimerPreset.objects.create(
            user=user,
            recipe=recipe,
            name=preset_name,
            process_type=normalized['process_type'],
            stages=stages,
            auto_advance=False,
            advance_delay=5,
        )
        return 'generated'

    return 'none'


def import_recipes(user, rows, mode='append', dry_run=False):
    """Импорт списка строк (dict из XLSX) в UserRecipe.

    Args:
        user: владелец рецептов.
        rows: список dict (распарсенные строки XLSX).
        mode: 'append' (skip по имени) | 'replace' (удалить всё + создать).
        dry_run: True — только валидация, без записи в БД.

    Returns:
        {
          created, skipped, errors,
          deleted, will_delete, dry_run, mode,
          custom_stages, generated_stages, no_timer_preset
        }
    """
    if mode not in ('append', 'replace'):
        raise ValueError(f'mode must be "append" or "replace", got {mode!r}')
    if not isinstance(rows, list):
        raise ValueError('rows must be a list')

    deleted_count = 0
    if mode == 'replace' and not dry_run:
        deleted_count = UserRecipe.objects.filter(user=user).count()
        UserRecipe.objects.filter(user=user).delete()
        logger.info(
            f"Replace mode: deleted {deleted_count} recipes for {user.username}"
        )

    # Имена, занятые у пользователя — только для append.
    # В replace всё удалено, но коллизии внутри файла всё равно ловим.
    existing_names = set()
    if mode == 'append':
        existing_names = {
            n.lower()
            for n in UserRecipe.objects
            .filter(user=user)
            .values_list('name', flat=True)
        }

    created = 0
    skipped = 0
    errors = []
    custom_stages = 0
    generated_stages = 0
    no_timer_preset = 0

    for idx, row in enumerate(rows, start=1):
        try:
            normalized, parsed_stages = _normalize_row(row)

            # Имя: сгенерировать если пусто, иначе — проверить на коллизию
            if not normalized['name']:
                normalized['name'] = _generate_name(normalized, existing_names)
            else:
                if normalized['name'].lower() in existing_names:
                    skipped += 1
                    continue

            recipe_type = _determine_recipe_type(normalized, parsed_stages)

            if not dry_run:
                _create_recipe(user, normalized, parsed_stages)

            created += 1
            existing_names.add(normalized['name'].lower())

            if recipe_type == 'custom':
                custom_stages += 1
            elif recipe_type == 'generated':
                generated_stages += 1
            else:
                no_timer_preset += 1

        except RowError as e:
            errors.append({'row': idx, 'message': str(e)})
        except Exception as e:
            logger.error(f'Import row {idx} failed: {e}', exc_info=True)
            errors.append({'row': idx, 'message': _('Внутренняя ошибка: %(error)s') % {'error': e}})

    result = {
        'created': created,
        'skipped': skipped,
        'errors': errors,
        'deleted': deleted_count,
        'dry_run': dry_run,
        'mode': mode,
        'custom_stages': custom_stages,
        'generated_stages': generated_stages,
        'no_timer_preset': no_timer_preset,
    }
    if mode == 'replace' and dry_run:
        result['will_delete'] = UserRecipe.objects.filter(user=user).count()
    return result