# backend/user/management/commands/send_password_reset.py
"""Ссылка сброса пароля для пользователя (+ печать ссылки).

Работает и без SMTP: ссылка печатается в stdout, администратор передаёт её
пользователю. Это единственный способ восстановить доступ на инстансе,
где почта не настроена.

    python manage.py send_password_reset <логин|email>
"""
from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError

from user import tokens
from user.models import UserActionToken


class Command(BaseCommand):
    help = 'Выпускает ссылку сброса пароля и печатает её'

    def add_arguments(self, parser):
        parser.add_argument('identifier', help='Логин или email пользователя')

    def handle(self, *args, **options):
        identifier = options['identifier'].strip()
        user = (
            User.objects.filter(username=identifier).first()
            or User.objects.filter(email__iexact=identifier).first()
        )
        if user is None:
            raise CommandError(f'Пользователь «{identifier}» не найден')

        raw, link = tokens.issue_link(
            user, UserActionToken.PURPOSE_PASSWORD_RESET
        )
        email = user.email or 'email не указан'
        self.stdout.write(f'Пользователь: {user.username} ({email})')
        self.stdout.write(
            f'Ссылка ({tokens.ttl_hours("password_reset")} ч, одноразовая):'
        )
        self.stdout.write(self.style.SUCCESS(link))

        if settings.EMAIL_DELIVERY_CONFIGURED and user.email:
            from notifications.tasks import queue_auth_email

            queue_auth_email(user, raw, 'password_reset')
            self.stdout.write('Письмо поставлено в очередь Celery.')
        else:
            self.stdout.write(self.style.WARNING(
                'Письмо не отправлено (SMTP не настроен или email пуст): '
                'передайте ссылку пользователю вручную.'
            ))
