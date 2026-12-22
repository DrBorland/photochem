# backend\devchart\migrations\0014_normalize_dilution.py
"""Приводит старые пропорции рецептов к канону через «+»."""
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
    UserRecipe = apps.get_model('devchart', 'UserRecipe')
    db_alias = schema_editor.connection.alias

    for recipe in UserRecipe.objects.using(db_alias).only('id', 'dilution').iterator():
        normalized = normalize(recipe.dilution)
        if normalized != (recipe.dilution or ''):
            recipe.dilution = normalized
            recipe.save(update_fields=['dilution'])


class Migration(migrations.Migration):
    dependencies = [
        ('devchart', '0013_remove_userrecipe_has_timer_stages_and_more'),
    ]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
