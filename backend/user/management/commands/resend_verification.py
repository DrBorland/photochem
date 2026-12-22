# backend/user/management/commands/resend_verification.py
"""Повторное письмо о подтверждении адреса + печать ссылки.

Ссылка печатается всегда: при console-бэкенде (SMTP не настроен) письмо
никуда не уходит, и администратор передаёт ссылку вручную.

    python manage.py resend_verification <логин|email>
"""
from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError

from user import tokens
from user.models import UserActionToken
from user.verification import is_email_verified


class Command(BaseCommand):
    help = 'Выпускает новую ссылку подтверждения email и печатает её'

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
        if is_email_verified(user):
            self.stdout.write(f'Адрес уже подтверждён: {user.username}')
            return
        if not user.email:
            raise CommandError(
                f'У пользователя {user.username} не указан email: '
                f'ссылка подтверждения не нужна — активируйте командой '
                f'verify_user.'
            )

        raw, link = tokens.issue_link(
            user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )
        self.stdout.write(f'Пользователь: {user.username} <{user.email}>')
        self.stdout.write(f'Ссылка ({tokens.ttl_hours("email_verification")} ч, '
                          f'одноразовая):')
        self.stdout.write(self.style.SUCCESS(link))

        if settings.EMAIL_DELIVERY_CONFIGURED:
            from notifications.tasks import queue_auth_email

            queue_auth_email(user, raw, 'email_verification')
            self.stdout.write('Письмо поставлено в очередь Celery.')
        else:
            self.stdout.write(self.style.WARNING(
                'SMTP не настроен: письмо уйдёт только в лог. '
                'Передайте ссылку пользователю вручную.'
            ))
