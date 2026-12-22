# backend\scans\numbering.py
"""Непрерывная нумерация сливеров в каталоге сканов.

Инвариант для каждого пользователя: ``catalog_number`` принимает значения
1..n без пропусков, а порядок номеров совпадает с порядком ``(scan_date, id)``.

Нумерация отражает физический каталог: вставка листа в середину сдвигает
номера всех следующих за ним листов. Поэтому переписывается только хвост
(от позиции вставки до конца), а не весь каталог.

Уникальность ``(user, catalog_number)`` проверяется на COMMIT
(``UniqueConstraint(deferrable=Deferrable.DEFERRED)`` в ``Scan.Meta``),
поэтому сдвиг диапазона — один ``UPDATE`` без промежуточных NULL/offset.

Все изменяющие операции сериализуются блокировкой строки пользователя:
две одновременные вставки не могут получить один и тот же номер.
"""
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.db.models import F, Max, Q

from photochem_backend.core.logger import get_logger

logger = get_logger(__name__)


def _scan_model():
    # Ленивый импорт: models.py импортирует этот модуль на уровне модуля.
    from .models import Scan

    return Scan


def lock_user(user_id):
    """Сериализует изменения нумерации одного пользователя.

    Блокируем строку в auth_user: все операции, меняющие нумерацию,
    начинаются с этого вызова, поэтому позиции считаются без гонок.
    SQLite (используется в тестах) не поддерживает SELECT ... FOR UPDATE,
    но там и так сериализуется запись.
    """
    if user_id is None or not connection.features.has_select_for_update:
        return
    User = get_user_model()
    User.objects.select_for_update().only('id').get(pk=user_id)


def max_number(user_id):
    """Максимальный номер в каталоге пользователя (0 — каталог пуст)."""
    Scan = _scan_model()
    value = Scan.objects.filter(user_id=user_id).aggregate(
        n=Max('catalog_number')
    )['n']
    return value or 0


def position_for(user_id, scan_date, *, exclude_pk=None, row_id=None):
    """1-based позиция в порядке ``(scan_date, id)`` среди остальных строк.

    ``row_id=None`` — для новой строки: её ``id`` будет больше всех
    существующих, поэтому она встаёт после строк с той же датой.
    ``row_id`` + ``exclude_pk`` — для переноса существующей строки на новую
    дату (саму строку из подсчёта исключаем).
    """
    Scan = _scan_model()
    qs = Scan.objects.filter(user_id=user_id)
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    if row_id is None:
        qs = qs.filter(scan_date__lte=scan_date)
    else:
        qs = qs.filter(
            Q(scan_date__lt=scan_date)
            | Q(scan_date=scan_date, id__lt=row_id)
        )
    return qs.count() + 1


def shift(user_id, start, end, delta):
    """Сдвигает ``catalog_number`` в диапазоне [start, end] на ``delta``.

    Возвращает количество затронутых строк. Вызывать только внутри
    ``transaction.atomic()`` — проверка уникальности отложена до COMMIT.
    """
    if end < start:
        return 0
    Scan = _scan_model()
    updated = (
        Scan.objects
        .filter(
            user_id=user_id,
            catalog_number__gte=start,
            catalog_number__lte=end,
        )
        .update(catalog_number=F('catalog_number') + delta)
    )
    if updated:
        logger.debug(
            f"Scans renumbered | user={user_id}, range={start}..{end}, "
            f"delta={delta:+d}, rows={updated}"
        )
    return updated


def renumber_all(user_id):
    """Полный пересчёт 1..n в порядке ``(scan_date, id)``.

    Нужен только для массовых операций (импорт XLSX), где строки создаются
    через ``bulk_create`` в обход ``Scan.save()``. Один ``bulk_update``,
    корректность промежуточных состояний обеспечивает deferrable-констрейнт.
    """
    Scan = _scan_model()
    with transaction.atomic():
        lock_user(user_id)
        scans = list(
            Scan.objects.filter(user_id=user_id)
            .only('id', 'catalog_number')
            .order_by('scan_date', 'id')
        )
        if not scans:
            return 0
        for idx, scan in enumerate(scans, start=1):
            scan.catalog_number = idx
        Scan.objects.bulk_update(scans, ['catalog_number'])
        logger.debug(
            f"Scans fully renumbered | user={user_id}, rows={len(scans)}"
        )
        return len(scans)
