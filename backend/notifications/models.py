# backend\notifications\models.py
from django.db import models
from user.models import UserProfile


class NotificationSettings(models.Model):
    """Настройки уведомлений пользователя.

    Все уведомления ВЫКЛЮЧЕНЫ по умолчанию. Пользователь включает
    только то, что ему нужно, через /profile.
    """
    user_profile = models.OneToOneField(
        UserProfile,
        on_delete=models.CASCADE,
        related_name='notification_settings',
    )

    # --- Общие ---
    enable_all_notifications = models.BooleanField(
        'Все уведомления', default=False,
        help_text='Мастер-переключатель: пока выключен, письма не отправляются',
    )

    # --- Транзакционные события ---
    notify_film_spent = models.BooleanField(
        'Списание плёнок', default=False,
        help_text='Уведомлять о списании плёнок',
    )
    notify_chemical_spent = models.BooleanField(
        'Списание химикатов', default=False,
        help_text='Уведомлять о списании химикатов',
    )

    # --- Общий дайджест запаса ---
    DIGEST_FREQUENCY_CHOICES = [
        ('daily', 'Ежедневно'),
        ('weekly', 'Еженедельно'),
    ]

    WEEKDAY_CHOICES = [
        (0, 'Понедельник'),
        (1, 'Вторник'),
        (2, 'Среда'),
        (3, 'Четверг'),
        (4, 'Пятница'),
        (5, 'Суббота'),
        (6, 'Воскресенье'),
    ]

    digest_enabled = models.BooleanField(
        'Дайджест запаса', default=False,
        help_text='Одно письмо со сводкой по плёнкам и химикатам',
    )
    digest_frequency = models.CharField(
        'Частота дайджеста',
        max_length=10,
        choices=DIGEST_FREQUENCY_CHOICES,
        default='weekly',
    )
    digest_time = models.TimeField(
        'Время дайджеста',
        default='10:00',
        help_text='Локальное время пользователя',
    )
    digest_weekday = models.IntegerField(
        'День недели',
        choices=WEEKDAY_CHOICES,
        default=0,
        help_text='Используется только для еженедельного дайджеста',
    )
    digest_include_films = models.BooleanField(
        'Раздел «Плёнки»', default=True,
    )
    digest_include_chemicals = models.BooleanField(
        'Раздел «Химикаты»', default=True,
    )
    digest_include_value = models.BooleanField(
        'Стоимость запаса', default=True,
    )
    digest_include_attention = models.BooleanField(
        'Блок «Требует внимания»', default=True,
    )
    digest_last_sent_at = models.DateTimeField(
        'Последняя отправка дайджеста',
        null=True,
        blank=True,
    )

    # --- Системные ---
    notify_new_users = models.BooleanField(
        'Новые пользователи', default=False,
        help_text='Уведомлять о регистрации новых пользователей',
    )
    notify_startup = models.BooleanField(
        'Запуск приложения', default=False,
        help_text='Уведомлять о запуске/перезапуске приложения',
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Настройка уведомлений'
        verbose_name_plural = 'Настройки уведомлений'

    def __str__(self):
        return f"Настройки уведомлений для {self.user_profile.user.username}"