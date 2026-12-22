# backend/user/management/commands/purge_user_tokens.py
"""Удаление отработанных и просроченных токенов действий.

    python manage.py purge_user_tokens            # старше 7 дней
    python manage.py purge_user_tokens --days 30

Токены с истёкшим сроком и уже использованные не нужны, но занимают таблицу.
Можно повесить на Celery beat раз в сутки.
"""
from django.core.management.base import BaseCommand

from user.tokens import purge


class Command(BaseCommand):
    help = 'Удаляет использованные и просроченные токены подтверждения/сброса'

    def add_arguments(self, parser):
        parser.add_argument(
            '--days',
            type=int,
            default=7,
            help='Возраст, после которого токен можно удалять (по умолчанию 7)',
        )

    def handle(self, *args, **options):
        deleted = purge(days=options['days'])
        self.stdout.write(
            self.style.SUCCESS(f'Удалено токенов: {deleted}')
        )
