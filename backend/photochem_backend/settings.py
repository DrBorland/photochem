# backend\photochem_backend\settings.py
"""
Django settings for photochem_backend project.

"""

from os.path import join, dirname
import logging
import os
import sys
from django.core.management.utils import get_random_secret_key
from pathlib import Path
from dotenv import load_dotenv
from datetime import timedelta
from django.utils.translation import gettext_lazy as _

from photochem_backend.core.languages import DEFAULT_LANGUAGE, LANGUAGE_CHOICES
from photochem_backend.core.env import (
    email_delivery_configured,
    env_bool,
    env_int,
)

# Ранняя настройка логирования: этот модуль выполняется до того, как Django
# применит LOGGING (см. ниже), поэтому без basicConfig сообщения уровня INFO,
# выданные при импорте настроек, потерялись бы.
logging.basicConfig(
    level=logging.INFO,
    format='%(levelname)s %(name)s %(message)s',
)

logger = logging.getLogger(__name__)

# .env читаем до первого os.getenv: иначе переменные из него не применяются
# (load_dotenv не перекрывает уже прочитанное значение, а DEBUG читался выше —
# локальный DEBUG=True из .env просто игнорировался).
dotenv_path = join(dirname(__file__), '.env')
load_dotenv(dotenv_path)

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = os.getenv('DEBUG', 'False').lower() in ('true', '1', 'yes')

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

# Создаем папку для логов
LOG_DIR = os.path.join(BASE_DIR, 'logs')
os.makedirs(LOG_DIR, exist_ok=True)

APP_DOMAIN = os.getenv('APP_ADDRESS', '')
APP_PORT = os.getenv('APP_PORT', '')
PORT_SUFFIX = f":{APP_PORT}" if APP_PORT else ''

# Схема для ссылок в письмах.
# Дефолт: http при DEBUG, https в проде (TLS обычно терминируется
# на reverse-proxy перед контейнером). Переопределяется через APP_SCHEME.
APP_SCHEME = os.getenv('APP_SCHEME') or ('http' if DEBUG else 'https')

# Полный публичный URL для писем.
# Приоритет: явный SITE_URL из .env → сборка из APP_SCHEME + APP_ADDRESS + APP_PORT.
SITE_URL = os.getenv('SITE_URL', '').rstrip('/')
if not SITE_URL:
    if APP_DOMAIN:
        SITE_URL = f"{APP_SCHEME}://{APP_DOMAIN}{PORT_SUFFIX}"
    else:
        SITE_URL = f"{APP_SCHEME}://localhost{PORT_SUFFIX}"

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.getenv('JWT_SECRET')
if not SECRET_KEY:
    SECRET_KEY = get_random_secret_key()
    logger.warning(
        "JWT_SECRET not found in environment. Generated a new SECRET_KEY. "
        "Sessions will be lost on restart!"
    )

ALLOWED_HOSTS = ["localhost", "127.0.0.1", APP_DOMAIN]
CSRF_TRUSTED_ORIGINS = [
    'http://127.0.0.1:8000',
    'http://localhost:8000',
    f"http://{APP_DOMAIN}{PORT_SUFFIX}",
    f"https://{APP_DOMAIN}{PORT_SUFFIX}"
]

CORS_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    f"http://{APP_DOMAIN}{PORT_SUFFIX}",
    f"https://{APP_DOMAIN}{PORT_SUFFIX}"
]

CORS_ALLOW_HEADERS = [
    'accept',
    'accept-encoding',
    'authorization',
    'content-type',
    'dnt',
    'origin',
    'user-agent',
    'x-csrftoken',
    'x-requested-with',
]

# Application definition

INSTALLED_APPS = [
    'jazzmin',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'corsheaders',
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'rest_framework.authtoken',
    'devchart',
    'scans',
    'user',
    'materials',
    'knowledge',
    # gear оставлен только для истории миграций (модели перенесены в knowledge).
    'gear',
    'notifications',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.locale.LocaleMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'photochem_backend.core.middleware.UserLanguageMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'photochem_backend.core.middleware.RequestLoggingMiddleware',
]

REST_FRAMEWORK = {
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'photochem_backend.core.authentication.LanguageAwareJWTAuthentication',
    ],
    # Базовые лимиты частоты: анонимные запросы считаются с одного IP,
    # авторизованные — по пользователю. Точечные лимиты (login, register)
    # включаются на конкретных вьюхах через ScopedRateThrottle и заменяют
    # базовые (DRF не суммирует throttle_classes вьюхи и defaults).
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': '60/hour',
        # 1000/сутки — мало для SPA: одна сессия с фильтрами и пагинацией
        # съедает лимит, и все запросы начинают отвечать 429.
        'user': '10000/day',
        'login': '5/min',
        'register': '10/hour',
        # Подтверждение email и сброс пароля: письмо или переход по ссылке
        # стоят дороже обычного запроса, поэтому лимиты отдельные.
        'verify': '20/hour',
        'resend': '10/hour',
        'password_reset': '10/hour',
        # Второй шаг входа: код из аутентификатора короткий, перебор
        # должен быть невыгоден (дополнительно есть лимит на пользователя
        # в user/rate_limits.py).
        'totp': '5/min',
    },
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=10),
    "REFRESH_TOKEN_LIFETIME": timedelta(hours=8),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": False,
    "UPDATE_LAST_LOGIN": False,

    "ALGORITHM": "HS256",

    "VERIFYING_KEY": "",
    "AUDIENCE": None,
    "ISSUER": None,
    "JSON_ENCODER": None,
    "JWK_URL": None,
    "LEEWAY": 0,

    "AUTH_HEADER_TYPES": ("Bearer",),
    "AUTH_HEADER_NAME": "HTTP_AUTHORIZATION",
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
    "USER_AUTHENTICATION_RULE": "rest_framework_simplejwt.authentication.default_user_authentication_rule",

    "AUTH_TOKEN_CLASSES": ("rest_framework_simplejwt.tokens.AccessToken",),
    "TOKEN_TYPE_CLAIM": "token_type",
    "TOKEN_USER_CLASS": "rest_framework_simplejwt.models.TokenUser",

    "JTI_CLAIM": "jti",

    "SLIDING_TOKEN_REFRESH_EXP_CLAIM": "refresh_exp",
    "SLIDING_TOKEN_LIFETIME": timedelta(minutes=5),
    "SLIDING_TOKEN_REFRESH_LIFETIME": timedelta(days=1),

    "TOKEN_OBTAIN_SERIALIZER": "rest_framework_simplejwt.serializers.TokenObtainPairSerializer",
    "TOKEN_REFRESH_SERIALIZER": "rest_framework_simplejwt.serializers.TokenRefreshSerializer",
    "TOKEN_VERIFY_SERIALIZER": "rest_framework_simplejwt.serializers.TokenVerifySerializer",
    "TOKEN_BLACKLIST_SERIALIZER": "rest_framework_simplejwt.serializers.TokenBlacklistSerializer",
    "SLIDING_TOKEN_OBTAIN_SERIALIZER": "rest_framework_simplejwt.serializers.TokenObtainSlidingSerializer",
    "SLIDING_TOKEN_REFRESH_SERIALIZER": "rest_framework_simplejwt.serializers.TokenRefreshSlidingSerializer",
}

ROOT_URLCONF = 'photochem_backend.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'photochem_backend.wsgi.application'


# Database
# https://docs.djangoproject.com/en/5.1/ref/settings/#databases

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': f"{os.getenv('DB_NAME')}",
        'USER': f"{os.getenv('DB_USER')}",
        'PASSWORD': f"{os.getenv('DB_PASSWORD')}",
        'HOST': f"{os.getenv('DB_HOST')}",
        'PORT': f"{os.getenv('DB_PORT')}",
    }
}

# Password validation
# https://docs.djangoproject.com/en/5.1/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

JAZZMIN_SETTINGS = {
    "site_title": _("Администрирование"),  # Заголовок админки
    "site_header": _("Администрирование приложения"),  # Заголовок на странице входа
    "site_brand": _("Администрирование"),  # Логотип в шапке
    "welcome_sign": _("Администрирование"),  # Приветствие
    "show_sidebar": True,  # Показывать боковое меню
    "navigation_expanded": True,  # Развернутые подменю по умолчанию
    "theme": "darkly",  # Темная тема (можно "default", "flatly", "cosmo" и др.)
}

JAZZMIN_UI_TWEAKS = {
    "related_modal_active": True,  # Включить модальные окна для связанных моделей
    # "theme": "darkly",  # Темная тема (можно "light")
    "navbar_small_text": True,  # Уменьшить текст в навбаре
    "footer_small_text": True,  # Уменьшить текст в футере
    "body_small_text": False,  # Не уменьшать основной текст
    "brand_small_text": False,  # Не уменьшать логотип
    "sidebar_nav_small_text": True,  # Уменьшить текст в сайдбаре
    "sidebar_disable_expand": False,  # Разрешить раскрытие сайдбара
    "sidebar_nav_child_indent": True,  # Отступы для вложенных пунктов меню
    "sidebar_nav_compact_style": False,  # Компактный стиль сайдбара
    "sidebar_nav_legacy_style": False,  # Классический стиль (без анимации)
    "sidebar_nav_flat_style": False,  # Плоский стиль (без отступов)
}

# Redis settings
REDIS_URL = os.environ.get('REDIS_URL') or 'redis://localhost:6379/0'

CACHES = {
    'default': {
        'BACKEND': 'django_redis.cache.RedisCache',
        'LOCATION': REDIS_URL,
        'OPTIONS': {
            'CLIENT_CLASS': 'django_redis.client.DefaultClient',
            'IGNORE_EXCEPTIONS': True,
            'SOCKET_CONNECT_TIMEOUT': 5,  # seconds
            'SOCKET_TIMEOUT': 5,  # seconds
        },
        'KEY_PREFIX': 'photochem_'
    }
}

# Тесты не должны трогать боевой Redis: счётчики лимитов DRF живут в кэше, а у
# тестовых пользователей те же pk, что и у настоящих, — прогон тестов выбирал
# дневной лимит реального аккаунта, и приложение начинало отвечать 429.
if 'test' in sys.argv:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        }
    }

# ============================================================
# Email (SMTP)
# ============================================================
# По умолчанию — console backend: письма печатаются в stdout,
# что удобно для локальной разработки без SMTP.
# В проде переопределяется через .env: EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_BACKEND = os.getenv(
    'EMAIL_BACKEND',
    'django.core.mail.backends.console.EmailBackend'
)
EMAIL_HOST = os.getenv('EMAIL_HOST', 'localhost')
EMAIL_PORT = int(os.getenv('EMAIL_PORT') or '25')
EMAIL_HOST_USER = os.getenv('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = os.getenv('EMAIL_HOST_PASSWORD', '')
EMAIL_USE_TLS = os.getenv('EMAIL_USE_TLS', 'False').lower() in ('true', '1', 'yes')
EMAIL_USE_SSL = os.getenv('EMAIL_USE_SSL', 'False').lower() in ('true', '1', 'yes')
EMAIL_TIMEOUT = int(os.getenv('EMAIL_TIMEOUT') or '10')

DEFAULT_FROM_EMAIL = os.getenv('DEFAULT_FROM_EMAIL', 'photochem@localhost')

# Адрес(а) администратора, которому уходят уведомления.
# Несколько адресов — через запятую, разбиваем в список.
ADMIN_EMAIL = [
    e.strip()
    for e in os.getenv('ADMIN_EMAIL', '').split(',')
    if e.strip()
]

# ============================================================
# Регистрация, подтверждение email, сброс пароля
# ============================================================
# Оба флага по умолчанию сохраняют прежнее поведение:
#   * регистрация открыта;
#   * аккаунт активен сразу, email не обязателен.
# Включение подтверждения email — осознанное действие администратора
# инстанса, а не следствие настройки SMTP: иначе после обновления
# приложения вход новым пользователям мог бы закрыться неожиданно.
REGISTRATION_ENABLED = env_bool('REGISTRATION_ENABLED', True)
EMAIL_VERIFICATION_REQUIRED = env_bool('EMAIL_VERIFICATION_REQUIRED', False)
EMAIL_VERIFICATION_TIMEOUT_HOURS = env_int(
    'EMAIL_VERIFICATION_TIMEOUT_HOURS', 48
)
PASSWORD_RESET_TIMEOUT_HOURS = env_int('PASSWORD_RESET_TIMEOUT_HOURS', 2)


# ============================================================
# Двухфакторная защита (TOTP)
# ============================================================
# Глобальный выключатель. По умолчанию включена: пользователь сам решает,
# включать ли её в профиле. False — раздел скрыт, вход только по паролю
# (сохранённые секреты не удаляются: вернули True — всё работает как было).
TOTP_ENABLED = env_bool('TOTP_ENABLED', True)
# Имя приложения-аутентификатора в QR (видно в списке кодов).
TOTP_ISSUER = os.getenv('TOTP_ISSUER', 'Photochem')



# Уходит ли почта наружу (только SMTP). Используется для подсказки в админке
# и в management-командах: при console-бэкенде письмо с подтверждением можно
# не ждать, а напечатать ссылку и передать её вручную.
EMAIL_DELIVERY_CONFIGURED = email_delivery_configured(EMAIL_BACKEND)

if EMAIL_VERIFICATION_REQUIRED and not EMAIL_DELIVERY_CONFIGURED:
    logger.warning(
        'EMAIL_VERIFICATION_REQUIRED=True, но EMAIL_BACKEND=%s пишет письма '
        'локально: пользователи не получат ссылку подтверждения. '
        'Активируйте их вручную (manage.py verify_user) или настройте SMTP.',
        EMAIL_BACKEND,
    )


# Для тяжелых операций - настройки кеширования
CACHE_TTL = 60 * 15  # 15 минут по умолчанию

# Сессии в Redis
SESSION_ENGINE = 'django.contrib.sessions.backends.cache'
SESSION_CACHE_ALIAS = 'default'

# Общая сессия браузера для приложения и /admin/ (см. core/authentication.py).
# Cookie сессии и CSRF: за HTTPS-прокси включите True в .env
# (DJANGO_SESSION_COOKIE_SECURE / DJANGO_CSRF_COOKIE_SECURE), по умолчанию
# False — работает и по http на локальном/тестовом контуре.
SESSION_COOKIE_SECURE = env_bool('DJANGO_SESSION_COOKIE_SECURE', False)
CSRF_COOKIE_SECURE = env_bool('DJANGO_CSRF_COOKIE_SECURE', False)

# Internationalization
# https://docs.djangoproject.com/en/5.1/topics/i18n/

LANGUAGE_CODE = DEFAULT_LANGUAGE

# Подписи языков переводим лениво: их показывает админка/выбор языка.
LANGUAGES = [(code, _(label)) for code, label in LANGUAGE_CHOICES]

# .po/.mo для переводов API-ошибок и писем.
# .mo не коммитим: собираются в образе (compilemessages) либо
# backend/tools/compile_po.py для локальной разработки на Windows.
LOCALE_PATHS = [BASE_DIR / 'locale']

TIME_ZONE = os.getenv('TIME_ZONE') or 'UTC'

USE_I18N = True

USE_TZ = True

# ЛОГИРОВАНИЕ
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'verbose': {
            'format': '{levelname} {asctime} {module} {process:d} {thread:d} {message}',
            'style': '{',
        },
        'simple': {
            'format': '{levelname} {asctime} {module} {message}',
            'style': '{',
        },
    },
    'handlers': {
        # Основной файл логов - INFO и выше
        'file': {
            'level': 'INFO',
            'class': 'logging.handlers.RotatingFileHandler',
            'filename': os.path.join(LOG_DIR, 'django.log'),
            'maxBytes': 1024 * 1024 * 5,  # 5 MB
            'backupCount': 5,
            'formatter': 'verbose',
        },
        # Файл для отладочных сообщений - DEBUG и выше
        'file_debug': {
            'level': 'DEBUG',  # ← ВАЖНО: уровень DEBUG
            'class': 'logging.handlers.RotatingFileHandler',
            'filename': os.path.join(LOG_DIR, 'debug.log'),
            'maxBytes': 1024 * 1024 * 5,  # 5 MB
            'backupCount': 5,
            'formatter': 'verbose',
        },
        # Файл только для ошибок - ERROR и выше
        'file_errors': {
            'level': 'ERROR',
            'class': 'logging.handlers.RotatingFileHandler',
            'filename': os.path.join(LOG_DIR, 'errors.log'),
            'maxBytes': 1024 * 1024 * 5,  # 5 MB
            'backupCount': 5,
            'formatter': 'verbose',
        },
        # Консоль - зависит от DEBUG режима
        'console': {
            'level': 'DEBUG' if DEBUG else 'INFO',
            'class': 'logging.StreamHandler',
            'formatter': 'simple',
        },
    },
    'loggers': {
        # Корневой логгер - ловит все необработанные логи
        '': {
            'handlers': ['console', 'file'],
            'level': 'INFO',
            'propagate': True,
        },
        # Django системные логи
        'django': {
            'handlers': ['console', 'file'],
            'level': 'INFO',
            'propagate': False,
        },
        # Логи запросов Django (ошибки 4xx, 5xx)
        'django.request': {
            'handlers': ['file_errors', 'console'],
            'level': 'ERROR',
            'propagate': False,
        },
        # SQL запросы - только предупреждения (чтобы не засорять логи)
        'django.db.backends': {
            'handlers': ['console'],
            'level': 'WARNING',
            'propagate': False,
        },
        # DRF логи
        'rest_framework': {
            'handlers': ['console', 'file'],
            'level': 'DEBUG' if DEBUG else 'INFO',
            'propagate': False,
        },
        # ВАЖНО: для твоих приложений добавляем file_debug handler
        'user': {
            'handlers': ['console', 'file', 'file_debug'],  # ← добавил file_debug
            'level': 'DEBUG' if DEBUG else 'INFO',
            'propagate': False,
        },
        'materials': {
            'handlers': ['console', 'file', 'file_debug'],  # ← добавил file_debug
            'level': 'DEBUG' if DEBUG else 'INFO',
            'propagate': False,
        },
        'gear': {
            'handlers': ['console', 'file', 'file_debug'],
            'level': 'DEBUG' if DEBUG else 'INFO',
            'propagate': False,
        },
        'scans': {
            'handlers': ['console', 'file', 'file_debug'],  # ← добавил file_debug
            'level': 'DEBUG' if DEBUG else 'INFO',
            'propagate': False,
        },
        'devchart': {
            'handlers': ['console', 'file', 'file_debug'],  # ← добавил file_debug
            'level': 'DEBUG' if DEBUG else 'INFO',
            'propagate': False,
        },
        # Celery логи
        'celery': {
            'handlers': ['console', 'file'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}
# Для Celery 
CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = REDIS_URL
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = TIME_ZONE

CELERY_BEAT_SCHEDULE = {
    # Every 15 minutes; check_digests sends once per day/week on the first
    # run at or after the user's configured local time. This avoids missing
    # the digest when beat starts after the target time or drifts slightly.
    'check-digests': {
        'task': 'notifications.tasks.check_digests',
        'schedule': 900.0,
    },
}

# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/5.1/howto/static-files/

STATIC_URL = '/statics/'
STATIC_ROOT = os.path.join(BASE_DIR, 'statics')

# Default primary key field type
# https://docs.djangoproject.com/en/5.1/ref/settings/#default-auto-field

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


# Проверим подключение при старте Django
try:
    import redis
    r = redis.from_url(REDIS_URL)
    r.ping()
    logger.info("[settings] Redis connection OK")
except Exception as e:
    logger.warning(f"[settings] Redis connection failed: {e}")