# backend\photochem_backend\core\time_utils.py
"""Единый разбор и форматирование времени проявки.

Канон отображения — ``MM:SS`` (например, ``8:15``).
Строки с двоеточием трактуются как минуты:секунды.
Числа и строки без двоеточия — как десятичные минуты
(``8.5`` → ``8:30``), что соответствует полю Scan.development_time.
"""


def parse_duration(value):
    """Вернуть (минуты, секунды) или None, если значение некорректно."""
    if value is None or value == '':
        return None

    if isinstance(value, bool):
        return None

    if isinstance(value, (int, float)):
        if value < 0:
            return None
        total_seconds = int(round(float(value) * 60))
        return total_seconds // 60, total_seconds % 60

    raw = str(value).strip().replace(',', '.')
    if not raw:
        return None

    if ':' in raw:
        try:
            minutes_part, seconds_part = raw.split(':', 1)
            minutes = int(minutes_part or 0)
            seconds = int(seconds_part or 0)
        except (TypeError, ValueError):
            return None
        if minutes < 0 or seconds < 0:
            return None
        return minutes + seconds // 60, seconds % 60

    try:
        minutes_value = float(raw)
    except (TypeError, ValueError):
        return None
    if minutes_value < 0:
        return None
    total_seconds = int(round(minutes_value * 60))
    return total_seconds // 60, total_seconds % 60


def format_duration(value, fallback=''):
    """Отформатировать значение как MM:SS."""
    parsed = parse_duration(value)
    if parsed is None:
        return fallback
    minutes, seconds = parsed
    return f'{minutes}:{seconds:02d}'


def duration_to_minutes(value):
    """Перевести значение в десятичные минуты для FloatField."""
    parsed = parse_duration(value)
    if parsed is None:
        return None
    minutes, seconds = parsed
    return minutes + seconds / 60
