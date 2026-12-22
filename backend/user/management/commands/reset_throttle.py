# backend/user/management/commands/reset_throttle.py
"""Сброс счётчиков частоты запросов DRF.

Лимиты DRF хранятся в кэше: ``throttle_user_<pk>`` и ``throttle_anon_<ip>``.
Если дневной лимит выбран, **все** запросы API отвечают 429, и приложение
выглядит «сломанным» — данные перестают приходить, хотя сервер жив.

Команда удаляет только счётчики лимитов, остальной кэш не трогает::

    python manage.py reset_throttle
"""
from django.core.cache import cache
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = 'Сбрасывает счётчики лимитов DRF (throttle_*) в кэше'

    def handle(self, *args, **options):
        client = getattr(cache, 'client', None)

        # Не redis-бэкенд (например, LocMemCache под тестами) — ключи не
        # перечислить, поэтому чистим кэш целиком.
        if client is None:
            cache.clear()
            self.stdout.write('Кэш очищен целиком (бэкенд без перечисления ключей)')
            return

        # django_redis: работаем с «сырым» redis-клиентом — только у него есть
        # scan_iter. Префикс ключей (photochem_:1:) в шаблон не входит.
        raw = client.get_client(write=True) if hasattr(client, 'get_client') else client

        deleted = 0
        for key in raw.scan_iter(match='*throttle_*', count=500):
            raw.delete(key)
            deleted += 1

        self.stdout.write(f'Удалено счётчиков лимитов: {deleted}')
