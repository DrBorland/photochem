# Generated for bilingual chemical types (RU/EN names).
# Самодостаточный снимок справочника: актуальная версия — в
# materials/chemical_type_names.py (команда fill_chemical_type_names).
import re
import unicodedata

from django.db import migrations

DASHES = ('\u2010', '\u2011', '\u2012', '\u2013', '\u2014', '\u2015', '\u2212')

NAME_EN = {
    'проявитель (ч/б)': 'Developer (B&W)',
    'проявитель ч/б': 'Developer (B&W)',
    'проявитель (чб)': 'Developer (B&W)',
    'проявитель': 'Developer',
    'фиксаж (ч/б)': 'Fixer (B&W)',
    'фиксаж ч/б': 'Fixer (B&W)',
    'фиксаж (чб)': 'Fixer (B&W)',
    'фиксаж': 'Fixer',
    'стоп-ванна': 'Stop bath',
    'стоп ванна': 'Stop bath',
    'стоп-раствор': 'Stop bath',
    'промывка': 'Wash',
    'промывка (вода)': 'Wash (water)',
    'смачиватель': 'Wetting agent',
    'ослабитель': 'Reducer',
    'усилитель': 'Intensifier',
    'стабилизатор': 'Stabilizer',
    'тонирующий раствор': 'Toning solution',
    'тонирование': 'Toning solution',
    'отбеливатель': 'Bleach',
    'отбеливающий раствор': 'Bleach',
    'проявитель (c-41)': 'Developer (C-41)',
    'проявитель c-41': 'Developer (C-41)',
    'блидер/фиксаж (c-41)': 'Bleach-Fix (C-41)',
    'блидер-фиксаж (c-41)': 'Bleach-Fix (C-41)',
    'блич-фикс (c-41)': 'Bleach-Fix (C-41)',
    'блич-фиксаж (c-41)': 'Bleach-Fix (C-41)',
    'фиксаж (c-41)': 'Fixer (C-41)',
    'стабилизатор (c-41)': 'Stabilizer (C-41)',
    'пред. проявитель (e-6)': 'First developer (E-6)',
    'предварительный проявитель (e-6)': 'First developer (E-6)',
    'первый проявитель (e-6)': 'First developer (E-6)',
    'цвет. проявитель (e-6)': 'Color developer (E-6)',
    'цветной проявитель (e-6)': 'Color developer (E-6)',
    'отбеливатель (e-6)': 'Bleach (E-6)',
    'фиксаж (e-6)': 'Fixer (E-6)',
    'стабилизатор (e-6)': 'Stabilizer (E-6)',
    'проявитель (ecn-2)': 'Developer (ECN-2)',
    'отбеливатель (ecn-2)': 'Bleach (ECN-2)',
    'фиксаж (ecn-2)': 'Fixer (ECN-2)',
    'проявитель (ra-4)': 'Developer (RA-4)',
    'отбеливатель (ra-4)': 'Bleach (RA-4)',
    'фиксаж (ra-4)': 'Fixer (RA-4)',
    'стабилизатор (ra-4)': 'Stabilizer (RA-4)',
    'другое': 'Other',
    'прочее': 'Other',
}


def normalize(name):
    if not name:
        return ''
    text = unicodedata.normalize('NFKC', str(name))
    text = text.replace('\u00a0', ' ').replace('\u202f', ' ')
    for dash in DASHES:
        text = text.replace(dash, '-')
    text = re.sub(r'\s+', ' ', text).strip().lower()
    return re.sub(r'\s*-\s*', '-', text)


def backfill_name_en(apps, schema_editor):
    ChemicalType = apps.get_model('materials', 'ChemicalType')
    for chem_type in ChemicalType.objects.all():
        if chem_type.name_en:
            continue
        english = NAME_EN.get(normalize(chem_type.name))
        if english:
            chem_type.name_en = english
            chem_type.save(update_fields=['name_en'])


class Migration(migrations.Migration):

    dependencies = [
        ('materials', '0010_populate_chemicaltype_name_en'),
    ]

    operations = [
        migrations.RunPython(backfill_name_en, migrations.RunPython.noop),
    ]
