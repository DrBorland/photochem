# Generated for bilingual chemical types (RU/EN names)

from django.db import migrations

NAME_EN = {
    'Проявитель (Ч/Б)': 'Developer (B&W)',
    'Фиксаж (Ч/Б)': 'Fixer (B&W)',
    'Стоп-ванна': 'Stop bath',
    'Промывка': 'Wash',
    'Смачиватель': 'Wetting agent',
    'Ослабитель': 'Reducer',
    'Усилитель': 'Intensifier',
    'Стабилизатор': 'Stabilizer',
    'Тонирующий раствор': 'Toning solution',
    'Отбеливатель': 'Bleach',
    'Проявитель (C-41)': 'Developer (C-41)',
    'Блидер/Фиксаж (C-41)': 'Bleach-Fix (C-41)',
    'Пред. проявитель (E-6)': 'First developer (E-6)',
    'Цвет. проявитель (E-6)': 'Color developer (E-6)',
    'Отбеливатель (E-6)': 'Bleach (E-6)',
    'Фиксаж (E-6)': 'Fixer (E-6)',
    'Стабилизатор (E-6)': 'Stabilizer (E-6)',
    'Другое': 'Other',
}


def populate_name_en(apps, schema_editor):
    ChemicalType = apps.get_model('materials', 'ChemicalType')
    for ru_name, en_name in NAME_EN.items():
        ChemicalType.objects.filter(name=ru_name, name_en='').update(name_en=en_name)


class Migration(migrations.Migration):

    dependencies = [
        ('materials', '0009_chemicaltype_name_en'),
    ]

    operations = [
        migrations.RunPython(populate_name_en, migrations.RunPython.noop),
    ]
