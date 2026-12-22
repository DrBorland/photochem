# backend\scans\models.py
from django.contrib.auth.models import User
from django.db import models, transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from photochem_backend.core.dilution_utils import normalize_dilution
from photochem_backend.core.photo_formats import FORMAT_CHOICES

from . import numbering


DEVELOPMENT_CHOICES = [
    ('home', 'Дома'),
    ('lab', 'Лаборатория'),
]

EI_HELP_TEXT = (
    'Чувствительность, на которой снимали: ISO плёнки на номинале, '
    'значение теста для просрочки или EI при push/pull; пусто — не указано'
)


class Scan(models.Model):
    """Один сливер физического каталога.

    ``catalog_number`` — непрерывный номер листа в каталоге пользователя
    (1..n), порядок номеров совпадает с порядком ``(scan_date, id)``.
    Номера пересчитываются при вставке, переносе даты и удалении —
    см. :mod:`scans.numbering`.
    """

    DEVELOPMENT_CHOICES = DEVELOPMENT_CHOICES

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    catalog_number = models.PositiveIntegerField(editable=False, null=True)
    scan_date = models.DateField()
    location = models.CharField(max_length=100)
    camera = models.CharField(max_length=50, blank=True, null=True)
    lenses = models.TextField(blank=True, null=True)
    film = models.CharField(max_length=50)
    film_format = models.CharField(
        'Формат плёнки', max_length=10, choices=FORMAT_CHOICES, blank=True
    )
    frames = models.PositiveSmallIntegerField(
        'Кадров на катушке',
        null=True,
        blank=True,
        help_text='Сколько кадров реально снято (хоть 5); для листовой — листов',
    )
    ei = models.PositiveIntegerField(
        'EI (ISO)',
        null=True,
        blank=True,
        help_text=EI_HELP_TEXT,
    )
    development_type = models.CharField(max_length=4, choices=DEVELOPMENT_CHOICES, default='home')
    developer = models.CharField(max_length=50, blank=True, null=True)
    dilution = models.CharField(max_length=50, blank=True, null=True)
    development_time = models.FloatField(blank=True, null=True)
    lab_name = models.CharField(max_length=100, blank=True, null=True)
    comments = models.TextField(blank=True, null=True)
    link = models.URLField(blank=True, null=True, max_length=2048)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # (from, to) — какие номера сдвинулись при последней операции.
    # Заполняется в save()/post_delete, чтобы API мог сообщить клиенту,
    # какие этикетки нужно перепечатать. None — нумерация не менялась.
    renumbered = None

    class Meta:
        constraints = [
            # Deferrable: уникальность проверяется на COMMIT, поэтому сдвиг
            # диапазона номеров делается одним UPDATE (см. numbering.py).
            models.UniqueConstraint(
                fields=['user', 'catalog_number'],
                name='uniq_scan_user_catalog_number',
                deferrable=models.Deferrable.DEFERRED,
            ),
        ]
        indexes = [
            # Для поиска позиции вставки: сколько листов с датой <= новой.
            models.Index(
                fields=['user', 'scan_date'],
                name='scans_scan_user_scan_date_idx',
            ),
        ]
        ordering = ['-catalog_number']
        verbose_name = 'Каталог сканов'
        verbose_name_plural = 'Каталоги сканов'

    def __str__(self):
        return f"#{self.catalog_number} - {self.film} ({self.scan_date})"

    def save(self, *args, **kwargs):
        if self.dilution is not None:
            self.dilution = normalize_dilution(self.dilution)

        # Сбрасываем диапазон от предыдущего сохранения этого же объекта.
        self.renumbered = None
        update_fields = kwargs.get('update_fields')

        if self._state.adding:
            # Новая строка: находим хронологическую позицию и раздвигаем
            # номера следующего за ней хвоста каталога.
            with transaction.atomic():
                numbering.lock_user(self.user_id)
                last_number = numbering.max_number(self.user_id)
                position = numbering.position_for(self.user_id, self.scan_date)
                if position <= last_number:
                    numbering.shift(self.user_id, position, last_number, 1)
                    self.renumbered = (position, last_number + 1)
                self.catalog_number = position
                super().save(*args, **kwargs)
            return

        # Обновление без изменения даты нумерацию не трогает.
        if update_fields is not None and 'scan_date' not in update_fields:
            super().save(*args, **kwargs)
            return

        old = (
            Scan.objects.filter(pk=self.pk)
            .values('scan_date', 'catalog_number')
            .first()
        )
        if old is None or old['scan_date'] == self.scan_date:
            super().save(*args, **kwargs)
            return

        with transaction.atomic():
            numbering.lock_user(self.user_id)
            old_number = old['catalog_number']
            if old_number is None:
                # Аварийный случай (строка без номера): лечим весь каталог.
                super().save(*args, **kwargs)
                numbering.renumber_all(self.user_id)
                return
            position = numbering.position_for(
                self.user_id,
                self.scan_date,
                exclude_pk=self.pk,
                row_id=self.pk,
            )
            if position != old_number:
                if position < old_number:
                    numbering.shift(
                        self.user_id, position, old_number - 1, 1
                    )
                else:
                    numbering.shift(
                        self.user_id, old_number + 1, position, -1
                    )
                self.renumbered = (
                    min(position, old_number),
                    max(position, old_number),
                )
                self.catalog_number = position
                if update_fields is not None:
                    kwargs['update_fields'] = set(update_fields) | {
                        'catalog_number'
                    }
            super().save(*args, **kwargs)


# --- Signals ---

@receiver(post_delete, sender=Scan)
def _close_gap_on_delete(sender, instance, **kwargs):
    """Закрывает «дырку» после удаления листа каталога.

    Это сигнал, а не переопределение ``delete()``, потому что он срабатывает
    и для массовых удалений через ``queryset.delete()`` (админка, скрипты).
    """
    instance.renumbered = None
    deleted_number = instance.catalog_number
    if deleted_number is None:
        return
    with transaction.atomic():
        numbering.lock_user(instance.user_id)
        last_number = numbering.max_number(instance.user_id)
        if last_number > deleted_number:
            numbering.shift(
                instance.user_id, deleted_number + 1, last_number, -1
            )
            instance.renumbered = (deleted_number, last_number - 1)


class ScanDraft(models.Model):
    """Черновик карточки каталога: та же запись, но без номера листа.

    Для пользователя это такая же запись каталога, только ещё не оформленная:
    поля совпадают с :class:`Scan`, кроме ``catalog_number``. Живёт вне
    нумерации и XLSX-экспорта, поэтому не занимает номер листа и не требует
    перепечатки этикеток. Оформление — обычное создание :class:`Scan` с
    предзаполненными полями; после него черновик удаляется.
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    scan_date = models.DateField()
    film = models.CharField(max_length=50)
    # Формат и кадры известны уже при списании катушки — черновик несёт их
    # дальше, чтобы при оформлении скана их не пришлось вспоминать.
    film_format = models.CharField(
        'Формат плёнки', max_length=10, choices=FORMAT_CHOICES, blank=True
    )
    frames = models.PositiveSmallIntegerField(
        'Кадров на катушке',
        null=True,
        blank=True,
        help_text='Сколько кадров реально снято (хоть 5); для листовой — листов',
    )
    ei = models.PositiveIntegerField(
        'EI (ISO)',
        null=True,
        blank=True,
        help_text=EI_HELP_TEXT,
    )
    development_type = models.CharField(
        max_length=4, choices=DEVELOPMENT_CHOICES, default='home'
    )
    developer = models.CharField(max_length=50, blank=True, null=True)
    dilution = models.CharField(max_length=50, blank=True, null=True)
    development_time = models.FloatField(blank=True, null=True)
    lab_name = models.CharField(max_length=100, blank=True, null=True)
    camera = models.CharField(max_length=50, blank=True, null=True)
    lenses = models.TextField(blank=True, null=True)
    location = models.CharField(max_length=100, blank=True, null=True)
    comments = models.TextField(blank=True, null=True)
    link = models.URLField(blank=True, null=True, max_length=2048)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(
                fields=['user', 'created_at'],
                name='scans_draft_user_created_idx',
            ),
        ]
        verbose_name = 'Черновик скана'
        verbose_name_plural = 'Черновики сканов'

    def __str__(self):
        return f'Черновик: {self.film} ({self.scan_date})'

    def save(self, *args, **kwargs):
        if self.dilution is not None:
            self.dilution = normalize_dilution(self.dilution)
        super().save(*args, **kwargs)
