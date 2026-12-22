# backend\devchart\seed_data.py
"""Базовые рецепты, которые клонируются каждому новому пользователю.

Структура каждого элемента:
- поля UserRecipe (name, film_name, developer_name, dilution, iso,
  process_type, time_135/120/sheet, temp_c, notes)
- ключ "timer" — настройки TimerPreset (stages, auto_advance, advance_delay)

При сидинге создаётся и рецепт, и пресет с этими этапами.
"""


# ============================================================
# Этапы проявки по типам процессов
# ============================================================

def _bw_stages(dev_min, dev_sec=0):
    """Стандартный Ч/Б: проявитель → стоп → фиксаж → промывка."""
    return [
        {
            "key": "developer", "name": "Проявитель",
            "description": "Основной этап проявки",
            "enabled": True, "minutes": dev_min, "seconds": dev_sec,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "stopBath", "name": "Стоп-ванна",
            "description": "Остановка проявления",
            "enabled": True, "minutes": 1, "seconds": 0,
            "agitationType": "rotary",
            "agitation": {"duration": 60},
        },
        {
            "key": "fixer", "name": "Фиксаж",
            "description": "Закрепление изображения",
            "enabled": True, "minutes": 5, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "finalWash", "name": "Финальная промывка",
            "description": "Тщательное удаление химикатов",
            "enabled": True, "minutes": 10, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 120, "duration": 15, "firstMinute": 60, "lastMinute": 30},
        },
    ]


def _bw_reversal_stages(dev_min, dev_sec=0):
    """Ч/Б обращаемый: developer → стоп → 1-й фикс → промывка → отбеливание
    → повторная экспозиция → повторная проявка → 2-й фикс → промывка."""
    return [
        {
            "key": "developer", "name": "Проявитель",
            "description": "Первое проявление",
            "enabled": True, "minutes": dev_min, "seconds": dev_sec,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "stopBath", "name": "Стоп-ванна",
            "description": "Остановка проявления",
            "enabled": True, "minutes": 1, "seconds": 0,
            "agitationType": "rotary",
            "agitation": {"duration": 60},
        },
        {
            "key": "fixer", "name": "Первый фиксаж",
            "description": "Удаление непроявленного серебра",
            "enabled": True, "minutes": 3, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 5, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "washAfterFix", "name": "Промывка после фиксажа",
            "description": "Подготовка к отбеливанию",
            "enabled": True, "minutes": 3, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10},
        },
        {
            "key": "bleach", "name": "Отбеливание",
            "description": "Растворение негативного изображения",
            "enabled": True, "minutes": 2, "seconds": 0,
            "agitationType": "rotary",
            "agitation": {"duration": 120},
        },
        {
            "key": "reexposure", "name": "Повторная экспозиция",
            "description": "Затемнение оставшегося серебра",
            "enabled": True, "minutes": 0, "seconds": 30,
            "agitationType": "stand",
            "agitation": None,
        },
        {
            "key": "redevelopment", "name": "Повторная проявка",
            "description": "Проявление позитива",
            "enabled": True, "minutes": 3, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "secondFixer", "name": "Второй фиксаж",
            "description": "Фиксаж после повторной проявки",
            "enabled": True, "minutes": 3, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 5},
        },
        {
            "key": "finalWash", "name": "Финальная промывка",
            "description": "Тщательное удаление химикатов",
            "enabled": True, "minutes": 10, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 120, "duration": 15, "firstMinute": 60, "lastMinute": 30},
        },
    ]


def _e6_stages(dev_min, dev_sec=0):
    """E-6: first dev → промывка → реверсивная → цветной dev → предотбел
    → отбел → фиксаж → промывка → стабилизатор."""
    return [
        {
            "key": "firstDeveloper", "name": "Первый проявитель (E-6)",
            "description": "Чёрно-белое проявление",
            "enabled": True, "minutes": dev_min, "seconds": dev_sec,
            "agitationType": "standard",
            "agitation": {"interval": 30, "duration": 5, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "wash", "name": "Промывка",
            "description": "Перед реверсивной ванной",
            "enabled": True, "minutes": 2, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10},
        },
        {
            "key": "reversalBath", "name": "Реверсивная ванна (E-6)",
            "description": "Химическое осветление",
            "enabled": True, "minutes": 2, "seconds": 0,
            "agitationType": "stand",
            "agitation": None,
        },
        {
            "key": "colorDeveloper", "name": "Цветной проявитель (E-6)",
            "description": "Цветное проявление",
            "enabled": True, "minutes": 6, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 30, "duration": 5, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "preBleach", "name": "Предотбеливание (E-6)",
            "description": "Подготовка к отбеливанию",
            "enabled": True, "minutes": 2, "seconds": 0,
            "agitationType": "stand",
            "agitation": None,
        },
        {
            "key": "bleach", "name": "Отбеливание",
            "description": "Удаление серебра",
            "enabled": True, "minutes": 6, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 30, "duration": 5, "firstMinute": 30, "lastMinute": 15},
        },
        {
            "key": "fixer", "name": "Фиксаж",
            "description": "Закрепление изображения",
            "enabled": True, "minutes": 4, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 30, "duration": 5},
        },
        {
            "key": "finalWash", "name": "Финальная промывка",
            "description": "Тщательное удаление химикатов",
            "enabled": True, "minutes": 4, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10},
        },
        {
            "key": "stabilizer", "name": "Стабилизатор",
            "description": "Стабилизация цветов",
            "enabled": True, "minutes": 1, "seconds": 0,
            "agitationType": "stand",
            "agitation": None,
        },
    ]


def _c41_stages(dev_min, dev_sec=0):
    """C-41: developer (rotary) → отбел → промывка → фиксаж → промывка
    → стабилизатор."""
    return [
        {
            "key": "developer", "name": "Проявитель",
            "description": "Цветное проявление (ротационный процесс)",
            "enabled": True, "minutes": dev_min, "seconds": dev_sec,
            "agitationType": "rotary",
            "agitation": {"duration": dev_min * 60 + dev_sec},
        },
        {
            "key": "bleach", "name": "Отбеливание",
            "description": "Удаление серебра",
            "enabled": True, "minutes": 4, "seconds": 30,
            "agitationType": "standard",
            "agitation": {"interval": 30, "duration": 5},
        },
        {
            "key": "wash", "name": "Промывка",
            "description": "После отбеливания",
            "enabled": True, "minutes": 3, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10},
        },
        {
            "key": "fixer", "name": "Фиксаж",
            "description": "Закрепление изображения",
            "enabled": True, "minutes": 4, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 30, "duration": 5},
        },
        {
            "key": "finalWash", "name": "Финальная промывка",
            "description": "Тщательное удаление химикатов",
            "enabled": True, "minutes": 3, "seconds": 0,
            "agitationType": "standard",
            "agitation": {"interval": 60, "duration": 10},
        },
        {
            "key": "stabilizer", "name": "Стабилизатор",
            "description": "Стабилизация цветов",
            "enabled": True, "minutes": 1, "seconds": 0,
            "agitationType": "stand",
            "agitation": None,
        },
    ]


# ============================================================
# 8 базовых рецептов (5 Ч/Б + 1 bw_reversal + 1 E-6 + 1 C-41)
# ============================================================

SEED_RECIPES = [
    # --- Ч/Б ---
    {
        "name": "Tri-X + D-76",
        "film_name": "Kodak Tri-X 400",
        "developer_name": "D-76",
        "dilution": "stock",
        "iso": "400",
        "process_type": "bw",
        "time_135": "6:45",
        "time_120": "7:30",
        "time_sheet": "6:45",
        "temp_c": 20,
        "notes": "Классическая комбинация. Baseline для Tri-X.",
        "timer": {"stages": _bw_stages(6, 45), "auto_advance": False, "advance_delay": 5},
    },
    {
        "name": "Tri-X + D-76 push +2",
        "film_name": "Kodak Tri-X 400",
        "developer_name": "D-76",
        "dilution": "stock",
        "iso": "400",
        "shot_iso": 1600,
        "push_stops": 2,
        "process_type": "bw",
        "time_135": "13:14",
        "time_120": "14:42",
        "time_sheet": "13:14",
        "temp_c": 20,
        "notes": "Недодержка на 2 стопа (EI 1600 при ISO 400), время по калькулятору push/pull.",
        "timer": {"stages": _bw_stages(13, 14), "auto_advance": False, "advance_delay": 5},
    },
    {
        "name": "HP5+ + DD-X 1+4",
        "film_name": "Ilford HP5+",
        "developer_name": "Ilfotec DD-X",
        "dilution": "1+4",
        "iso": "400",
        "process_type": "bw",
        "time_135": "9:00",
        "time_120": "11:00",
        "time_sheet": "9:00",
        "temp_c": 20,
        "notes": "DD-X даёт мягкие тени и хорошую детализацию.",
        "timer": {"stages": _bw_stages(9, 0), "auto_advance": False, "advance_delay": 5},
    },
    {
        "name": "Delta 100 + ID-11 1+1",
        "film_name": "Ilford Delta 100 Pro",
        "developer_name": "ID-11",
        "dilution": "1+1",
        "iso": "100",
        "process_type": "bw",
        "time_135": "9:30",
        "time_120": "9:30",
        "time_sheet": "9:30",
        "temp_c": 20,
        "notes": "Мелкое зерно, высокая резкость.",
        "timer": {"stages": _bw_stages(9, 30), "auto_advance": False, "advance_delay": 5},
    },
    {
        "name": "TMax 100 + TMax Dev 1+4",
        "film_name": "Kodak TMax 100",
        "developer_name": "TMax Dev",
        "dilution": "1+4",
        "iso": "100",
        "process_type": "bw",
        "time_135": "8:00",
        "time_120": "8:00",
        "time_sheet": "8:00",
        "temp_c": 20,
        "notes": "T-Max — это T-зёрна, тонкая структура.",
        "timer": {"stages": _bw_stages(8, 0), "auto_advance": False, "advance_delay": 5},
    },
    {
        "name": "Fomapan 100 + R09 1+50",
        "film_name": "Fomapan 100",
        "developer_name": "Fomadon R09",
        "dilution": "1+50",
        "iso": "100",
        "process_type": "bw",
        "time_135": "9:00",
        "time_120": "9:00",
        "time_sheet": "9:00",
        "temp_c": 20,
        "notes": "Rodinal — максимальная резкость, но видимое зерно.",
        "timer": {"stages": _bw_stages(9, 0), "auto_advance": False, "advance_delay": 5},
    },
    # --- Ч/Б обращаемый ---
    {
        "name": "Fomapan 100 R + Reversal Kit",
        "film_name": "Fomapan 100 R",
        "developer_name": "Foma Reversal Kit",
        "dilution": "stock",
        "iso": "100",
        "process_type": "bw_reversal",
        "time_135": "8:00",
        "time_120": "8:00",
        "time_sheet": "8:00",
        "temp_c": 20,
        "notes": "Обращаемая ч/б. После отбеливания нужна повторная "
                 "экспозиция на свету (~30 сек) перед повторной проявкой.",
        "timer": {"stages": _bw_reversal_stages(8, 0), "auto_advance": False, "advance_delay": 5},
    },
    # --- E-6 (слайд) ---
    {
        "name": "Velvia 50 + Fuji Hunt E-6",
        "film_name": "Fujifilm Velvia 50",
        "developer_name": "Fuji Hunt E-6",
        "dilution": "stock",
        "iso": "50",
        "process_type": "e6",
        "time_135": "6:00",
        "time_120": "6:00",
        "time_sheet": "6:00",
        "temp_c": 38,
        "notes": "Слайд. Критично держать 38°C (±0.3°C). "
                 "Одинаковое время для всех форматов.",
        "timer": {"stages": _e6_stages(6, 0), "auto_advance": False, "advance_delay": 5},
    },
    # --- C-41 (негатив) ---
    {
        "name": "Portra 400 + Tetenal C-41",
        "film_name": "Kodak Portra 400",
        "developer_name": "Tetenal Colortec C-41",
        "dilution": "stock",
        "iso": "400",
        "process_type": "c41",
        "time_135": "3:15",
        "time_120": "3:15",
        "time_sheet": "3:15",
        "temp_c": 38,
        "notes": "Цветной негатив. Стандарт 3:15 при 38°C. "
                 "Ротационный процесс — непрерывная агитация.",
        "timer": {"stages": _c41_stages(3, 15), "auto_advance": False, "advance_delay": 5},
    },
]

# ============================================================
# Публичный API для импорта: построение этапов из process_type
# ============================================================

def parse_time_string(s):
    """'6:45' → (6, 45); '8' → (8, 0); '8.5' → (8, 30); '' → (0, 0)."""
    if s is None or s == '':
        return 0, 0
    s = str(s).strip()
    if ':' in s:
        try:
            m, sec = s.split(':', 1)
            return int(m or 0), int(sec or 0)
        except (ValueError, TypeError):
            return 0, 0
    try:
        num = float(s)
        return int(num), int(round((num - int(num)) * 60))
    except (ValueError, TypeError):
        return 0, 0


PROCESS_STAGE_BUILDERS = {
    'bw': _bw_stages,
    'bw_reversal': _bw_reversal_stages,
    'e6': _e6_stages,
    'c41': _c41_stages,
}


def build_stages_for_process(process_type, dev_min, dev_sec=0):
    """Возвращает список этапов (как TimerPreset.stages) для process_type.

    Используется импортом из Excel — вместо портирования
    buildStagesFromPreset с фронта.
    """
    builder = PROCESS_STAGE_BUILDERS.get(process_type)
    if not builder:
        raise ValueError(f'Unknown process_type: {process_type!r}')
    return builder(dev_min, dev_sec)