# backend/knowledge/models.py
"""База знаний: личные карточки камер, объективов, проявителей, плёнок и лабораторий.

Справочники «мягкие»: в сканах и рецептах названия остаются текстом, FK нет.
Список раздела собирается объединением истории (сканы, рецепты, запасы) и
сохранённых карточек; сопоставление — по нормализованному ``name_key``.
"""
from django.contrib.auth.models import User
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from photochem_backend.core.photo_formats import FORMAT_CHOICES


def normalize_knowledge_name(value):
    """Ключ сравнения названий: регистр и лишние пробелы не важны."""
    return ' '.join((value or '').split()).casefold()


class KnowledgeItemBase(models.Model):
    """Общие поля карточки базы знаний."""

    RATING_VALIDATORS = [MinValueValidator(1), MaxValueValidator(5)]

    name = models.CharField('Название', max_length=100)
    name_key = models.CharField(max_length=100, editable=False)
    notes = models.TextField('Заметки', blank=True)
    rating = models.PositiveSmallIntegerField(
        'Рейтинг',
        null=True,
        blank=True,
        validators=RATING_VALIDATORS,
        help_text='Личная оценка от 1 до 5',
    )
    tags = models.JSONField('Теги', default=list, blank=True)
    created_at = models.DateTimeField('Дата создания', auto_now_add=True)
    updated_at = models.DateTimeField('Дата обновления', auto_now=True)

    class Meta:
        abstract = True
        ordering = ['name']

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        self.name = (self.name or '').strip()
        self.name_key = normalize_knowledge_name(self.name)
        super().save(*args, **kwargs)


class GearItemBase(KnowledgeItemBase):
    """Общие поля карточки камеры и объектива."""

    STATUS_CHOICES = [
        ('in_use', 'В работе'),
        # Взяли у знакомых попользоваться и вернёте: не покупка, но и не
        # хотелка — техника реально снимает и попадает в историю сканов.
        ('borrowed', 'Взято на тест'),
        ('wishlist', 'Хотелка'),
        ('sold', 'Продано'),
        ('broken', 'Не работает'),
    ]

    CONDITION_CHOICES = [
        ('excellent', 'Отлично'),
        ('good', 'Хорошо'),
        ('fair', 'Удовлетворительно'),
        ('poor', 'Плохо'),
        ('parts', 'На запчасти'),
    ]

    brand = models.CharField('Бренд', max_length=50, blank=True)
    mount = models.CharField(
        'Байонет',
        max_length=50,
        blank=True,
        help_text='Свободный текст: M42, Nikon F, Mamiya 645 и т.п.',
    )
    years = models.CharField(
        'Годы выпуска',
        max_length=50,
        blank=True,
        help_text='Свободный текст: 1977–2001, с 1985',
    )
    serial_number = models.CharField('Серийный номер', max_length=100, blank=True)
    status = models.CharField(
        'Статус', max_length=10, choices=STATUS_CHOICES, default='in_use'
    )
    condition = models.CharField(
        'Состояние', max_length=10, choices=CONDITION_CHOICES, blank=True
    )
    purchase_date = models.DateField('Дата покупки', null=True, blank=True)
    purchase_price = models.DecimalField(
        'Цена покупки',
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text='Сумма в валюте профиля; конвертации нет',
    )

    class Meta:
        abstract = True
        ordering = ['name']


class Camera(GearItemBase):
    """Карточка камеры."""

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='knowledge_cameras'
    )
    format = models.CharField(
        'Формат', max_length=10, choices=FORMAT_CHOICES, blank=True
    )

    class Meta:
        verbose_name = 'Камера'
        verbose_name_plural = 'Камеры'
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'name_key'],
                name='uniq_knowledge_camera_user_name_key',
            ),
        ]


class Lens(GearItemBase):
    """Карточка объектива."""

    LENS_TYPE_CHOICES = [
        ('prime', 'Фикс'),
        ('zoom', 'Зум'),
    ]

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='knowledge_lenses'
    )
    lens_type = models.CharField(
        'Тип', max_length=5, choices=LENS_TYPE_CHOICES, blank=True
    )
    focal_min = models.PositiveSmallIntegerField(
        'Фокусное от (мм)', null=True, blank=True
    )
    focal_max = models.PositiveSmallIntegerField(
        'Фокусное до (мм)', null=True, blank=True
    )
    aperture_min = models.DecimalField(
        'Диафрагма от',
        max_digits=3,
        decimal_places=1,
        null=True,
        blank=True,
        help_text='Для зумов: f/3.5–4.5 — это 3.5 от и 4.5 до',
    )
    aperture_max = models.DecimalField(
        'Максимальная диафрагма',
        max_digits=3,
        decimal_places=1,
        null=True,
        blank=True,
        help_text='Например: 1.4 для f/1.4',
    )

    class Meta:
        verbose_name = 'Объектив'
        verbose_name_plural = 'Объективы'
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'name_key'],
                name='uniq_knowledge_lens_user_name_key',
            ),
        ]


class DeveloperCard(KnowledgeItemBase):
    """Личная карточка проявителя: заметки, рейтинг, теги."""

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='knowledge_developer_cards'
    )

    class Meta:
        verbose_name = 'Проявитель'
        verbose_name_plural = 'Проявители'
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'name_key'],
                name='uniq_knowledge_developer_user_name_key',
            ),
        ]


class LabCard(KnowledgeItemBase):
    """Личная карточка фотолаборатории: адрес, сайт, заметки, рейтинг, теги."""

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='knowledge_lab_cards'
    )
    address = models.CharField('Адрес', max_length=255, blank=True)
    url = models.URLField('Сайт', max_length=2048, blank=True)

    class Meta:
        verbose_name = 'Лаборатория'
        verbose_name_plural = 'Лаборатории'
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'name_key'],
                name='uniq_knowledge_lab_user_name_key',
            ),
        ]


class FilmCard(KnowledgeItemBase):
    """Личная карточка плёнки: характеристики, заметки, рейтинг, теги."""

    COLOR_TYPE_CHOICES = [
        ('bw', 'Ч/Б'),
        ('color', 'Цветная'),
    ]

    FILM_TYPE_CHOICES = [
        ('negative', 'Негатив'),
        ('reversal', 'Обращаемая'),
        ('slide', 'Слайд'),
    ]

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='knowledge_film_cards'
    )
    iso = models.PositiveIntegerField('Номинал ISO', null=True, blank=True)
    color_type = models.CharField(
        'Цветность', max_length=5, choices=COLOR_TYPE_CHOICES, blank=True
    )
    film_type = models.CharField(
        'Тип плёнки', max_length=10, choices=FILM_TYPE_CHOICES, blank=True
    )

    class Meta:
        verbose_name = 'Плёнка'
        verbose_name_plural = 'Плёнки'
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'name_key'],
                name='uniq_knowledge_film_user_name_key',
            ),
        ]

