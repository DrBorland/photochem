# backend/scans/management/commands/seed_demo.py
"""Правдоподобные демо-данные для скриншотов и ручных проверок.

Снимки для справки (``frontend/scripts/screenshots.mjs``) должны делаться на
предсказуемых данных: в тестовой базе легко оказаться «тест 1», пустым спискам
или чужим записям, и это уедет в документацию.

Команда заменяет содержимое одного аккаунта набором, который выглядит как живой
каталог фотографа: плёнки на складе (включая просроченную), химия с историей
использования, каталог сканов за полтора года, карточки базы знаний (камеры,
объективы, проявители, плёнки) и базовые рецепты с пресетами таймера.

    python manage.py seed_demo                      # admin: зачистить и заполнить
    python manage.py seed_demo --user demo --keep    # только добавить недостающее

Зачистка удаляет: сканы, черновики сканов, плёнку, химию с историей, карточки
базы знаний, рецепты и пресеты таймера. Пользователь, его профиль и
справочник ``ChemicalType`` не трогаются.
"""
import sys
from datetime import date, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone

from devchart.models import TimerPreset, UserRecipe
from devchart.seed_data import SEED_RECIPES
from devchart.signals import create_recipe_with_preset
from knowledge.models import Camera, DeveloperCard, FilmCard, LabCard, Lens
from materials.models import (
    ChemicalProduct,
    ChemicalType,
    ChemicalUsage,
    FilmStock,
)
from scans.models import Scan, ScanDraft

User = get_user_model()


# --------------------------------------------------------------------------
# Данные. Даты считаются от сегодняшнего дня, чтобы набор не «старел»:
# просроченная плёнка остаётся просроченной, а свежие сканы — свежими.
# --------------------------------------------------------------------------

def _days_ago(days):
    return date.today() - timedelta(days=days)


def _days_ahead(days):
    return date.today() + timedelta(days=days)


# Тип химиката: (название, английское название). Миграция 0012 уже заводит
# стандартный справочник, но сид не должен зависеть от её состава.
CHEMICAL_TYPES = [
    ('Проявитель', 'Developer'),
    ('Фиксаж', 'Fixer'),
    ('Стоп-ванна', 'Stop bath'),
    ('Смачиватель', 'Wetting agent'),
]

# Склад плёнки. quantity — сколько катушек есть; expiry_date — месяц годности
# (плёнка годна весь месяц, см. frontend/src/utils/filmExpiry.js).
FILMS = [
    {
        'name': 'Ilford HP5 Plus 400', 'iso': 400, 'format': '135',
        'film_type': 'negative', 'color_type': 'bw', 'quantity': 12,
        'frames': 36, 'price_per_roll': Decimal('890.00'),
        'expiry_date': lambda: _days_ahead(420),
        'notes': 'Основная репортажная плёнка, снимаю на неё чаще всего',
    },
    {
        'name': 'Kodak Tri-X 400', 'iso': 400, 'format': '135',
        'film_type': 'negative', 'color_type': 'bw', 'quantity': 8,
        'frames': 36, 'price_per_roll': Decimal('950.00'),
        'expiry_date': lambda: _days_ahead(260),
        'notes': 'Плотный негатив, хорошо тянется при печати',
    },
    {
        'name': 'Ilford Delta 3200', 'iso': 3200, 'format': '135',
        'film_type': 'negative', 'color_type': 'bw', 'quantity': 3,
        'frames': 36, 'price_per_roll': Decimal('1120.00'),
        'expiry_date': lambda: _days_ahead(180),
        'notes': 'Для концертов: снимаю на открытой диафрагме',
    },
    {
        'name': 'Kodak Portra 400', 'iso': 400, 'format': '120',
        'film_type': 'negative', 'color_type': 'color', 'quantity': 5,
        'frames': 12, 'price_per_roll': Decimal('1290.00'),
        'expiry_date': lambda: _days_ahead(320),
        'notes': 'Портреты на среднеформатную камеру',
    },
    {
        'name': 'Fujifilm Provia 100F', 'iso': 100, 'format': '120',
        'film_type': 'reversal', 'color_type': 'color', 'quantity': 2,
        'frames': 12, 'price_per_roll': Decimal('1980.00'),
        'expiry_date': lambda: _days_ahead(120),
        'notes': 'Слайд, процесс E-6 — только в лаборатории',
    },
    {
        'name': 'Fomapan 100', 'iso': 100, 'format': 'sheet',
        'film_type': 'negative', 'color_type': 'bw', 'quantity': 25,
        'frames': 25, 'price_per_roll': Decimal('450.00'),
        'expiry_date': lambda: _days_ahead(95),
        'notes': 'Листовая 4×5, расфасована по 25 листов',
    },
    {
        'name': 'Ilford Pan F Plus 50', 'iso': 50, 'format': '135',
        'film_type': 'negative', 'color_type': 'bw', 'quantity': 1,
        'frames': 36, 'price_per_roll': Decimal('870.00'),
        'expiry_date': lambda: _days_ago(20),
        'notes': 'Просрочена: снимать с поправкой ~1 ступень',
    },
]

# Химия. accounting_type: volume — по объёму, resource — по числу использований.
CHEMICALS = [
    {
        'name': 'D-76', 'brand': 'Kodak', 'type': 'Проявитель',
        'accounting_type': 'volume', 'state': 'powder',
        'initial_quantity': Decimal('1000'), 'quantity': Decimal('700'),
        'unit': 'ml', 'dilution_ratio': '1+1',
        'production_date': lambda: _days_ago(120),
        'expiry_date': lambda: _days_ahead(540),
        'storage_location': 'Шкаф, полка 2',
        'storage_conditions': 'Сухое место, 18–22 °C',
        'price': Decimal('1450.00'), 'purchase_date': lambda: _days_ago(180),
        'notes': 'Рабочий раствор 1+1 — примерно на 10 плёнок',
    },
    {
        'name': 'Ilfotec DD-X', 'brand': 'Ilford', 'type': 'Проявитель',
        'accounting_type': 'volume', 'state': 'concentrate',
        'initial_quantity': Decimal('500'), 'quantity': Decimal('320'),
        'unit': 'ml', 'dilution_ratio': '1+4',
        'production_date': lambda: _days_ago(90),
        'expiry_date': lambda: _days_ahead(700),
        'storage_location': 'Шкаф, полка 2',
        'price': Decimal('2100.00'), 'purchase_date': lambda: _days_ago(95),
        'notes': 'Мягкие тени, хорошо работает с Delta 3200',
    },
    {
        'name': 'Rapid Fixer', 'brand': 'Ilford', 'type': 'Фиксаж',
        'accounting_type': 'resource', 'state': 'liquid',
        'max_uses': 24, 'current_uses': 9,
        'manufacturer_recommendation': 24,
        'initial_quantity': Decimal('1000'), 'quantity': Decimal('1000'),
        'unit': 'ml', 'dilution_ratio': '1+4',
        'production_date': lambda: _days_ago(60),
        'expiry_date': lambda: _days_ahead(300),
        'storage_location': 'Тёмный шкаф, полка 1',
        'price': Decimal('1850.00'), 'purchase_date': lambda: _days_ago(70),
        'notes': 'Рабочий раствор, ресурс — 24 плёнки',
    },
    {
        'name': 'Ilfostop', 'brand': 'Ilford', 'type': 'Стоп-ванна',
        'accounting_type': 'volume', 'state': 'liquid',
        'initial_quantity': Decimal('1000'), 'quantity': Decimal('820'),
        'unit': 'ml', 'dilution_ratio': '1+19',
        'is_working_solution': True,
        'production_date': lambda: _days_ago(30),
        'expiry_date': lambda: _days_ahead(200),
        'storage_location': 'Тёмный шкаф, полка 1',
        'price': Decimal('690.00'), 'purchase_date': lambda: _days_ago(40),
        'notes': 'Индикатор: из розового в фиолетовый — пора менять',
    },
    {
        'name': 'Photo-Flo 200', 'brand': 'Kodak', 'type': 'Смачиватель',
        'accounting_type': 'volume', 'state': 'liquid',
        'initial_quantity': Decimal('250'), 'quantity': Decimal('180'),
        'unit': 'ml', 'dilution_ratio': '1+200',
        'production_date': lambda: _days_ago(400),
        'expiry_date': lambda: _days_ahead(900),
        'storage_location': 'Шкаф, полка 3',
        'price': Decimal('780.00'), 'purchase_date': lambda: _days_ago(400),
        'notes': 'Пара капель на финальную промывку — без разводов',
    },
    {
        'name': 'Colortec C-41 Kit', 'brand': 'Tetenal', 'type': 'Проявитель',
        'accounting_type': 'resource', 'state': 'liquid',
        'max_uses': 12, 'current_uses': 4,
        'manufacturer_recommendation': 12,
        'initial_quantity': Decimal('1000'), 'quantity': Decimal('1000'),
        'unit': 'ml',
        'production_date': lambda: _days_ago(45),
        'expiry_date': lambda: _days_ahead(150),
        'storage_location': 'Шкаф, полка 3',
        'price': Decimal('4200.00'), 'purchase_date': lambda: _days_ago(50),
        'notes': 'Набор для цветной химии, ротационный процесс 38 °C',
    },
]

# История использования: (плёнка-название, химия, сколько, единица, процесс,
# сколько дней назад). Ноль в количестве — ресурсный учёт (списывается «1 раз»).
USAGES = [
    ('Kodak Tri-X 400', 'D-76', Decimal('250'), 'ml', 'Проявка плёнки', 12),
    ('Ilford HP5 Plus 400', 'Rapid Fixer', Decimal('0'), 'ml', 'Проявка плёнки', 12),
    ('Ilford HP5 Plus 400', 'Ilfostop', Decimal('100'), 'ml', 'Проявка плёнки', 12),
    ('Kodak Portra 400', 'Colortec C-41 Kit', Decimal('0'), 'ml', 'Проявка плёнки', 40),
]

# Каталог сканов: (дней назад, место, камера, объективы, плёнка, формат,
# кадров, тип проявки, проявитель, разведение, время в десятичных минутах
# (11.5 → 11:30), лаборатория, комментарий, ссылка на сканы в облаке).
# Ссылки дают QR-коды на печатных этикетках.
SCANS = [
    (450, 'Москва, ВДНХ', 'Nikon FM2', 'Nikkor 50/1.4', 'Ilford HP5 Plus 400',
     '135', 36, 'home', 'D-76', '1+1', 11.5, '', 'Утренний свет, снимал на ходу',
     'https://photos.example.com/rolls/vdnh-hp5'),
    (410, 'Санкт-Петербург, центр', 'Nikon FM2', 'Nikkor 28/2.8',
     'Kodak Tri-X 400', '135', 36, 'home', 'D-76', 'stock', 6.75, '',
     'Дождь, поэтому контраст высокий',
     'https://photos.example.com/rolls/spb-trix'),
    (365, 'Москва, студия', 'Mamiya 645 Pro', 'Sekor C 80/2.8',
     'Kodak Portra 400', '120', 15, 'lab', '', '', None,
     'Фотолаборатория «Плёнка»', 'Портретная съёмка, проявка и скан в лаборатории',
     'https://photos.example.com/rolls/studio-portra-01'),
    (330, 'Карелия, Рускеала', 'Nikon FM2', 'Nikkor 85/1.8', 'Ilford HP5 Plus 400',
     '135', 36, 'home', 'D-76', '1+1', 11.5, '',
     'Скалы и вода, кадров мало — плёнка кончилась',
     'https://photos.example.com/rolls/ruskeala-hp5'),
    (300, 'Москва, клуб «Место»', 'Nikon FM2', 'Nikkor 50/1.4',
     'Ilford Delta 3200', '135', 36, 'home', 'Ilfotec DD-X', '1+4', 9.5, '',
     'Концерт, ISO 3200 — зерно как художественный приём',
     'https://photos.example.com/rolls/mesto-delta3200'),
    (255, 'Суздаль', 'Pentax 67', 'SMC Takumar 105/2.4', 'Fomapan 100',
     '120', 10, 'home', 'Rodinal', '1+50', 9.0, '', 'Зимние деревянные дома',
     'https://photos.example.com/rolls/suzdal-fomapan'),
    (210, 'Москва, парк Горького', 'Nikon FM2', 'Nikkor 28/2.8', 'Kodak Tri-X 400',
     '135', 24, 'home', 'D-76', 'stock', 6.75, '', 'Прогулка, катушка на 24 кадра',
     'https://photos.example.com/rolls/gorky-trix'),
    (170, 'Тверь', 'Mamiya 645 Pro', 'Sekor C 45/2.8', 'Fujifilm Provia 100F',
     '120', 12, 'lab', '', '', None, 'Лаборатория E-6',
     'Слайд, проявка E-6 — забрал через неделю',
     'https://photos.example.com/rolls/tver-provia'),
    (120, 'Москва, дача', 'Nikon FM2', 'Nikkor 50/1.4', 'Ilford HP5 Plus 400',
     '135', 36, 'home', 'D-76', '1+1', 11.5, '', 'Летние вечера, серия про свет',
     'https://photos.example.com/rolls/dacha-hp5'),
    (85, 'Подмосковье, лес', 'Chamonix 45F-2', 'Schneider 150/5.6', 'Fomapan 100',
     'sheet', 12, 'home', 'Rodinal', '1+50', 8.5, '', 'Листовая 4×5, 12 листов',
     'https://photos.example.com/rolls/forest-fomapan'),
    (40, 'Москва, студия', 'Mamiya 645 Pro', 'Sekor C 80/2.8', 'Kodak Portra 400',
     '120', 15, 'lab', '', '', None, 'Фотоцентр «Свет»',
     'Продолжение портретной серии',
     'https://photos.example.com/rolls/studio-portra-02'),
    (14, 'Москва, центр', 'Nikon FM2', 'Nikkor 85/1.8', 'Ilford HP5 Plus 400',
     '135', 36, 'home', 'D-76', '1+1', 11.5, '', 'Свежая катушка, ещё не отобрана',
     'https://photos.example.com/rolls/center-hp5'),
]

# Черновики: катушка списана, скан ещё не оформлен.
# (дней назад, плёнка, формат, кадры, камера, место, комментарий, ссылка).
DRAFTS = [
    (6, 'Ilford HP5 Plus 400', '135', 36, 'Nikon FM2', 'Москва, Измайлово',
     'Доснять на выходных', 'https://photos.example.com/rolls/izmaylovo-hp5'),
    (2, 'Kodak Portra 400', '120', 15, 'Mamiya 645 Pro', 'Москва, студия', '',
     ''),
]

# Техника. Для снимка «объединение карточки» нужна карточка без записей, чьё
# название целиком содержит написание из каталога: «Nikon FM2 Black» ↔
# «Nikon FM2» — KnowledgeList предложит объединить её в один клик.
CAMERAS = [
    {'name': 'Nikon FM2', 'brand': 'Nikon', 'mount': 'Nikon F',
     'years': '1982–2001', 'status': 'in_use', 'condition': 'good',
     'serial_number': 'N-8842130', 'purchase_date': date(2019, 5, 12),
     'purchase_price': Decimal('14500.00'),
     'rating': 5, 'tags': ['любимая', 'механика'],
     'notes': 'Обслужена, замер и выдержки проверены'},
    {'name': 'Mamiya 645 Pro', 'brand': 'Mamiya', 'mount': 'Mamiya 645',
     'years': '1992–1999', 'status': 'in_use', 'condition': 'excellent',
     'serial_number': 'M-4412095', 'purchase_date': date(2021, 3, 8),
     'purchase_price': Decimal('42000.00'),
     'rating': 5, 'tags': ['средний формат'],
     'notes': 'Средний формат, в комплекте магазин 120 и призма'},
    {'name': 'Pentax 67', 'brand': 'Pentax', 'mount': 'Pentax 6×7',
     'years': '1969–1992', 'status': 'in_use', 'condition': 'good',
     'serial_number': 'P-8091221', 'purchase_date': date(2020, 9, 21),
     'purchase_price': Decimal('38000.00'),
     'rating': 4, 'tags': ['средний формат', 'портрет'],
     'notes': 'Тяжёлая, но картинка стоит того'},
    {'name': 'Chamonix 45F-2', 'brand': 'Chamonix', 'mount': '4×5 Linhof',
     'years': 'с 2015', 'status': 'in_use', 'condition': 'excellent',
     'serial_number': 'C-1142', 'purchase_date': date(2022, 6, 2),
     'purchase_price': Decimal('95000.00'),
     'rating': 5, 'tags': ['листовая', 'пейзаж'],
     'notes': 'Листовая 4×5, дерево и карбон'},
    {'name': 'Nikon FM2 Black', 'brand': 'Nikon', 'mount': 'Nikon F',
     'years': '1984–2001', 'status': 'in_use', 'condition': 'good',
     'purchase_date': date(2023, 11, 4), 'purchase_price': Decimal('21000.00'),
     'rating': 4, 'tags': ['ч/б', 'вторая тушка'],
     'notes': 'Вторая тушка под ч/б, записей в каталоге пока нет'},
    {'name': 'Zenit 12XP', 'brand': 'Красногорский завод', 'mount': 'M42',
     'years': '1983–1994', 'status': 'sold', 'condition': 'fair',
     'purchase_date': date(2015, 4, 18), 'purchase_price': Decimal('2500.00'),
     'rating': 3, 'tags': ['плёнка'],
     'notes': 'Продан после покупки Nikon'},
    {'name': 'Rolleiflex 3.5F', 'brand': 'Rollei', 'mount': 'Rollei',
     'years': '1960–1976', 'status': 'wishlist',
     'tags': ['средний формат', 'хотелка'],
     'notes': 'Хочу двуглазку для прогулок'},
]

LENSES = [
    {'name': 'Nikkor 50/1.4', 'brand': 'Nikon', 'mount': 'Nikon F',
     'years': '1981–1995', 'lens_type': 'prime', 'focal_min': 50,
     'focal_max': 50, 'aperture_max': Decimal('1.4'), 'status': 'in_use',
     'condition': 'excellent', 'purchase_date': date(2019, 5, 12),
     'purchase_price': Decimal('9200.00'), 'rating': 5,
     'tags': ['портрет', 'фикс'], 'notes': 'Основной объектив'},
    {'name': 'Nikkor 85/1.8', 'brand': 'Nikon', 'mount': 'Nikon F',
     'years': '1982–1998', 'lens_type': 'prime', 'focal_min': 85,
     'focal_max': 85, 'aperture_max': Decimal('1.8'), 'status': 'in_use',
     'condition': 'good', 'purchase_date': date(2021, 2, 14),
     'purchase_price': Decimal('13500.00'), 'rating': 4,
     'tags': ['портрет', 'фикс'], 'notes': 'Портретный'},
    {'name': 'Nikkor 28/2.8', 'brand': 'Nikon', 'mount': 'Nikon F',
     'years': '1981–1994', 'lens_type': 'prime', 'focal_min': 28,
     'focal_max': 28, 'aperture_max': Decimal('2.8'), 'status': 'in_use',
     'condition': 'good', 'purchase_date': date(2020, 7, 9),
     'purchase_price': Decimal('7400.00'), 'rating': 4,
     'tags': ['пейзаж', 'фикс'], 'notes': 'Город и пейзаж'},
    {'name': 'Nikkor 80-200/4.5', 'brand': 'Nikon', 'mount': 'Nikon F',
     'years': '1977–1985', 'lens_type': 'zoom', 'focal_min': 80,
     'focal_max': 200, 'aperture_min': Decimal('4.5'),
     'aperture_max': Decimal('4.5'), 'status': 'borrowed',
     'condition': 'fair', 'rating': 3, 'tags': ['зум', 'тест'],
     'notes': 'Взял у друга попробовать на съёмке'},
    {'name': 'Sekor C 80/2.8', 'brand': 'Mamiya', 'mount': 'Mamiya 645',
     'years': '1975–1999', 'lens_type': 'prime', 'focal_min': 80,
     'focal_max': 80, 'aperture_max': Decimal('2.8'), 'status': 'in_use',
     'condition': 'excellent', 'purchase_date': date(2021, 3, 8),
     'purchase_price': Decimal('18000.00'), 'rating': 4,
     'tags': ['средний формат'], 'notes': 'Штатный к Mamiya 645'},
    {'name': 'Sekor C 45/2.8', 'brand': 'Mamiya', 'mount': 'Mamiya 645',
     'years': '1978–1999', 'lens_type': 'prime', 'focal_min': 45,
     'focal_max': 45, 'aperture_max': Decimal('2.8'), 'status': 'in_use',
     'condition': 'good', 'purchase_date': date(2022, 4, 30),
     'purchase_price': Decimal('16000.00'), 'rating': 4,
     'tags': ['средний формат', 'широкий угол'],
     'notes': 'Широкий угол для 6×4.5'},
    {'name': 'SMC Takumar 105/2.4', 'brand': 'Pentax', 'mount': 'Pentax 6×7',
     'years': '1969–1989', 'lens_type': 'prime', 'focal_min': 105,
     'focal_max': 105, 'aperture_max': Decimal('2.4'), 'status': 'in_use',
     'condition': 'good', 'purchase_date': date(2020, 9, 21),
     'purchase_price': Decimal('24000.00'), 'rating': 4,
     'tags': ['портрет', 'средний формат'],
     'notes': 'Портретный для 6×7'},
    {'name': 'Schneider 150/5.6', 'brand': 'Schneider', 'mount': '4×5 Linhof',
     'years': '1985–2005', 'lens_type': 'prime', 'focal_min': 150,
     'focal_max': 150, 'aperture_max': Decimal('5.6'), 'status': 'in_use',
     'condition': 'excellent', 'purchase_date': date(2022, 6, 2),
     'purchase_price': Decimal('46000.00'), 'rating': 5,
     'tags': ['листовая', 'портрет'], 'notes': 'Штатный для 4×5'},
]


# Личные карточки проявителей и плёнок для «Базы знаний».
DEVELOPER_CARDS = [
    {
        'name': 'D-76', 'rating': 5, 'tags': ['ч/б', 'классика'],
        'notes': 'Классический проявитель. Рабочий раствор 1+1 — на 10 плёнок, '
                 'хорошо держит тени и не проваливает света.',
    },
    {
        'name': 'Ilfotec DD-X', 'rating': 4, 'tags': ['ч/б', 'push'],
        'notes': 'Мягкие тени, отлично работает с Delta 3200. Для push-проявки '
                 'увеличиваю время по таблице Ilford.',
    },
    {
        'name': 'Rodinal', 'rating': 4, 'tags': ['ч/б', 'контраст'],
        'notes': 'Контрастный, зернистый, экономичный. Разбавляю 1+50, '
                 'хорош для листовой и среднего формата.',
    },
]

FILM_CARDS = [
    {
        'name': 'Ilford HP5 Plus 400', 'iso': 400, 'color_type': 'bw',
        'film_type': 'negative', 'rating': 5,
        'tags': ['ч/б', 'репортаж', 'любимая'],
        'notes': 'Основная репортажная плёнка. Гибкая по экспозиции, '
                 'хорошо тянет push до 1600.',
    },
    {
        'name': 'Kodak Portra 400', 'iso': 400, 'color_type': 'color',
        'film_type': 'negative', 'rating': 5, 'tags': ['цвет', 'портрет'],
        'notes': 'Тёплые телесные тона, широкий динамический диапазон. '
                 'Лучше всего на 120-м формате.',
    },
    {
        'name': 'Ilford Delta 3200', 'iso': 3200, 'color_type': 'bw',
        'film_type': 'negative', 'rating': 4, 'tags': ['ч/б', 'концерт'],
        'notes': 'Высокая чувствительность для концертов и ночной съёмки; '
                 'зерно крупное, но выразительное.',
    },
    {
        'name': 'Fujifilm Provia 100F', 'iso': 100, 'color_type': 'color',
        'film_type': 'reversal', 'rating': 4, 'tags': ['слайд', 'e-6'],
        'notes': 'Слайдовая плёнка с точной цветопередачей. Проявляется '
                 'только в лаборатории по процессу E-6.',
    },
    {
        'name': 'Ilford Pan F Plus 50', 'iso': 50, 'color_type': 'bw',
        'film_type': 'negative', 'rating': 3, 'tags': ['ч/б', 'штатив'],
        'notes': 'Очень мелкое зерно и высокая резкость. Требует штатива; '
                 'просроченную катушку снимаю с поправкой +1 ступень.',
    },
    {
        'name': 'Kodak Tri-X 400', 'iso': 400, 'color_type': 'bw',
        'film_type': 'negative', 'rating': 4,
        'tags': ['ч/б', 'репортаж', 'классика'],
        'notes': 'Плотный негатив с характерным зерном. Хорошо работает '
                 'в контровом свете и при push до 1600.',
    },
    {
        'name': 'Fomapan 100', 'iso': 100, 'color_type': 'bw',
        'film_type': 'negative', 'rating': 3,
        'tags': ['ч/б', 'листовая', 'бюджет'],
        'notes': 'Доступная листовая плёнка. Требует аккуратной экспозиции: '
                 'тени быстро проваливаются.',
    },
]



# Личные карточки лабораторий для «Базы знаний».
LAB_CARDS = [
    {
        'name': 'Фотолаборатория «Плёнка»',
        'address': 'Москва, ул. Профсоюзная, 12',
        'url': 'https://plenka.example.com',
        'rating': 5,
        'tags': ['цвет', 'ч/б', 'скан'],
        'notes': '**Проявляют ч/б и C-41**, сканируют на Noritsu. '
                 'Цветные негативы отдают на следующий день.',
    },
    {
        'name': 'Фотоцентр «Свет»',
        'address': 'Москва, ул. Тверская, 18',
        'url': 'https://svet.example.com',
        'rating': 4,
        'tags': ['цвет', 'скан', 'срочно'],
        'notes': 'Принимают цветные негативы и слайды, сканируют на '
                 'Fuji Frontier. **Срочная проявка — за 3 часа.**',
    },
    {
        'name': 'Лаборатория E-6',
        'address': 'Тверь, ул. Советская, 5',
        'url': 'https://e6.example.com',
        'rating': 4,
        'tags': ['слайд', 'e-6'],
        'notes': 'Делает процесс E-6. Слайды принимают по вторникам '
                 'и возвращают через неделю.',
    },
]


# --------------------------------------------------------------------------
# Английские подписи демо-данных.
#
# Данные пользователя приложение не переводит, поэтому для английских
# снимков нужен английский набор: места, комментарии, заметки, названия
# лабораторий. Ключ — русская строка из данных выше, значение — английская.
# Чего нет в словаре, остаётся как есть (бренды, байонеты, «1+1» и т.п.).
# --------------------------------------------------------------------------

TEXT_EN = {
    # места съёмки
    'Москва, ВДНХ': 'Moscow, VDNKh',
    'Санкт-Петербург, центр': 'Saint Petersburg, centre',
    'Москва, студия': 'Moscow, studio',
    'Карелия, Рускеала': 'Karelia, Ruskeala',
    'Москва, клуб «Место»': 'Moscow, “Mesto” club',
    'Суздаль': 'Suzdal',
    'Москва, парк Горького': 'Moscow, Gorky Park',
    'Тверь': 'Tver',
    'Москва, дача': 'Moscow, country house',
    'Подмосковье, лес': 'Moscow region, forest',
    'Москва, центр': 'Moscow, centre',
    'Москва, Измайлово': 'Moscow, Izmaylovo',
    # комментарии к сканам и черновикам
    'Утренний свет, снимал на ходу': 'Morning light, shot while walking',
    'Дождь, поэтому контраст высокий': 'Rain, so the contrast is high',
    'Портретная съёмка, проявка и скан в лаборатории':
        'Portrait session, developed and scanned by the lab',
    'Скалы и вода, кадров мало — плёнка кончилась':
        'Rocks and water, few frames — ran out of film',
    'Концерт, ISO 3200 — зерно как художественный приём':
        'Concert, ISO 3200 — grain as an artistic choice',
    'Зимние деревянные дома': 'Winter wooden houses',
    'Прогулка, катушка на 24 кадра': 'A walk, 24-frame roll',
    'Слайд, проявка E-6 — забрал через неделю':
        'Slide film, E-6 processing — picked up a week later',
    'Летние вечера, серия про свет': 'Summer evenings, a series about light',
    'Листовая 4×5, 12 листов': 'Sheet 4×5, 12 sheets',
    'Продолжение портретной серии': 'Second part of the portrait series',
    'Свежая катушка, ещё не отобрана': 'Fresh roll, not culled yet',
    'Доснять на выходных': 'Finish it at the weekend',
    # лаборатории
    'Фотолаборатория «Плёнка»': '“Plenka” photo lab',
    'Фотоцентр «Свет»': '“Svet” photo centre',
    'Лаборатория E-6': 'E-6 lab',
    'Москва, ул. Профсоюзная, 12': 'Moscow, Profsoyuznaya st. 12',
    'Москва, ул. Тверская, 18': 'Moscow, Tverskaya st. 18',
    'Тверь, ул. Советская, 5': 'Tver, Sovetskaya st. 5',
    '**Проявляют ч/б и C-41**, сканируют на Noritsu. '
    'Цветные негативы отдают на следующий день.':
        '**Develop B&W and C-41**, scan on a Noritsu. '
        'Colour negatives are ready the next day.',
    'Принимают цветные негативы и слайды, сканируют на '
    'Fuji Frontier. **Срочная проявка — за 3 часа.**':
        'Accept colour negatives and slides, scan on a '
        'Fuji Frontier. **Urgent processing — within 3 hours.**',
    'Делает процесс E-6. Слайды принимают по вторникам '
    'и возвращают через неделю.':
        'Does E-6 processing. Slides are accepted on Tuesdays '
        'and returned in a week.',
    'скан': 'scan',
    'срочно': 'urgent',
    # заметки о плёнке
    'Основная репортажная плёнка, снимаю на неё чаще всего':
        'Main reportage film, I shoot it most often',
    'Плотный негатив, хорошо тянется при печати':
        'Dense negative, holds up well in printing',
    'Для концертов: снимаю на открытой диафрагме':
        'For concerts: shot wide open',
    'Портреты на среднеформатную камеру': 'Portraits on medium format',
    'Слайд, процесс E-6 — только в лаборатории':
        'Slide film, E-6 process — lab only',
    'Листовая 4×5, расфасована по 25 листов': 'Sheet 4×5, packed 25 sheets',
    'Просрочена: снимать с поправкой ~1 ступень':
        'Expired: expose about one stop more',
    'Плотный негатив с характерным зерном. Хорошо работает '
    'в контровом свете и при push до 1600.':
        'Dense negative with distinctive grain. Works well '
        'in backlight and when pushed up to 1600.',
    'Доступная листовая плёнка. Требует аккуратной экспозиции: '
    'тени быстро проваливаются.':
        'Affordable sheet film. Needs careful exposure: '
        'shadows fall off quickly.',
    # химия
    'Рабочий раствор 1+1 — примерно на 10 плёнок':
        'Working solution 1+1 — good for about 10 rolls',
    'Мягкие тени, хорошо работает с Delta 3200':
        'Soft shadows, pairs well with Delta 3200',
    'Рабочий раствор, ресурс — 24 плёнки':
        'Working solution, capacity — 24 rolls',
    'Индикатор: из розового в фиолетовый — пора менять':
        'Indicator: pink to purple means it is spent',
    'Пара капель на финальную промывку — без разводов':
        'A couple of drops in the final rinse — no streaks',
    'Набор для цветной химии, ротационный процесс 38 °C':
        'Colour chemistry kit, rotary process at 38 °C',
    'Шкаф, полка 2': 'Cabinet, shelf 2',
    'Шкаф, полка 3': 'Cabinet, shelf 3',
    'Тёмный шкаф, полка 1': 'Dark cabinet, shelf 1',
    'Сухое место, 18–22 °C': 'Dry place, 18–22 °C',
    'Проявка плёнки': 'Film development',
    # техника
    'Обслужена, замер и выдержки проверены':
        'Serviced, meter and shutter speeds checked',
    'Средний формат, в комплекте магазин 120 и призма':
        'Medium format, comes with a 120 back and a prism',
    'Тяжёлая, но картинка стоит того': 'Heavy, but the look is worth it',
    'Листовая 4×5, дерево и карбон': 'Sheet 4×5, wood and carbon',
    'Вторая тушка под ч/б, записей в каталоге пока нет':
        'Second body for B&W, no catalog entries yet',
    'Продан после покупки Nikon': 'Sold after buying the Nikon',
    'Хочу двуглазку для прогулок': 'Want a twin-lens for walks',
    'Основной объектив': 'Main lens',
    'Портретный': 'Portrait',
    'Город и пейзаж': 'City and landscape',
    'Взял у друга попробовать на съёмке': 'Borrowed from a friend for a shoot',
    'Штатный к Mamiya 645': 'Kit lens for the Mamiya 645',
    'Широкий угол для 6×4.5': 'Wide angle for 6×4.5',
    'Портретный для 6×7': 'Portrait lens for 6×7',
    'Штатный для 4×5': 'Kit lens for 4×5',
    'с 2015': 'from 2015',
    'Красногорский завод': 'Krasnogorsk plant',
    # теги карточек
    'любимая': 'favourite',
    'механика': 'mechanical',
    'средний формат': 'medium format',
    'портрет': 'portrait',
    'фикс': 'prime',
    'ч/б': 'B&W',
    'классика': 'classic',
    'контраст': 'contrast',
    'репортаж': 'reportage',
    'цвет': 'colour',
    'концерт': 'concert',
    'слайд': 'slide',
    'штатив': 'tripod',
    'листовая': 'sheet',
    'пейзаж': 'landscape',
    'вторая тушка': 'second body',
    'плёнка': 'film',
    'хотелка': 'wishlist',
    'зум': 'zoom',
    'тест': 'test',
    'широкий угол': 'wide angle',
    'бюджет': 'budget',
    # заметки к рецептам (см. devchart/seed_data.py)
    'Классическая комбинация. Baseline для Tri-X.':
        'Classic combination. The Tri-X baseline.',
    'DD-X даёт мягкие тени и хорошую детализацию.':
        'DD-X gives soft shadows and good detail.',
    'Мелкое зерно, высокая резкость.': 'Fine grain, high sharpness.',
    'T-Max — это T-зёрна, тонкая структура.':
        'T-Max means tabular grains and a fine structure.',
    'Rodinal — максимальная резкость, но видимое зерно.':
        'Rodinal gives maximum sharpness but visible grain.',
    'Обращаемая ч/б. После отбеливания нужна повторная экспозиция на свету '
    '(~30 сек) перед повторной проявкой.':
        'B&W reversal. After bleaching the film needs re-exposure to light '
        '(~30 s) before the second developer.',
    'Слайд. Критично держать 38°C (±0.3°C). Одинаковое время для всех форматов.':
        'Slide film. 38 °C (±0.3 °C) is critical. Same time for every format.',
    'Цветной негатив. Стандарт 3:15 при 38°C. Ротационный процесс — '
    'непрерывная агитация.':
        'Colour negative. Standard 3:15 at 38 °C. Rotary process — continuous '
        'agitation.',
}

# Этапы пресетов таймера приходят из devchart/seed_data.py по-русски:
# название → (английское название, английское описание).
STAGE_EN = {
    'Проявитель': ('Developer', 'Main development step'),
    'Стоп-ванна': ('Stop bath', 'Stops development'),
    'Фиксаж': ('Fixer', 'Fixes the image'),
    'Финальная промывка': ('Final wash', 'Thorough removal of chemicals'),
    'Первый фиксаж': ('First fixer', 'Removes unexposed silver'),
    'Промывка после фиксажа': ('Wash after fixer', 'Prepares for bleaching'),
    'Отбеливание': ('Bleach', 'Dissolves the negative image'),
    'Повторная экспозиция': ('Re-exposure', 'Darkens the remaining silver'),
    'Повторная проявка': ('Second developer', 'Develops the positive image'),
    'Второй фиксаж': ('Second fixer', 'Fixer after the second developer'),
    'Первый проявитель (E-6)': ('First developer (E-6)', 'B&W development'),
    'Промывка': ('Wash', 'Before the reversal bath'),
    'Реверсивная ванна (E-6)': ('Reversal bath (E-6)', 'Chemical clearing'),
    'Цветной проявитель (E-6)': ('Colour developer (E-6)', 'Colour development'),
    'Предотбеливание (E-6)': ('Pre-bleach (E-6)', 'Prepares for bleaching'),
    'Стабилизатор': ('Stabilizer', 'Stabilises the colours'),
}


def _tr(value, lang):
    """Переводит подпись демо-данных, если есть английский вариант."""
    if lang != 'en':
        return value
    if isinstance(value, str):
        return TEXT_EN.get(value, value)
    if isinstance(value, (list, tuple)):
        return [_tr(item, lang) for item in value]
    return value


def _translate_stages(stages, lang):
    """Этапы пресета: русские названия → английские (для --data-lang en)."""
    if lang != 'en':
        return stages

    translated = []
    for stage in stages:
        name = stage.get('name')
        en_name, en_description = STAGE_EN.get(name, (name, None))
        translated.append({
            **stage,
            'name': en_name,
            'description': en_description or stage.get('description'),
        })
    return translated


def _resolve(data):
    """Раскрывает отложенные даты (лямбды) в словаре демо-данных."""
    return {
        key: (value() if callable(value) else value)
        for key, value in data.items()
    }


def _production_guard_required():
    """Нужен ли ``--force`` для зачистки.

    В тестах (``manage.py test``) и при ``DEBUG=True`` подтверждение не нужно:
    там база и так одноразовая. Логика вынесена в функцию, чтобы тест мог её
    подменить, не притворяясь боевым окружением.
    """
    return not settings.DEBUG and 'test' not in sys.argv


class Command(BaseCommand):
    help = (
        'Зачищает и заполняет аккаунт правдоподобными демо-данными — '
        'чтобы скриншоты для справки не зависели от содержимого тестовой базы'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--user', default='admin',
            help='Аккаунт для заполнения (по умолчанию admin)',
        )
        parser.add_argument(
            '--keep', action='store_true',
            help='Ничего не удалять: добавить только недостающие записи',
        )
        parser.add_argument(
            '--force', action='store_true',
            help='Разрешить зачистку при DEBUG=False (защита от боевой базы)',
        )
        parser.add_argument(
            '--first-name', default='Demo',
            help='Имя в профиле (по умолчанию Demo — чтобы на снимках не было '
                 'личных данных)',
        )
        parser.add_argument(
            '--last-name', default='User',
            help='Фамилия в профиле (по умолчанию User)',
        )
        parser.add_argument(
            '--email', default='demo.user@example.com',
            help='Почта в профиле (по умолчанию demo.user@example.com)',
        )
        parser.add_argument(
            '--data-lang', choices=['ru', 'en'], default='ru',
            help='Язык демо-данных: места, комментарии, заметки, названия '
                 'этапов (ru или en). Для английских снимков нужен en — '
                 'данные пользователя приложение не переводит.',
        )

    def handle(self, *args, **options):
        username = options['user']
        keep = options['keep']

        user = User.objects.filter(username=username).first()
        if user is None:
            raise CommandError(
                f'Пользователь «{username}» не найден: создайте его или '
                f'укажите другой --user.'
            )

        # Личные данные не должны попадать в снимки: навбар показывает
        # «Имя Фамилия», почта видна в профиле и уходит в письма.
        try:
            validate_email(options['email'])
        except ValidationError:
            raise CommandError(
                f'Некорректная почта: {options["email"]}'
            )

        identity = {
            'first_name': options['first_name'],
            'last_name': options['last_name'],
            'email': options['email'],
        }
        changed = [
            field for field, value in identity.items()
            if getattr(user, field) != value
        ]
        if changed:
            for field in changed:
                setattr(user, field, identity[field])
            user.save(update_fields=changed)
            self.stdout.write(
                'Профиль: имя и почта заменены на нейтральные — '
                f'«{identity["first_name"]} {identity["last_name"]}», '
                f'{identity["email"]}'
            )

        if not keep:
            # Зачистка удаляет данные аккаунта без возможности отката, поэтому
            # на стенде с DEBUG=False её нужно подтвердить явно.
            if _production_guard_required() and not options['force']:
                raise CommandError(
                    'DEBUG=False — похоже на боевую базу. Зачистка отменена: '
                    'запустите с --force, если это действительно тестовый стенд, '
                    'или с --keep, чтобы ничего не удалять. DEBUG берётся из '
                    'backend/photochem_backend/.env, но переменная окружения '
                    'DEBUG перекрывает файл.'
                )
            with transaction.atomic():
                removed = self._flush(user)
            self.stdout.write(f'Зачистка: удалено записей — {removed}')

        with transaction.atomic():
            counts = self._seed(user, keep=keep, lang=options['data_lang'])

        self.stdout.write(self.style.SUCCESS(
            f'Демо-данные «{username}»: '
            f"плёнок {counts['films']}, химии {counts['chemicals']} "
            f"(использований {counts['usages']}), "
            f"сканов {counts['scans']}, черновиков {counts['drafts']}, "
            f"камер {counts['cameras']}, объективов {counts['lenses']}, "
            f"проявителей {counts['developers']}, плёнок-карточек "
            f"{counts['film_cards']}, лабораторий {counts['labs']}, "
            f"рецептов {counts['recipes']}, пресетов {counts['presets']}"
        ))
        self.stdout.write(
            'Дальше: перевыпустите токен и запустите '
            'node frontend/scripts/screenshots.mjs — см. frontend/scripts/README.md'
        )

    # ----------------------------------------------------------------------

    def _flush(self, user):
        """Удаляет содержимое аккаунта. Возвращает число удалённых записей."""
        removed = 0
        # Пресеты — раньше рецептов: у пресета OneToOne на рецепт с CASCADE.
        for queryset in (
            ScanDraft.objects.filter(user=user),
            Scan.objects.filter(user=user),
            ChemicalUsage.objects.filter(user=user),
            ChemicalProduct.objects.filter(user=user),
            FilmStock.objects.filter(user=user),
            Camera.objects.filter(user=user),
            Lens.objects.filter(user=user),
            DeveloperCard.objects.filter(user=user),
            FilmCard.objects.filter(user=user),
            LabCard.objects.filter(user=user),
            TimerPreset.objects.filter(user=user),
            UserRecipe.objects.filter(user=user),
        ):
            removed += queryset.count()
            queryset.delete()
        return removed

    def _seed(self, user, keep=False, lang='ru'):
        counts = {
            'films': 0, 'chemicals': 0, 'usages': 0, 'scans': 0, 'drafts': 0,
            'cameras': 0, 'lenses': 0, 'developers': 0, 'film_cards': 0,
            'labs': 0, 'recipes': 0, 'presets': 0,
        }

        types = {}
        for name, name_en in CHEMICAL_TYPES:
            chemical_type, _created = ChemicalType.objects.get_or_create(
                name=name, defaults={'name_en': name_en},
            )
            types[name] = chemical_type

        # --- Плёнка -----------------------------------------------------
        for data in FILMS:
            payload = {
                key: _tr(value, lang)
                for key, value in _resolve(data).items()
            }
            if keep and FilmStock.objects.filter(
                user=user, name=payload['name']
            ).exists():
                continue
            FilmStock.objects.create(user=user, **payload)
            counts['films'] += 1

        # --- Химия ------------------------------------------------------
        chemicals = {}
        created_chemicals = set()
        for data in CHEMICALS:
            payload = {
                key: _tr(value, lang)
                for key, value in _resolve(data).items()
            }
            payload['chemical_type'] = types[payload.pop('type')]
            if keep:
                existing = ChemicalProduct.objects.filter(
                    user=user, name=payload['name']
                ).first()
                if existing is not None:
                    chemicals[payload['name']] = existing
                    continue
            chemicals[payload['name']] = ChemicalProduct.objects.create(
                user=user, **payload
            )
            created_chemicals.add(payload['name'])
            counts['chemicals'] += 1

        films_by_name = {
            film.name: film for film in FilmStock.objects.filter(user=user)
        }
        for film_name, chemical_name, amount, unit, process, days in USAGES:
            chemical = chemicals.get(chemical_name)
            if chemical is None:
                continue
            # С --keep историю пишем только для химии, созданной этим прогоном:
            # иначе повторный запуск удваивал бы записи об использовании.
            if keep and chemical_name not in created_chemicals:
                continue
            # Как и в use_chemical: объёмный учёт списывает миллилитры,
            # ресурсный — одно «использование», но единица в записи всегда
            # chemical.unit (поле unit — varchar(5), «использований» туда не
            # влезает; это слово идёт только в текст уведомления).
            is_resource = chemical.accounting_type == 'resource'
            ChemicalUsage.objects.create(
                user=user,
                chemical=chemical,
                usage_date=timezone.now() - timedelta(days=days),
                amount_used=Decimal('1') if is_resource else amount,
                unit=chemical.unit,
                process_type=_tr(process, lang),
                film_used=films_by_name.get(film_name),
            )
            counts['usages'] += 1

        # --- Каталог сканов ---------------------------------------------
        for row in SCANS:
            (days, location, camera, lenses, film, film_format, frames,
             dev_type, developer, dilution, dev_time, lab_name,
             comments, link) = row
            scan_date = _days_ago(days)
            if keep and Scan.objects.filter(
                user=user, scan_date=scan_date, film=film, location=location
            ).exists():
                continue
            Scan.objects.create(
                user=user,
                scan_date=scan_date,
                location=_tr(location, lang),
                camera=camera,
                lenses=lenses,
                film=film,
                film_format=film_format,
                frames=frames,
                development_type=dev_type,
                developer=developer or None,
                dilution=dilution or None,
                development_time=dev_time,
                lab_name=_tr(lab_name, lang) or None,
                comments=_tr(comments, lang) or None,
                link=link or None,
            )
            counts['scans'] += 1

        for days, film, film_format, frames, camera, location, comments, link in DRAFTS:
            scan_date = _days_ago(days)
            if keep and ScanDraft.objects.filter(
                user=user, scan_date=scan_date, film=film
            ).exists():
                continue
            ScanDraft.objects.create(
                user=user,
                scan_date=scan_date,
                film=film,
                film_format=film_format,
                frames=frames,
                camera=camera,
                location=_tr(location, lang),
                comments=_tr(comments, lang) or None,
                link=link or None,
            )
            counts['drafts'] += 1

        # --- Техника ----------------------------------------------------
        # update_or_create: карточки с тем же названием не должны падать на
        # уникальном ключе при повторном запуске с --keep.
        for data in CAMERAS:
            payload = {
                key: _tr(value, lang)
                for key, value in _resolve(data).items()
            }
            name = payload.pop('name')
            _card, created = Camera.objects.update_or_create(
                user=user, name=name, defaults=payload,
            )
            counts['cameras'] += 1 if created else 0

        for data in LENSES:
            payload = {
                key: _tr(value, lang)
                for key, value in _resolve(data).items()
            }
            name = payload.pop('name')
            _card, created = Lens.objects.update_or_create(
                user=user, name=name, defaults=payload,
            )
            counts['lenses'] += 1 if created else 0

        for data in DEVELOPER_CARDS:
            payload = {
                key: _tr(value, lang)
                for key, value in _resolve(data).items()
            }
            name = payload.pop('name')
            _card, created = DeveloperCard.objects.update_or_create(
                user=user, name=name, defaults=payload,
            )
            counts['developers'] += 1 if created else 0

        for data in FILM_CARDS:
            payload = {
                key: _tr(value, lang)
                for key, value in _resolve(data).items()
            }
            name = payload.pop('name')
            _card, created = FilmCard.objects.update_or_create(
                user=user, name=name, defaults=payload,
            )
            counts['film_cards'] += 1 if created else 0

        for data in LAB_CARDS:
            payload = {
                key: _tr(value, lang)
                for key, value in _resolve(data).items()
            }
            name = payload.pop('name')
            _card, created = LabCard.objects.update_or_create(
                user=user, name=name, defaults=payload,
            )
            counts['labs'] += 1 if created else 0

        # --- Рецепты и пресеты таймера ----------------------------------
        existing = set(
            UserRecipe.objects.filter(user=user).values_list('name', flat=True)
        )
        for seed_data in SEED_RECIPES:
            if seed_data['name'] in existing:
                continue
            # Заметки и этапы в seed_data русские — для --data-lang en
            # переводим их, иначе на английских снимках будут русские подписи.
            data = dict(seed_data)
            data['notes'] = _tr(data.get('notes', ''), lang)
            timer = dict(data['timer'])
            timer['stages'] = _translate_stages(timer['stages'], lang)
            data['timer'] = timer
            create_recipe_with_preset(user, data)
            counts['recipes'] += 1

        # Личный пресет без рецепта — для модалки «Мои пресеты» в таймере
        # (и предсказуемого скриншота timer-presets.png).
        personal_timer = dict(SEED_RECIPES[0]['timer'])
        TimerPreset.objects.update_or_create(
            user=user,
            recipe=None,
            name='My B&W process' if lang == 'en' else 'Мой ч/б процесс',
            defaults={
                'process_type': SEED_RECIPES[0].get('process_type', 'bw'),
                'stages': _translate_stages(personal_timer['stages'], lang),
                'auto_advance': personal_timer.get('auto_advance', False),
                'advance_delay': personal_timer.get('advance_delay', 5),
            },
        )

        counts['presets'] = TimerPreset.objects.filter(user=user).count()
        return counts
