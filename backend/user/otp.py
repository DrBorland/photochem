# backend/user/otp.py
"""TOTP (RFC 6238) — код из приложения-аутентификатора.

Реализация на стандартной библиотеке: нужен только HMAC от номера шага,
а библиотека добавила бы зависимость ради полусотни строк. Формат — самый
совместимый: HMAC-SHA1, 6 цифр, шаг 30 секунд (так по умолчанию работают
Google Authenticator, Aegis, 1Password, «Пароли» на iOS).

Проверка кода возвращает **номер шага**, а не просто «да/нет»: он
сохраняется в ``UserTOTP.last_used_step`` и не даёт применить один и тот же
код дважды — в пределах окна код остаётся валидным до 90 секунд.

Здесь же подписанный «вызов» (challenge) для второго шага входа и
резервные коды. Всё, что требует базы, — в :mod:`user.totp`.
"""

import base64
import hashlib
import hmac
import secrets
import struct
from datetime import datetime, timezone as dt_timezone
from urllib.parse import quote, urlencode

from django.core.signing import BadSignature, SignatureExpired, TimestampSigner

DIGITS = 6
PERIOD = 30
# ±1 шаг: компенсирует расхождение часов клиента и сервера до 30 секунд.
WINDOW = 1
# 160 бит — рекомендуемая длина ключа для HMAC-SHA1 (RFC 4226).
SECRET_BYTES = 20

RECOVERY_CODE_COUNT = 8
RECOVERY_CODE_BYTES = 5  # 10 hex-символов: вводят руками, перебор бессмыслен

# Второй шаг входа: столько даётся на ввод кода после пароля.
CHALLENGE_MAX_AGE = 300

_challenge_signer = TimestampSigner(salt='user.totp.challenge')


class ChallengeError(Exception):
    """Вызов для второго шага недействителен или просрочен."""


def generate_secret():
    """Случайный base32-секрет без padding — как требует otpauth-URI."""
    raw = secrets.token_bytes(SECRET_BYTES)
    return base64.b32encode(raw).decode('ascii').rstrip('=')


def _decode_secret(secret):
    value = (secret or '').strip().replace(' ', '').upper()
    value += '=' * (-len(value) % 8)
    return base64.b32decode(value, casefold=True)


def _step_for(moment):
    return int(moment.timestamp()) // PERIOD


def code_for_step(secret, step):
    """6-значный код для номера шага (``step``)."""
    digest = hmac.new(
        _decode_secret(secret), struct.pack('>Q', max(step, 0)), hashlib.sha1
    ).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack('>I', digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return f'{value % 10 ** DIGITS:0{DIGITS}d}'


def current_step(moment=None):
    return _step_for(moment or datetime.now(dt_timezone.utc))


def verify(secret, code, *, moment=None, window=WINDOW, last_used_step=None):
    """Проверяет код и возвращает совпавший шаг или ``None``.

    ``last_used_step`` — защита от повтора: шаг не больше уже использованного
    не принимается, поэтому подсмотренный код нельзя применить второй раз.
    """
    value = ''.join((code or '').split())
    if len(value) != DIGITS or not value.isdigit():
        return None
    step = current_step(moment)
    for offset in range(-window, window + 1):
        candidate = step + offset
        if candidate < 0:
            continue
        if last_used_step is not None and candidate <= last_used_step:
            continue
        if hmac.compare_digest(code_for_step(secret, candidate), value):
            return candidate
    return None


def provisioning_uri(secret, account, issuer='Photochem'):
    """``otpauth://``-ссылка: её содержимое и есть QR-код для сканирования."""
    label = quote(f'{issuer}:{account}')
    params = urlencode({
        'secret': secret,
        'issuer': issuer,
        'algorithm': 'SHA1',
        'digits': DIGITS,
        'period': PERIOD,
    })
    return f'otpauth://totp/{label}?{params}'


def generate_recovery_codes(count=RECOVERY_CODE_COUNT):
    """Резервные коды вида ``a1b2c3d4e5`` — одноразовые, вводятся руками."""
    return [secrets.token_hex(RECOVERY_CODE_BYTES) for _ in range(count)]


def normalize_recovery_code(code):
    """Прощает пользователю регистр, пробелы и дефисы."""
    return (code or '').strip().lower().replace('-', '').replace(' ', '')


def hash_recovery_code(code):
    return hashlib.sha256(
        normalize_recovery_code(code).encode('utf-8')
    ).hexdigest()


def make_challenge(user):
    """Вызов второго шага входа: подписанный id пользователя.

    Это не JWT: access-токен так подделать нельзя, а ``TimestampSigner``
    сам отбрасывает вызов старше :data:`CHALLENGE_MAX_AGE`.
    """
    return _challenge_signer.sign(str(user.pk))


def read_challenge(value):
    """Возвращает id пользователя из вызова или бросает :class:`ChallengeError`."""
    if not value:
        raise ChallengeError('empty')
    try:
        raw = _challenge_signer.unsign(value, max_age=CHALLENGE_MAX_AGE)
    except SignatureExpired:
        raise ChallengeError('expired')
    except BadSignature:
        raise ChallengeError('invalid')
    try:
        return int(raw)
    except (TypeError, ValueError):
        raise ChallengeError('invalid')
