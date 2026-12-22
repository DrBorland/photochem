# backend\scans\migrations\0006_normalize_development_time.py
"""Разовая нормализация старых значений времени проявки.

Раньше поле development_time (FloatField, минуты) заполняли как
человеческой записью M.SS (9.15 → 9 мин 15 сек), так и десятичными
минутами (16.5 → 16 мин 30 сек). Приводим старые M.SS к десятичным
минутам: 9.15 сохраняется как 9.25. Новые значения уже приходят
из формы в десятичных минутах.

Двузначная дробная часть считается секундами, однозначная — долями
минуты. Обратное преобразование неоднозначно, поэтому noop.
"""
from django.db import migrations


def normalize_development_time(apps, schema_editor):
    Scan = apps.get_model('scans', 'Scan')
    db_alias = schema_editor.connection.alias

    scans = (
        Scan.objects.using(db_alias)
        .exclude(development_time__isnull=True)
        .only('id', 'development_time')
    )

    for scan in scans.iterator():
        value = scan.development_time
        if value is None or value < 0:
            continue

        raw = f'{float(value):.10f}'.rstrip('0').rstrip('.')
        if '.' in raw:
            whole, fraction = raw.split('.', 1)
            if len(fraction) == 2:
                minutes = int(whole)
                seconds = int(fraction)
                normalized = minutes + seconds / 60
            else:
                total_seconds = int(round(float(value) * 60))
                normalized = total_seconds / 60
        else:
            normalized = float(value)

        if normalized != value:
            scan.development_time = normalized
            scan.save(update_fields=['development_time'])


class Migration(migrations.Migration):

    dependencies = [
        ('scans', '0005_alter_scan_options'),
    ]

    operations = [
        migrations.RunPython(
            normalize_development_time,
            migrations.RunPython.noop,
        ),
    ]
