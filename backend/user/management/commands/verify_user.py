# backend/user/management/commands/verify_user.py
"""Ручное подтверждение адреса — активация без письма.

Нужно на инстансах без SMTP: администратор подтверждает аккаунт сам.

    python manage.py verify_user <логин|email> [--no-email]
"""
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError

from user.onboarding import queue_onboarding_emails
from user.verification import activate, is_email_verified, mark_email_verified


class Command(BaseCommand):
    help = 'Подтверждает email и активирует аккаунт (ручная активация)'

    def add_arguments(self, parser):
        parser.add_argument('identifier', help='Логин или email пользователя')
        parser.add_argument(
            '--no-email',
            action='store_true',
            help='Не отправлять welcome-письмо и уведомление администраторам',
        )

    def handle(self, *args, **options):
        identifier = options['identifier'].strip()
        user = (
            User.objects.filter(username=identifier).first()
            or User.objects.filter(email__iexact=identifier).first()
        )
        if user is None:
            raise CommandError(f'Пользователь «{identifier}» не найден')

        if is_email_verified(user) and user.is_active:
            self.stdout.write(f'Уже подтверждён и активен: {user.username}')
            return

        mark_email_verified(user)
        activate(user)
        if not options['no_email']:
            queue_onboarding_emails(user)

        email = user.email or 'email не указан'
        self.stdout.write(
            self.style.SUCCESS(f'Подтверждён: {user.username} ({email})')
        )
