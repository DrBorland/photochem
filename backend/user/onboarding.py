# backend/user/onboarding.py
"""Письма, которые уходят один раз — когда аккаунт готов к работе.

Приветственное письмо и уведомление администраторам отправляются **после**
подтверждения адреса: иначе форма регистрации превращается в инструмент
рассылки на любые введённые адреса.
"""

from django.db import transaction

from photochem_backend.core.logger import get_logger

logger = get_logger(__name__)


def queue_onboarding_emails(user):
    """Ставит welcome и админское уведомление в очередь после коммита.

    Welcome уходит только при заполненном email (письмо просто некуда
    отправить); администраторам уведомление приходит и без него.
    """

    def _send():
        try:
            from notifications.tasks import (
                notify_new_user_task,
                send_welcome_email_task,
            )

            notify_new_user_task.delay(user.id)
            if user.email:
                send_welcome_email_task.delay(user.id)
            logger.info(f"Onboarding emails queued for {user.username}")
        except Exception as e:
            logger.error(
                f"Failed to queue onboarding emails for {user.username}: {e}"
            )

    transaction.on_commit(_send)
