# backend/user/management/commands/totp_reset.py
"""Сброс двухфакторной защиты (TOTP) для пользователя.

Нужен, когда телефон с аутентификатором потерян, а резервные коды тоже:
администратор снимает второй фактор, дальше вход снова только по паролю.

    python manage.py totp_reset <логин|email>
"""
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError

from user import totp


class Command(BaseCommand):
    help = 'Сбрасывает TOTP: вход снова только по паролю'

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

        if totp.get_device(user) is None:
            self.stdout.write(f'TOTP не настроен: {user.username}')
            return

        totp.disable(user)
        self.stdout.write(
            self.style.SUCCESS(
                f'TOTP сброшен: {user.username} (вход только по паролю)'
            )
        )
