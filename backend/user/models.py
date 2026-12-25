# backend/user/models.py
from django.contrib.auth.models import User
from django.db import models
from django.conf import settings

from photochem_backend.core.currencies import CURRENCY_CHOICES, DEFAULT_CURRENCY
from photochem_backend.core.languages import LANGUAGE_CHOICES

def _default_timezone():
    """Дефолтный TZ берётся из settings.TIME_ZONE (env)."""
    return settings.TIME_ZONE

class UserProfile(models.Model):
    user = models.OneToOneField(
        User, 
        on_delete=models.CASCADE, 
        related_name='profile'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    timezone = models.CharField(
        'Часовой пояс',
        max_length=64,
        default=_default_timezone,
        help_text='IANA-идентификатор, например Europe/Moscow',
    )
    language = models.CharField(
        'Язык интерфейса',
        max_length=5,
        choices=LANGUAGE_CHOICES,
        default='ru',
        help_text='ru или en; управляет языком API-ошибок и писем',
    )
    currency = models.CharField(
        'Валюта',
        max_length=3,
        choices=CURRENCY_CHOICES,
        default=DEFAULT_CURRENCY,
        help_text='Только для отображения сумм; данные не конвертируются',
    )
    email_verified_at = models.DateTimeField(
        'Email подтверждён',
        null=True,
        blank=True,
        help_text='Пусто — адрес не подтверждён (при включённой проверке вход закрыт)',
    )

    def __str__(self):
        return f"{self.user.username}"


class UserActionToken(models.Model):
    """Одноразовый токен действия: подтверждение email или сброс пароля.

    В базе хранится только SHA-256-хеш: сырой токен существует лишь в письме
    (или в выводе management-команды) и не логируется. Токен одноразовый и с
    ограниченным сроком; новый токен того же назначения инвалидирует прежний
    (см. :mod:`user.tokens`).

    ``email`` — снимок адреса на момент выпуска: если пользователь сменит
    адрес, старая ссылка перестанет действовать.
    """

    PURPOSE_EMAIL_VERIFICATION = 'email_verification'
    PURPOSE_PASSWORD_RESET = 'password_reset'
    PURPOSE_CHOICES = [
        (PURPOSE_EMAIL_VERIFICATION, 'Подтверждение email'),
        (PURPOSE_PASSWORD_RESET, 'Сброс пароля'),
    ]

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='action_tokens',
    )
    purpose = models.CharField(
        'Назначение', max_length=32, choices=PURPOSE_CHOICES,
    )
    token_hash = models.CharField('Хеш токена', max_length=64, unique=True)
    email = models.EmailField('Email на момент выпуска', blank=True)
    created_at = models.DateTimeField('Создан', auto_now_add=True)
    expires_at = models.DateTimeField('Действителен до')
    used_at = models.DateTimeField('Использован', null=True, blank=True)

    class Meta:
        verbose_name = 'Токен действия'
        verbose_name_plural = 'Токены действий'
        ordering = ['-created_at']
        indexes = [
            models.Index(
                fields=['user', 'purpose', 'created_at'],
                name='user_action_token_lookup_idx',
            ),
        ]

    def __str__(self):
        return f"{self.user.username}: {self.get_purpose_display()}"

    @property
    def is_used(self):
        return self.used_at is not None



class UserTOTP(models.Model):
    """TOTP-секрет пользователя (второй фактор при входе).

    Секрет появляется при включении защиты и работает только после
    подтверждения кодом: пока ``confirmed_at`` пуст, вход второй фактор не
    спрашивает — иначе неотсканированный QR заблокировал бы аккаунт.

    ``last_used_step`` — номер последнего принятого 30-секундного шага:
    не даёт применить один и тот же код дважды (анти-реплей).
    """

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='totp',
    )
    secret = models.CharField('Секрет (base32)', max_length=64)
    confirmed_at = models.DateTimeField(
        'Подтверждён', null=True, blank=True,
        help_text='Пусто — секрет выдан, но кодом ещё не подтверждён',
    )
    last_used_step = models.BigIntegerField(
        'Последний принятый шаг', null=True, blank=True,
    )
    created_at = models.DateTimeField('Создан', auto_now_add=True)
    updated_at = models.DateTimeField('Обновлён', auto_now=True)

    class Meta:
        verbose_name = 'TOTP-устройство'
        verbose_name_plural = 'TOTP-устройства'

    def __str__(self):
        state = 'включён' if self.confirmed_at else 'не подтверждён'
        return f'{self.user.username} ({state})'


class TOTPRecoveryCode(models.Model):
    """Одноразовый резервный код на случай потери телефона.

    Как и у токенов действий, в базе только SHA-256-хеш: сырые коды
    показываются один раз при включении (или перегенерации).
    """

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='totp_recovery_codes',
    )
    code_hash = models.CharField('Хеш кода', max_length=64)
    used_at = models.DateTimeField('Использован', null=True, blank=True)
    created_at = models.DateTimeField('Создан', auto_now_add=True)

    class Meta:
        verbose_name = 'Резервный код TOTP'
        verbose_name_plural = 'Резервные коды TOTP'
        indexes = [
            models.Index(
                fields=['user', 'code_hash'],
                name='totp_recovery_lookup_idx',
            ),
        ]
