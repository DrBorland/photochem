# backend/user/verification.py
"""Правила подтверждения email.

Два независимых вопроса:

* ``is_email_verified`` — подтверждён ли адрес (staff/superuser — всегда да);
* ``needs_verification`` — требует ли инстанс подтверждения вообще
  (``settings.EMAIL_VERIFICATION_REQUIRED``, по умолчанию выключено).

Разделение важно: при выключенной проверке вход открыт, но отметка
``email_verified_at`` всё равно заполняется — чтобы включение флага позже не
заблокировало уже работающих пользователей.
"""

from django.conf import settings
from django.contrib.auth.models import User
from django.utils import timezone

from .models import UserProfile


def is_email_verified(user):
    """Подтверждён ли адрес. Персонал и суперпользователи не проверяются.

    Значение читается из БД, а не из ``user.profile``: объект профиля мог быть
    загружен раньше (кэш related-объекта) и не отражать смену адреса. Это
    проверка безопасности, поэтому лишний запрос оправдан.
    """
    if user is None:
        return False
    if user.is_staff or user.is_superuser:
        return True
    return UserProfile.objects.filter(
        user_id=user.pk, email_verified_at__isnull=False,
    ).exists()


def needs_verification(user):
    """Нужно ли этому пользователю подтверждение адреса."""
    return bool(getattr(settings, 'EMAIL_VERIFICATION_REQUIRED', False)) and (
        not is_email_verified(user)
    )


def mark_email_verified(user):
    """Ставит отметку подтверждения. True — если что-то изменилось."""
    return bool(
        UserProfile.objects.filter(
            user_id=user.pk, email_verified_at__isnull=True,
        ).update(email_verified_at=timezone.now())
    )


def mark_email_unverified(user):
    """Снимает отметку подтверждения (адрес сменился).

    True — если отметка действительно была: повторный вызов не трогает базу.
    """
    return bool(
        UserProfile.objects.filter(
            user_id=user.pk, email_verified_at__isnull=False,
        ).update(email_verified_at=None)
    )


def activate(user):
    """Активирует аккаунт после подтверждения адреса."""
    if user.is_active:
        return False
    user.is_active = True
    user.save(update_fields=['is_active'])
    return True


def verification_mode(user=None):
    """Короткая сводка режима — для админки и команд."""
    required = bool(getattr(settings, 'EMAIL_VERIFICATION_REQUIRED', False))
    delivery = bool(getattr(settings, 'EMAIL_DELIVERY_CONFIGURED', False))
    return {
        'required': required,
        'delivery_configured': delivery,
        'subject_verified': is_email_verified(user) if user else None,
    }
