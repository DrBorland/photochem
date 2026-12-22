# backend/user/signals.py
import logging

from django.conf import settings
from django.contrib.auth.models import User
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import UserProfile
from .onboarding import queue_onboarding_emails
from .verification import mark_email_verified

logger = logging.getLogger(__name__)


@receiver(post_save, sender=User)
def create_or_update_user_profile(sender, instance, created, **kwargs):
    """Профиль, настройки уведомлений и онбординг нового аккаунта.

    Онбординг (welcome + уведомление администраторам) уходит сразу только для
    аккаунтов, готовых к работе: активных (админка, ``createsuperuser``) или
    когда подтверждение email выключено. При включённой проверке письма
    отправляются после успешной верификации (см. ``user/views.py``): иначе
    форма регистрации превращалась бы в рассылку на чужие адреса.
    """
    if not created:
        return

    try:
        profile = UserProfile.objects.create(user=instance)

        # Настройки уведомлений создаём здесь (модель user_profile уже есть).
        from notifications.models import NotificationSettings

        NotificationSettings.objects.get_or_create(user_profile=profile)

        if instance.is_active or not settings.EMAIL_VERIFICATION_REQUIRED:
            # Отметка подтверждения: если флаг включат позже, уже работающие
            # пользователи не потеряют вход.
            mark_email_verified(instance)
            queue_onboarding_emails(instance)
    except Exception as e:
        # Регистрация уже произошла, ломать её нельзя.
        logger.error(
            f"Failed to create profile/settings for {instance.username}: {e}"
        )
