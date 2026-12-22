import logging
import os
import sys

from django.apps import AppConfig

logger = logging.getLogger(__name__)


def _is_web_server() -> bool:
    """True, если процесс — веб-сервер: gunicorn/uwsgi/daphne/runserver."""
    if not sys.argv:
        return False
    prog = os.path.basename(sys.argv[0])
    if prog in ('gunicorn', 'uwsgi', 'daphne'):
        return True
    if prog == 'manage.py' and len(sys.argv) > 1 and sys.argv[1] == 'runserver':
        return True
    return False


class NotificationsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'notifications'

    def ready(self):
        import notifications.signals

        # Отправляем уведомление о старте только из веб-сервера,
        # не из migrate/shell/test/celery.
        if not _is_web_server():
            return

        try:
            from django.core.cache import cache
            from photochem_backend import celery_app

            # cache.add атомарно ставит ключ, только если его ещё нет.
            # Защищает от N-кратной отправки при нескольких gunicorn-воркерах.
            # TTL 120 секунд: при рестарте контейнера через >2 минуты
            # уведомление снова уйдёт — это корректно (это новый старт).
            if not cache.add('startup_notified', 1, timeout=120):
                return

            celery_app.send_task(
                'notifications.tasks.send_startup_notification_task',
                countdown=5,
            )
            logger.info('[notifications] startup notification task queued')
        except Exception as e:
            # Не валим Django, если Redis/Celery недоступны на старте.
            logger.warning(
                f'[notifications] startup notification skipped: {e}',
                exc_info=True,
            )