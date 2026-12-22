# backend/photochem_backend/core/env.py
"""Чтение настроек окружения и определение «настоящей» отправки почты.

Вынесено из ``settings.py`` отдельным модулем, чтобы правила можно было
покрыть тестами: ``settings.py`` при импорте читает окружение, а тестировать
удобнее чистые функции.

Зачем это нужно: по умолчанию ``EMAIL_BACKEND`` — консольный (письма идут в
stdout). На таком инстансе подтверждение email не должно блокировать вход,
иначе свежеразвёрнутое self-hosted приложение окажется бесполезным.
"""

import os

TRUTHY = ('true', '1', 'yes', 'on')


def env_bool(name, default=False):
    """Булева переменная окружения. Пустое значение = default."""
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in TRUTHY


def env_int(name, default):
    """Целочисленная переменная окружения. Некорректное значение = default."""
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except (TypeError, ValueError):
        return default


def email_delivery_configured(backend):
    """Уходит ли почта «наружу».

    True только для SMTP-бэкенда: console/dummy/locmem/filebased пишут
    письма локально, и письмо с подтверждением до пользователя не дойдёт.
    """
    return 'smtp' in (backend or '').lower()
