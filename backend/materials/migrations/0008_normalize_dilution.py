# backend\materials\migrations\0008_normalize_dilution.py
"""Приводит старые коэффициенты разведения химикатов к канону через «+»."""
import re

from django.db import migrations

_RATIO_RE = re.compile(
    r'^\d+(?:[.,]\d+)?(?:\s*[+:]\s*\d+(?:[.,]\d+)?)+$'
)


def normalize(value):
    if not value:
        return ''
    text = ' '.join(str(value).strip().split())
    if not _RATIO_RE.match(text):
        return text
    return '+'.join(
        part.replace(',', '.') for part in re.split(r'\s*[+:]\s*', text)
    )


def forwards(apps, schema_editor):
    ChemicalProduct = apps.get_model('materials', 'ChemicalProduct')
    db_alias = schema_editor.connection.alias

    chemicals = (
        ChemicalProduct.objects.using(db_alias)
        .only('id', 'dilution_ratio')
        .iterator()
    )
    for chemical in chemicals:
        normalized = normalize(chemical.dilution_ratio)
        if normalized != (chemical.dilution_ratio or ''):
            chemical.dilution_ratio = normalized
            chemical.save(update_fields=['dilution_ratio'])


class Migration(migrations.Migration):
    dependencies = [
        ('materials', '0007_chemicalproduct_accounting_type_and_more'),
    ]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
