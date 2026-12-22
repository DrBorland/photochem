# backend\devchart\models.py
from django.db import models
from django.contrib.auth.models import User
from photochem_backend.core.dilution_utils import normalize_dilution


class UserRecipe(models.Model):
    """Пользовательский рецепт проявки."""

    PROCESS_TYPE_CHOICES = [
        ('bw', 'Ч/Б'),
        ('bw_reversal', 'Ч/Б обращаемый'),
        ('e6', 'E-6 (Слайд)'),
        ('c41', 'C-41 (Негатив)'),
    ]

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='recipes',
        verbose_name='Пользователь',
    )

    # Что проявляем
    name = models.CharField('Название рецепта', max_length=100,
                            help_text="Например: HP5+ в D-76 1:1")
    film_name = models.CharField('Плёнка', max_length=100)
    developer_name = models.CharField('Проявитель', max_length=100)
    dilution = models.CharField('Разбавление', max_length=50, blank=True)
    iso = models.CharField('ISO', max_length=20, blank=True)

    # Push/pull: на каком EI снимали и на сколько стопов это отличается от
    # номинального ISO. Без этого в архиве непонятно, почему время отличается
    # от табличного (приходилось дублировать рецепт и править время руками).
    shot_iso = models.PositiveIntegerField(
        'EI съёмки',
        blank=True,
        null=True,
        help_text='Экспонировали на этом EI: 1600 при ISO 800 — это push +1',
    )
    push_stops = models.SmallIntegerField(
        'Push/pull, стопов',
        blank=True,
        null=True,
        help_text='Положительное число — push (недодержка), отрицательное — pull',
    )

    # Параметры проявки
    process_type = models.CharField(
        'Тип процесса', max_length=20,
        choices=PROCESS_TYPE_CHOICES, default='bw',
    )
    time_135 = models.CharField('Время 135', max_length=20, blank=True)
    time_120 = models.CharField('Время 120', max_length=20, blank=True)
    time_sheet = models.CharField('Время лист', max_length=20, blank=True)
    temp_c = models.IntegerField('Температура', blank=True, null=True)

    notes = models.TextField('Заметки', blank=True)

    created_at = models.DateTimeField('Дата создания', auto_now_add=True)
    updated_at = models.DateTimeField('Дата обновления', auto_now=True)

    class Meta:
        verbose_name = 'Пользовательский рецепт'
        verbose_name_plural = 'Пользовательские рецепты'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.name} ({self.user.username})"

    def save(self, *args, **kwargs):
        self.dilution = normalize_dilution(self.dilution)
        super().save(*args, **kwargs)


class TimerPreset(models.Model):
    """Настройки таймера проявки.

    Один рецепт — один пресет (OneToOne). Также может существовать
    независимо от рецепта (standalone-пресет для разовой проявки).
    """

    PROCESS_TYPE_CHOICES = UserRecipe.PROCESS_TYPE_CHOICES

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='timer_presets',
        verbose_name='Пользователь',
    )
    recipe = models.OneToOneField(
        UserRecipe,
        on_delete=models.CASCADE,
        related_name='timer_preset',
        null=True,
        blank=True,
        verbose_name='Рецепт',
        help_text='Если пусто — личный пресет без привязки к рецепту',
    )
    name = models.CharField('Название', max_length=100)

    process_type = models.CharField(
        'Тип процесса', max_length=20,
        choices=PROCESS_TYPE_CHOICES, default='bw',
    )
    stages = models.JSONField('Этапы')
    auto_advance = models.BooleanField('Автопереход', default=False)
    advance_delay = models.IntegerField('Задержка автоперехода', default=5)

    created_at = models.DateTimeField('Дата создания', auto_now_add=True)
    updated_at = models.DateTimeField('Дата обновления', auto_now=True)

    class Meta:
        verbose_name = 'Пресет таймера'
        verbose_name_plural = 'Пресеты таймера'
        ordering = ['-updated_at']

    def __str__(self):
        if self.recipe:
            return f"{self.name} (рецепт: {self.recipe.name})"
        return f"{self.name} (личный)"