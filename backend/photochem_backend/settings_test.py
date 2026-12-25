# backend\photochem_backend\settings_test.py
"""Настройки для локального запуска тестов.

Основные настройки используют PostgreSQL и Redis. В тестах нам не нужны
внешние сервисы: SQLite in-memory + LocMemCache + locmem email backend.
Для CI/проверки на PostgreSQL этот модуль можно заменить своим settings.
"""
from .settings import *  # noqa: F401,F403

# Тесты не должны зависеть от локального .env: DEBUG=True меняет обработку
# ошибок и SQL-логирование, и прогон отличался бы от CI. В CI .env нет, поэтому
# фиксируем значение явно.
DEBUG = False

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}

CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
    }
}

EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
# Тот же backend, что выше: письма не уходят наружу. Фиксируем явно, чтобы
# локальный .env с SMTP не влиял на проверки команд и админки.
EMAIL_DELIVERY_CONFIGURED = False
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
CELERY_TASK_ALWAYS_EAGER = True

# Троттлинг в тестах по умолчанию выключен: LocMemCache живёт весь прогон,
# поэтому счётчики лимитов копились бы между тестами и делали их порядко-
# зависимыми. rate=None → DRF не ограничивает. Тесты лимитов включают нужный
# скоуп сами (patch.dict на ScopedRateThrottle.THROTTLE_RATES).
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    'DEFAULT_THROTTLE_RATES': {
        'anon': None,
        'user': None,
        'login': None,
        'register': None,
        # Новые скоупы тоже нужно объявить: ScopedRateThrottle падает с
        # ImproperlyConfigured, если скоупа нет в словаре.
        'verify': None,
        'resend': None,
        'password_reset': None,
        # Второй шаг входа (код из аутентификатора).
        'totp': None,
    },
}
