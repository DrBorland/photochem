# backend\materials\management\commands\fill_chemical_type_names.py
"""Заполняет `ChemicalType.name_en` для стандартного справочника.

Идемпотентно: трогает только пустые `name_en` (или все — с `--overwrite`).
Названия сопоставляются после нормализации (регистр, NBSP, тире, пробелы).

    python manage.py fill_chemical_type_names --dry-run
    python manage.py fill_chemical_type_names
    python manage.py fill_chemical_type_names --overwrite
"""
from django.core.management.base import BaseCommand

from materials.chemical_type_names import NAME_EN_MAP, normalize_type_name
from materials.models import ChemicalType


class Command(BaseCommand):
    help = 'Заполняет английские названия (name_en) стандартных типов химикатов'

    def add_arguments(self, parser):
        parser.add_argument(
            '--dry-run', action='store_true',
            help='Показать, что будет изменено, без записи в БД',
        )
        parser.add_argument(
            '--overwrite', action='store_true',
            help='Перезаписать уже заполненные name_en',
        )

    def handle(self, *args, **options):
        dry_run = options['dry_run']
        overwrite = options['overwrite']

        to_update = []
        unknown = []
        already_filled = 0

        for chem_type in ChemicalType.objects.order_by('name'):
            english = NAME_EN_MAP.get(normalize_type_name(chem_type.name))
            if not english:
                if chem_type.name_en:
                    already_filled += 1
                else:
                    unknown.append(chem_type.name)
                continue
            if chem_type.name_en and not overwrite:
                already_filled += 1
                continue
            if chem_type.name_en == english:
                already_filled += 1
                continue
            to_update.append((chem_type, english))

        for chem_type, english in to_update:
            self.stdout.write(f'  {chem_type.name} -> {english}')

        if dry_run:
            self.stdout.write(self.style.WARNING(
                f'DRY RUN: обновлено было бы {len(to_update)} из '
                f'{ChemicalType.objects.count()} типов'
            ))
        else:
            for chem_type, english in to_update:
                chem_type.name_en = english
                chem_type.save(update_fields=['name_en'])
            self.stdout.write(self.style.SUCCESS(
                f'Обновлено типов: {len(to_update)}'
            ))

        self.stdout.write(
            f'Уже заполнено/не требует изменений: {already_filled}'
        )
        if unknown:
            self.stdout.write(self.style.WARNING(
                'Нет английского названия для: '
                + ', '.join(f'«{name}»' for name in unknown)
            ))
            self.stdout.write(
                'Добавьте перевод в materials/chemical_type_names.py '
                'или заполните name_en в админке.'
            )
