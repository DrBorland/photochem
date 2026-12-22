"""Английские названия и стандартный состав справочника типов химикатов.

Справочник `ChemicalType` исторически заполнен русскими названиями.
Для английской версии интерфейса используется необязательное поле
`name_en`; этот модуль содержит:

- `STANDARD_TYPES` — полный стандартный список типов (RU, EN), который
  миграция `0012_seed_extended_chemical_types` доводит до нужного состава
  на любой базе (существующие записи не дублируются);
- `NAME_EN_MAP` — нормализованные RU-названия → EN, включая частые
  варианты написания; используется командой `fill_chemical_type_names`;
- `normalize_type_name()` — нормализация названий.

Нормализация нужна, потому что в БД встречаются типографские тире,
неразрывные пробелы и лишние пробелы: «Стоп–ванна», «Стоп-ванна »,
«Проявитель  (Ч/Б)» и т.п.
"""
from __future__ import annotations

import re
import unicodedata

_DASHES = (
    "\u2010",  # hyphen
    "\u2011",  # non-breaking hyphen
    "\u2012",  # figure dash
    "\u2013",  # en dash
    "\u2014",  # em dash
    "\u2015",  # horizontal bar
    "\u2212",  # minus sign
)


def normalize_type_name(name: str | None) -> str:
    """Приводит название типа к ключу справочника (без учёта регистра)."""
    if not name:
        return ""
    text = unicodedata.normalize("NFKC", str(name))
    text = text.replace("\u00a0", " ").replace("\u202f", " ")
    for dash in _DASHES:
        text = text.replace(dash, "-")
    text = re.sub(r"\s+", " ", text).strip().lower()
    text = re.sub(r"\s*-\s*", "-", text)
    return text


# Полный стандартный список: (русское название, английское название).
# Порядок — от базовых ч/б этапов к цветным процессам и вспомогательным
# составам. Миграция 0012 создаёт отсутствующие записи и заполняет name_en.
STANDARD_TYPES = [
    # Ч/Б
    ("Проявитель (Ч/Б)", "Developer (B&W)"),
    ("Фиксаж (Ч/Б)", "Fixer (B&W)"),
    ("Стоп-ванна", "Stop bath"),
    ("Промывка", "Wash"),
    ("Смачиватель", "Wetting agent"),
    ("Ослабитель", "Reducer"),
    ("Усилитель", "Intensifier"),
    # C-41 (в т.ч. наборы с раздельными отбеливателем и фиксажем)
    ("Проявитель (C-41)", "Developer (C-41)"),
    ("Блидер/Фиксаж (C-41)", "Bleach-Fix (C-41)"),
    ("Отбеливатель (C-41)", "Bleach (C-41)"),
    ("Фиксаж (C-41)", "Fixer (C-41)"),
    ("Стабилизатор (C-41)", "Stabilizer (C-41)"),
    # E-6
    ("Пред. проявитель (E-6)", "First developer (E-6)"),
    ("Цвет. проявитель (E-6)", "Color developer (E-6)"),
    ("Предотбеливатель (E-6)", "Pre-bleach (E-6)"),
    ("Отбеливатель (E-6)", "Bleach (E-6)"),
    ("Фиксаж (E-6)", "Fixer (E-6)"),
    ("Стабилизатор (E-6)", "Stabilizer (E-6)"),
    # Ч/Б обращаемый процесс
    ("Первый проявитель (Ч/Б обращаемый)", "First developer (B&W reversal)"),
    ("Второй проявитель (Ч/Б обращаемый)", "Second developer (B&W reversal)"),
    ("Отбеливатель (Ч/Б обращаемый)", "Bleach (B&W reversal)"),
    ("Осветляющая ванна", "Clearing bath"),
    # ECN-2 (кинонегатив)
    ("Проявитель (ECN-2)", "Developer (ECN-2)"),
    ("Стоп-ванна (ECN-2)", "Stop bath (ECN-2)"),
    ("Отбеливатель (ECN-2)", "Bleach (ECN-2)"),
    ("Фиксаж (ECN-2)", "Fixer (ECN-2)"),
    # RA-4 (цветная бумага)
    ("Проявитель (RA-4)", "Developer (RA-4)"),
    ("Блидер/Фиксаж (RA-4)", "Bleach-Fix (RA-4)"),
    ("Стабилизатор (RA-4)", "Stabilizer (RA-4)"),
    # Ч/Б фотобумага
    ("Проявитель (бумага)", "Developer (paper)"),
    ("Стоп-ванна (бумага)", "Stop bath (paper)"),
    ("Фиксаж (бумага)", "Fixer (paper)"),
    # Общие и вспомогательные
    ("Стабилизатор", "Stabilizer"),
    ("Тонирующий раствор", "Toning solution"),
    ("Отбеливатель", "Bleach"),
    ("Регенератор проявителя", "Developer replenisher"),
    ("Регенератор фиксажа", "Fixer replenisher"),
    ("Кондиционер", "Conditioner"),
    ("Дистиллированная вода", "Distilled water"),
    ("Другое", "Other"),
]

# Частые варианты написания, которых нет в STANDARD_TYPES.
ALIASES = {
    "проявитель (чб)": "Developer (B&W)",
    "проявитель ч/б": "Developer (B&W)",
    "проявитель": "Developer",
    "фиксаж (чб)": "Fixer (B&W)",
    "фиксаж ч/б": "Fixer (B&W)",
    "фиксаж": "Fixer",
    "стоп ванна": "Stop bath",
    "стоп-раствор": "Stop bath",
    "промывка (вода)": "Wash (water)",
    "тонирование": "Toning solution",
    "отбеливающий раствор": "Bleach",
    "проявитель c-41": "Developer (C-41)",
    "блидер-фиксаж (c-41)": "Bleach-Fix (C-41)",
    "блич-фикс (c-41)": "Bleach-Fix (C-41)",
    "блич-фиксаж (c-41)": "Bleach-Fix (C-41)",
    "предварительный проявитель (e-6)": "First developer (E-6)",
    "первый проявитель (e-6)": "First developer (E-6)",
    "цветной проявитель (e-6)": "Color developer (E-6)",
    "первое проявление (ч/б обращаемый)": "First developer (B&W reversal)",
    "второе проявление (ч/б обращаемый)": "Second developer (B&W reversal)",
    "предотбеливатель": "Pre-bleach",
    "осветляющая ванна (ч/б обращаемый)": "Clearing bath",
    "проявитель для бумаги": "Developer (paper)",
    "фиксаж для бумаги": "Fixer (paper)",
    "стоп-ванна для бумаги": "Stop bath (paper)",
    "отбеливатель (ra-4)": "Bleach (RA-4)",
    "фиксаж (ra-4)": "Fixer (RA-4)",
    "кондиционер (e-6)": "Conditioner",
    "прочее": "Other",
}

NAME_EN_MAP = {
    normalize_type_name(ru): en for ru, en in STANDARD_TYPES
}
NAME_EN_MAP.update(ALIASES)
