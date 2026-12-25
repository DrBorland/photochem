# backend/user/management/commands/auth_status.py
"""Состояние входа: регистрация, подтверждение email, отправка почты.

Печатает ровно то, что нужно знать администратору self-hosted инстанса:
можно ли регистрироваться, требуется ли подтверждение и уходят ли письма.

    python manage.py auth_status
"""
from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.utils import timezone

from user.models import UserActionToken, UserTOTP


class Command(BaseCommand):
    help = 'Показывает режим регистрации, подтверждения email и отправки почты'

    def handle(self, *args, **options):
        def flag(value):
            return 'вкл' if value else 'выкл'

        self.stdout.write('Режим входа')
        self.stdout.write(
            f"  REGISTRATION_ENABLED          = {flag(settings.REGISTRATION_ENABLED)}"
        )
        self.stdout.write(
            f"  EMAIL_VERIFICATION_REQUIRED   = "
            f"{flag(settings.EMAIL_VERIFICATION_REQUIRED)}"
        )
        self.stdout.write(
            f"  EMAIL_BACKEND                 = {settings.EMAIL_BACKEND}"
        )
        self.stdout.write(
            f"  EMAIL_DELIVERY_CONFIGURED     = "
            f"{flag(settings.EMAIL_DELIVERY_CONFIGURED)}"
        )
        self.stdout.write(
            f"  EMAIL_VERIFICATION_TIMEOUT    = "
            f"{settings.EMAIL_VERIFICATION_TIMEOUT_HOURS} ч"
        )
        self.stdout.write(
            f"  PASSWORD_RESET_TIMEOUT        = "
            f"{settings.PASSWORD_RESET_TIMEOUT_HOURS} ч"
        )
        self.stdout.write(
            f"  TOTP_ENABLED                  = "
            f"{flag(getattr(settings, 'TOTP_ENABLED', True))}"
        )

        unverified = User.objects.filter(
            is_active=False, is_staff=False, profile__email_verified_at__isnull=True,
        ).count()
        active_tokens = UserActionToken.objects.filter(
            used_at__isnull=True, expires_at__gt=timezone.now(),
        ).count()
        with_totp = UserTOTP.objects.filter(
            confirmed_at__isnull=False,
        ).count()

        self.stdout.write('')
        self.stdout.write(f'Неподтверждённых аккаунтов: {unverified}')
        self.stdout.write(f'Действующих токенов: {active_tokens}')
        self.stdout.write(f'Аккаунтов с TOTP: {with_totp}')

        if settings.EMAIL_VERIFICATION_REQUIRED and not settings.EMAIL_DELIVERY_CONFIGURED:
            self.stdout.write(self.style.WARNING(
                'Проверка включена, но письма не уходят: подтверждайте '
                'аккаунты командой verify_user или в админке.'
            ))
        elif not settings.EMAIL_VERIFICATION_REQUIRED:
            self.stdout.write(
                'Подтверждение выключено: аккаунты активны сразу '
                '(email необязателен).'
            )
