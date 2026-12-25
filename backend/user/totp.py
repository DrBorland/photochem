# backend/user/totp.py
"""Двухфакторная защита: состояние, включение, проверка кода при входе.

Чистая криптография — в :mod:`user.otp`; здесь только то, что требует базы
и настроек. Правила те же, что у подтверждения email:

* включение — осознанное действие пользователя (пароль + код из
  аутентификатора), само по себе ничего не блокирует;
* потерянный телефон не запирает аккаунт навсегда: резервные коды или
  ``manage.py totp_reset`` от администратора;
* ``settings.TOTP_ENABLED=False`` выключает второй фактор целиком, не
  трогая сохранённые секреты (вернули True — всё работает как было).
"""

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from . import otp
from .models import TOTPRecoveryCode, UserTOTP


def is_available():
    """Включён ли второй фактор на инстансе."""
    return bool(getattr(settings, 'TOTP_ENABLED', True))


def issuer():
    return getattr(settings, 'TOTP_ISSUER', 'Photochem') or 'Photochem'


def get_device(user):
    return UserTOTP.objects.filter(user_id=user.pk).first()


def enabled_for(user):
    """У пользователя есть подтверждённый TOTP-секрет."""
    if user is None or not is_available():
        return False
    return UserTOTP.objects.filter(
        user_id=user.pk, confirmed_at__isnull=False,
    ).exists()


def status_for(user):
    device = get_device(user)
    codes_left = 0
    if device is not None and device.confirmed_at is not None:
        codes_left = TOTPRecoveryCode.objects.filter(
            user_id=user.pk, used_at__isnull=True,
        ).count()
    return {
        'enabled': bool(device and device.confirmed_at),
        'pending': bool(device and not device.confirmed_at),
        'recovery_codes_left': codes_left,
    }


def start_setup(user):
    """Выдаёт новый секрет (перегенерация — тоже сюда).

    Подтверждённый секрет не перетирается: сначала выключите защиту или
    подтвердите новый код. Возвращает ``(device, provisioning_uri)``.
    """
    secret = otp.generate_secret()
    device, _ = UserTOTP.objects.update_or_create(
        user=user,
        defaults={
            'secret': secret,
            'confirmed_at': None,
            'last_used_step': None,
        },
    )
    return device, otp.provisioning_uri(
        secret, user.username, issuer=issuer(),
    )


def confirm(user, code):
    """Подтверждает секрет кодом и выдаёт резервные коды.

    Возвращает список резервных кодов (сырых, один раз) или ``None``, если
    кода нет, он не подошёл или подтверждать нечего.
    """
    device = UserTOTP.objects.filter(
        user_id=user.pk, confirmed_at__isnull=True,
    ).first()
    if device is None:
        return None
    step = otp.verify(device.secret, code)
    if step is None:
        return None

    with transaction.atomic():
        device.confirmed_at = timezone.now()
        device.last_used_step = step
        device.save(
            update_fields=['confirmed_at', 'last_used_step', 'updated_at']
        )
        codes = _replace_recovery_codes(user)
    return codes


def regenerate_recovery_codes(user):
    """Новая порция резервных кодов (старые сгорают). None — защита выключена."""
    if not enabled_for(user):
        return None
    return _replace_recovery_codes(user)


def _replace_recovery_codes(user):
    codes = otp.generate_recovery_codes()
    with transaction.atomic():
        TOTPRecoveryCode.objects.filter(user_id=user.pk).delete()
        TOTPRecoveryCode.objects.bulk_create([
            TOTPRecoveryCode(
                user_id=user.pk, code_hash=otp.hash_recovery_code(code),
            )
            for code in codes
        ])
    return codes


def disable(user):
    """Снимает защиту: секрет и резервные коды удаляются."""
    with transaction.atomic():
        UserTOTP.objects.filter(user_id=user.pk).delete()
        TOTPRecoveryCode.objects.filter(user_id=user.pk).delete()


def verify_code(user, code):
    """Проверяет код при входе: ``'totp'``, ``'recovery'`` или ``None``.

    Резервный код помечается использованным, TOTP-код — запоминает шаг,
    чтобы тот же код нельзя было применить второй раз.
    """
    device = UserTOTP.objects.filter(
        user_id=user.pk, confirmed_at__isnull=False,
    ).first()
    if device is None:
        return None

    value = ''.join((code or '').split())
    if value.isdigit():
        step = otp.verify(
            device.secret, value, last_used_step=device.last_used_step,
        )
        if step is not None:
            device.last_used_step = step
            device.save(update_fields=['last_used_step', 'updated_at'])
            return 'totp'

    digest = otp.hash_recovery_code(value)
    used = TOTPRecoveryCode.objects.filter(
        user_id=user.pk, code_hash=digest, used_at__isnull=True,
    ).update(used_at=timezone.now())
    if used:
        return 'recovery'
    return None


def qr_data_url(uri):
    """PNG с QR в виде ``data:``-URL: фронтенд ставит его в ``<img>``."""
    import base64
    import io

    import qrcode

    image = qrcode.make(uri)
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    encoded = base64.b64encode(buffer.getvalue()).decode('ascii')
    return f'data:image/png;base64,{encoded}'
