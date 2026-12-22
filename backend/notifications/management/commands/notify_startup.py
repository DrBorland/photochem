# backend\notifications\management\commands\notify_startup.py
from django.core.management.base import BaseCommand
from notifications.services import EmailNotificationService


class Command(BaseCommand):
    help = 'Отправляет уведомление о запуске приложения администраторам по email'

    def add_arguments(self, parser):
        parser.add_argument(
            '--subject',
            type=str,
            default='[Photochem] Уведомление',
            help='Тема письма',
        )
        parser.add_argument(
            '--message',
            type=str,
            help='Текст письма (если не указан — стандартное сообщение о запуске)',
        )

    def handle(self, *args, **options):
        subject = options['subject']
        message = options.get('message')

        if message:
            sent = EmailNotificationService.notify_admins(
                subject=subject,
                body=message,
                check_settings=False,  # ручной триггер — не проверяем настройки
            )
        else:
            sent = EmailNotificationService.send_startup_notification()

        status = 'отправлено' if sent else 'не отправлено (нет получателей)'
        self.stdout.write(self.style.SUCCESS(f'Уведомление {status}'))