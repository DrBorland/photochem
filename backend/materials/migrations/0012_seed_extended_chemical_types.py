# Generated for the extended standard list of chemical types (RU/EN).
# Самодостаточный снимок справочника: актуальная версия — в
# materials/chemical_type_names.py (команда fill_chemical_type_names).
import re
import unicodedata

from django.db import migrations

DASHES = ('\u2010', '\u2011', '\u2012', '\u2013', '\u2014', '\u2015', '\u2212')

STANDARD_TYPES = [
    # Ч/Б
    ('Проявитель (Ч/Б)', 'Developer (B&W)'),
    ('Фиксаж (Ч/Б)', 'Fixer (B&W)'),
    ('Стоп-ванна', 'Stop bath'),
    ('Промывка', 'Wash'),
    ('Смачиватель', 'Wetting agent'),
    ('Ослабитель', 'Reducer'),
    ('Усилитель', 'Intensifier'),
    # C-41
    ('Проявитель (C-41)', 'Developer (C-41)'),
    ('Блидер/Фиксаж (C-41)', 'Bleach-Fix (C-41)'),
    ('Отбеливатель (C-41)', 'Bleach (C-41)'),
    ('Фиксаж (C-41)', 'Fixer (C-41)'),
    ('Стабилизатор (C-41)', 'Stabilizer (C-41)'),
    # E-6
    ('Пред. проявитель (E-6)', 'First developer (E-6)'),
    ('Цвет. проявитель (E-6)', 'Color developer (E-6)'),
    ('Предотбеливатель (E-6)', 'Pre-bleach (E-6)'),
    ('Отбеливатель (E-6)', 'Bleach (E-6)'),
    ('Фиксаж (E-6)', 'Fixer (E-6)'),
    ('Стабилизатор (E-6)', 'Stabilizer (E-6)'),
    # Ч/Б обращаемый процесс
    ('Первый проявитель (Ч/Б обращаемый)', 'First developer (B&W reversal)'),
    ('Второй проявитель (Ч/Б обращаемый)', 'Second developer (B&W reversal)'),
    ('Отбеливатель (Ч/Б обращаемый)', 'Bleach (B&W reversal)'),
    ('Осветляющая ванна', 'Clearing bath'),
    # ECN-2
    ('Проявитель (ECN-2)', 'Developer (ECN-2)'),
    ('Стоп-ванна (ECN-2)', 'Stop bath (ECN-2)'),
    ('Отбеливатель (ECN-2)', 'Bleach (ECN-2)'),
    ('Фиксаж (ECN-2)', 'Fixer (ECN-2)'),
    # RA-4
    ('Проявитель (RA-4)', 'Developer (RA-4)'),
    ('Блидер/Фиксаж (RA-4)', 'Bleach-Fix (RA-4)'),
    ('Стабилизатор (RA-4)', 'Stabilizer (RA-4)'),
    # Ч/Б фотобумага
    ('Проявитель (бумага)', 'Developer (paper)'),
    ('Стоп-ванна (бумага)', 'Stop bath (paper)'),
    ('Фиксаж (бумага)', 'Fixer (paper)'),
    # Общие и вспомогательные
    ('Стабилизатор', 'Stabilizer'),
    ('Тонирующий раствор', 'Toning solution'),
    ('Отбеливатель', 'Bleach'),
    ('Регенератор проявителя', 'Developer replenisher'),
    ('Регенератор фиксажа', 'Fixer replenisher'),
    ('Кондиционер', 'Conditioner'),
    ('Дистиллированная вода', 'Distilled water'),
    ('Другое', 'Other'),
]


def normalize(name):
    if not name:
        return ''
    text = unicodedata.normalize('NFKC', str(name))
    text = text.replace('\u00a0', ' ').replace('\u202f', ' ')
    for dash in DASHES:
        text = text.replace(dash, '-')
    text = re.sub(r'\s+', ' ', text).strip().lower()
    return re.sub(r'\s*-\s*', '-', text)


def ensure_standard_types(apps, schema_editor):
    """Добавляет отсутствующие стандартные типы и заполняет пустые name_en.

    Существующие записи не переименовываются и не дублируются: ищем по
    нормализованному названию, а если не нашли — по английскому названию
    (на случай, если на проде тип назван вариантом написания).
    """
    ChemicalType = apps.get_model('materials', 'ChemicalType')

    by_name = {}
    by_en = {}
    for chem_type in ChemicalType.objects.all():
        by_name.setdefault(normalize(chem_type.name), chem_type)
        if chem_type.name_en:
            by_en.setdefault(chem_type.name_en, chem_type)

    for ru_name, en_name in STANDARD_TYPES:
        chem_type = by_name.get(normalize(ru_name)) or by_en.get(en_name)
        if chem_type is None:
            chem_type = ChemicalType.objects.create(
                name=ru_name, name_en=en_name
            )
            by_name[normalize(ru_name)] = chem_type
            by_en[en_name] = chem_type
            continue
        if not chem_type.name_en:
            chem_type.name_en = en_name
            chem_type.save(update_fields=['name_en'])
            by_en[en_name] = chem_type


class Migration(migrations.Migration):

    dependencies = [
        ('materials', '0011_backfill_chemicaltype_name_en'),
    ]

    operations = [
        migrations.RunPython(ensure_standard_types, migrations.RunPython.noop),
    ]
