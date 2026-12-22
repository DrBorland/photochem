# backend\scans\migrations\0008_scan_numbering_deferrable.py
"""Нумерация сканов: deferrable-уникальность и индекс под поиск позиции.

Уникальность (user, catalog_number) переводится в DEFERRABLE INITIALLY
DEFERRED: сдвиг диапазона номеров делается одним UPDATE, а проверка
происходит на COMMIT (см. scans/numbering.py). На SQLite, который
используется в тестах, Django такой констрейнт не создаёт.
"""
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('scans', '0007_normalize_dilution'),
    ]

    operations = [
        migrations.AlterUniqueTogether(
            name='scan',
            unique_together=set(),
        ),
        migrations.AddConstraint(
            model_name='scan',
            constraint=models.UniqueConstraint(
                deferrable=models.Deferrable.DEFERRED,
                fields=('user', 'catalog_number'),
                name='uniq_scan_user_catalog_number',
            ),
        ),
        migrations.AddIndex(
            model_name='scan',
            index=models.Index(
                fields=['user', 'scan_date'],
                name='scans_scan_user_scan_date_idx',
            ),
        ),
    ]
