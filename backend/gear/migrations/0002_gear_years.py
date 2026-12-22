# backend/gear/migrations/0002_gear_years.py
"""Единое текстовое поле «Годы выпуска» вместо «Год с» / «Год по».

Числовые годы были только у камер и часто заполнялись частично; объективам
они были недоступны. Теперь у обеих карточек одно свободное поле: «1977–2001»
или «с 1985». Старые значения при миграции склеиваются в него.
"""
from django.db import migrations, models


def _years_text(year_from, year_to):
    """Склеивает пару лет в свободный текст."""
    if year_from and year_to:
        return f'{year_from}–{year_to}'
    if year_from:
        return f'с {year_from}'
    if year_to:
        return f'до {year_to}'
    return ''


def _split_years(text):
    """Достаёт до двух четырёхзначных чисел из свободного текста."""
    chunks = []
    buffer = ''
    for char in text or '':
        if char.isdigit():
            buffer += char
        elif buffer:
            chunks.append(buffer)
            buffer = ''
    if buffer:
        chunks.append(buffer)
    years = [int(chunk) for chunk in chunks if len(chunk) == 4]
    if not years:
        return None, None
    if len(years) == 1:
        return years[0], None
    return years[0], years[1]


def forwards(apps, schema_editor):
    Camera = apps.get_model('gear', 'Camera')
    for camera in Camera.objects.all():
        value = _years_text(camera.year_from, camera.year_to)
        if value:
            camera.years = value
            camera.save(update_fields=['years'])


def backwards(apps, schema_editor):
    """Обратный перенос: вытаскиваем годы из текста, насколько получится."""
    Camera = apps.get_model('gear', 'Camera')
    for camera in Camera.objects.exclude(years=''):
        year_from, year_to = _split_years(camera.years)
        if year_from is None:
            continue
        camera.year_from = year_from
        camera.year_to = year_to
        camera.save(update_fields=['year_from', 'year_to'])


class Migration(migrations.Migration):

    dependencies = [('gear', '0001_initial')]

    operations = [
        migrations.AddField(
            model_name='camera',
            name='years',
            field=models.CharField(
                blank=True,
                help_text='Свободный текст: 1977–2001, с 1985',
                max_length=50,
                verbose_name='Годы выпуска',
            ),
        ),
        migrations.AddField(
            model_name='lens',
            name='years',
            field=models.CharField(
                blank=True,
                help_text='Свободный текст: 1977–2001, с 1985',
                max_length=50,
                verbose_name='Годы выпуска',
            ),
        ),
        migrations.RunPython(forwards, backwards),
        migrations.RemoveField(model_name='camera', name='year_from'),
        migrations.RemoveField(model_name='camera', name='year_to'),
    ]
