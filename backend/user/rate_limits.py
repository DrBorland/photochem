# backend/user/rate_limits.py
"""Точечные лимиты на адрес/логин.

DRF-троттлинг считает запросы по IP, а для повторной отправки письма и сброса
пароля важнее не спамить на **один и тот же адрес**: иначе один посетитель за
NAT исчерпывает лимит для всех. Счётчики живут в общем кэше (Redis), при
недоступном кэше — fail-open, как и базовые лимиты DRF.
"""

import hashlib

from django.core.cache import cache

from photochem_backend.core.logger import get_logger

logger = get_logger(__name__)

# purpose -> (сколько раз, за сколько секунд)
LIMITS = {
    'resend': (3, 15 * 60),
    'password_reset': (3, 15 * 60),
    # Ввод кода из аутентификатора: 5 попыток за 15 минут на пользователя.
    # Считаем по id, а не по логину: пароль на первом шаге уже проверен,
    # и перебирать код можно только в рамках конкретного аккаунта.
    'totp': (5, 15 * 60),
    # Смена пароля в профиле: перебор текущего пароля с уже открытой сессии.
    'password_change': (5, 15 * 60),
}

KEY_PREFIX = 'auth-target-throttle'


def _cache_key(purpose, value):
    digest = hashlib.sha256(
        (value or '').strip().lower().encode('utf-8')
    ).hexdigest()[:16]
    return f'{KEY_PREFIX}:{purpose}:{digest}'


def hit(purpose, value):
    """Учитывает попытку. True — лимит уже исчерпан.

    Считаем **до** поиска пользователя, поэтому ответ не зависит от того,
    существует ли аккаунт.
    """
    limit, window = LIMITS.get(purpose, (3, 15 * 60))
    key = _cache_key(purpose, value)
    try:
        if cache.add(key, 1, window):
            return False
        current = cache.incr(key)
        return current > limit
    except ValueError:
        # Ключ истёк между add и incr — начинаем заново.
        cache.set(key, 1, window)
        return False
    except Exception as e:
        logger.warning(f"Target throttle unavailable ({purpose}): {e}")
        return False


def reset(purpose, value):
    """Сбрасывает счётчик (используется тестами и командами)."""
    try:
        cache.delete(_cache_key(purpose, value))
    except Exception:
        pass
