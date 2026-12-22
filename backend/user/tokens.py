# backend/user/tokens.py
"""Одноразовые токены действий: подтверждение email и сброс пароля.

Правила, общие для обоих сценариев:

* в базе — только SHA-256-хеш, сырой токен есть только в письме/выводе команды;
* токен одноразовый и живёт ограниченное время;
* выпуск нового токена того же назначения инвалидирует предыдущий;
* сравнение идёт по хешу, а для подтверждения email дополнительно сверяется
  адрес: после смены почты старая ссылка перестаёт работать.
"""

import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .models import UserActionToken

# 32 байта энтропии: 256 бит, перебор по сети не имеет смысла.
TOKEN_BYTES = 32

LINK_PATHS = {
    UserActionToken.PURPOSE_EMAIL_VERIFICATION: '/verify-email',
    UserActionToken.PURPOSE_PASSWORD_RESET: '/reset-password',
}

# Сроки жизни по умолчанию, если сценарий не задал свой.
DEFAULT_TTL_HOURS = {
    UserActionToken.PURPOSE_EMAIL_VERIFICATION: 48,
    UserActionToken.PURPOSE_PASSWORD_RESET: 2,
}


class TokenError(Exception):
    """Проверка токена не прошла. ``code`` — машинный код для API."""

    def __init__(self, code):
        self.code = code
        super().__init__(code)


def hash_token(raw):
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def ttl_hours(purpose, override=None):
    if override is not None:
        return override
    if purpose == UserActionToken.PURPOSE_EMAIL_VERIFICATION:
        return getattr(
            settings, 'EMAIL_VERIFICATION_TIMEOUT_HOURS',
            DEFAULT_TTL_HOURS[purpose],
        )
    return getattr(
        settings, 'PASSWORD_RESET_TIMEOUT_HOURS',
        DEFAULT_TTL_HOURS[purpose],
    )


def issue(user, purpose, *, email=None, hours=None):
    """Выпускает токен и возвращает сырое значение.

    Прежние неиспользованные токены того же назначения помечаются
    использованными: работает только последняя ссылка.
    """
    now = timezone.now()
    UserActionToken.objects.filter(
        user=user, purpose=purpose, used_at__isnull=True,
    ).update(used_at=now)

    raw = secrets.token_urlsafe(TOKEN_BYTES)
    expires_at = now + timedelta(hours=ttl_hours(purpose, hours))
    UserActionToken.objects.create(
        user=user,
        purpose=purpose,
        token_hash=hash_token(raw),
        email=(user.email if email is None else email) or '',
        expires_at=expires_at,
    )
    return raw


def resolve(raw, purpose):
    """Возвращает токен по сырому значению.

    ``used_at`` не проверяется: подтверждение email идемпотентно и должно
    уметь отличить «уже подтверждено» от «ссылка неверна». Решение принимает
    вызывающий код.
    """
    if not raw:
        raise TokenError('invalid_token')
    token = UserActionToken.objects.filter(
        token_hash=hash_token(raw), purpose=purpose,
    ).select_related('user').first()
    if token is None:
        raise TokenError('invalid_token')
    if token.expires_at <= timezone.now():
        raise TokenError('expired_token')
    return token


def consume(token):
    token.used_at = timezone.now()
    token.save(update_fields=['used_at'])
    return token


def matches_current_email(token):
    """Совпадает ли адрес в токене с текущим адресом пользователя.

    Адрес читается из БД, а не из ``token.user``: объект мог быть загружен
    раньше (``select_related``) и не отражать смену почты.
    """
    current = (
        UserActionToken.objects.filter(pk=token.pk)
        .values_list('user__email', flat=True)
        .first()
        or ''
    ).strip().lower()
    snapshot = (token.email or '').strip().lower()
    if not current or not snapshot:
        return False
    return current == snapshot


def build_link(raw, purpose):
    """Публичная ссылка для письма.

    Токен идёт во фрагменте (``#token=...``): фрагмент не уходит на сервер,
    поэтому не попадает в access-логи и заголовок Referer.
    """
    base = (getattr(settings, 'SITE_URL', '') or '').rstrip('/')
    path = LINK_PATHS.get(purpose, '/')
    return f"{base}{path}#token={raw}"


def issue_link(user, purpose, *, email=None, hours=None):
    """Выпускает токен и сразу возвращает (raw, link)."""
    raw = issue(user, purpose, email=email, hours=hours)
    return raw, build_link(raw, purpose)


def purge(days=7):
    """Удаляет отработанные и просроченные токены. Возвращает число удалённых."""
    threshold = timezone.now() - timedelta(days=days)
    stale = UserActionToken.objects.filter(expires_at__lt=threshold)
    used = UserActionToken.objects.filter(
        used_at__isnull=False, used_at__lt=threshold,
    )
    return stale.delete()[0] + used.delete()[0]
