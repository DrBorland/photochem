# backend\scans\migrations\0007_normalize_dilution.py
"""Приводит старые пропорции сканов к канону через «+»."""
import re

from django.db import migrations

_RATIO_RE = re.compile(
    r'^\d+(?:[.,]\d+)?(?:\s*[+:]\s*\d+(?:[.,]\d+)?)+$'
)


def normalize(value):
    if value is None:
        return None
    text = ' '.join(str(value).strip().split())
    if not text:
        return ''
    if not _RATIO_RE.match(text):
        return text
    return '+'.join(
        part.replace(',', '.') for part in re.split(r'\s*[+:]\s*', text)
    )


def forwards(apps, schema_editor):
    Scan = apps.get_model('scans', 'Scan')
    db_alias = schema_editor.connection.alias

    for scan in Scan.objects.using(db_alias).only('id', 'dilution').iterator():
        normalized = normalize(scan.dilution)
        if normalized != scan.dilution:
            scan.dilution = normalized
            scan.save(update_fields=['dilution'])


class Migration(migrations.Migration):
    dependencies = [
        ('scans', '0006_normalize_development_time'),
    ]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
