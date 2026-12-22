// frontend\src\utils\timerConstants.js
import { Q10 } from "./temperatureUtils";
import i18n from "../i18n";

export const PROCESS_TYPE_Q10 = {
  bw: Q10.bw,
  bw_reversal: Q10.bw,
  e6: Q10.color,
  c41: Q10.color,
};

export const AGITATION_TYPES = {
  STANDARD: "standard",
  ROTARY: "rotary",
  STAND: "stand",
};

export const processPresets = {
  bw: {
    name: "Чёрно-белый",
    stages: {
      preSoak: {
        enabled: false,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
      developer: {
        enabled: true,
        minutes: 8,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      stopBath: {
        enabled: true,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.ROTARY,
        agitation: {
          duration: 60,
        },
      },
      fixer: {
        enabled: true,
        minutes: 5,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 5,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      wash: {
        enabled: false,
        minutes: 5,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      hypoClear: {
        enabled: false,
        minutes: 2,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
        },
      },
      finalWash: {
        enabled: true,
        minutes: 10,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 120,
          duration: 15,
          firstMinute: 60,
          lastMinute: 30,
        },
      },
      wettingAgent: {
        enabled: false,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
    },
  },
  bw_reversal: {
    name: "Ч/Б обращаемый",
    stages: {
      preSoak: {
        enabled: false,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
      developer: {
        enabled: true,
        minutes: 8,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      stopBath: {
        enabled: true,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.ROTARY,
        agitation: {
          duration: 60,
        },
      },
      fixer: {
        name: "Первый фиксаж",
        enabled: true,
        minutes: 3,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 5,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      washAfterFix: {
        enabled: true,
        minutes: 3,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
        },
      },
      bleach: {
        enabled: true,
        minutes: 2,
        seconds: 0,
        agitationType: AGITATION_TYPES.ROTARY,
        agitation: {
          duration: 120,
        },
      },
      reexposure: {
        enabled: true,
        minutes: 0,
        seconds: 30,
        agitationType: AGITATION_TYPES.STAND,
      },
      redevelopment: {
        enabled: true,
        minutes: 3,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      secondFixer: {
        enabled: true,
        minutes: 3,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 5,
        },
      },
      hypoClear: {
        enabled: false,
        minutes: 2,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
        },
      },
      finalWash: {
        enabled: true,
        minutes: 10,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 120,
          duration: 15,
          firstMinute: 60,
          lastMinute: 30,
        },
      },
      wettingAgent: {
        enabled: false,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
    },
  },
  e6: {
    name: "E-6 (Слайд)",
    stages: {
      firstDeveloper: {
        enabled: true,
        minutes: 6,
        seconds: 30,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 30,
          duration: 5,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      wash: {
        enabled: true,
        minutes: 2,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
        },
      },
      reversalBath: {
        enabled: true,
        minutes: 2,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
      colorDeveloper: {
        enabled: true,
        minutes: 6,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 30,
          duration: 5,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      preBleach: {
        enabled: true,
        minutes: 2,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
      bleach: {
        enabled: true,
        minutes: 6,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 30,
          duration: 5,
          firstMinute: 30,
          lastMinute: 15,
        },
      },
      fixer: {
        enabled: true,
        minutes: 4,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 30,
          duration: 5,
        },
      },
      finalWash: {
        enabled: true,
        minutes: 4,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
        },
      },
      stabilizer: {
        enabled: true,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
      wettingAgent: {
        enabled: false,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
    },
  },
  c41: {
    name: "C-41 (Негатив)",
    stages: {
      developer: {
        enabled: true,
        minutes: 3,
        seconds: 15,
        agitationType: AGITATION_TYPES.ROTARY,
        agitation: {
          duration: 195,
        },
      },
      bleach: {
        enabled: true,
        minutes: 4,
        seconds: 30,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 30,
          duration: 5,
        },
      },
      wash: {
        enabled: true,
        minutes: 3,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
        },
      },
      fixer: {
        enabled: true,
        minutes: 4,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 30,
          duration: 5,
        },
      },
      finalWash: {
        enabled: true,
        minutes: 3,
        seconds: 0,
        agitationType: AGITATION_TYPES.STANDARD,
        agitation: {
          interval: 60,
          duration: 10,
        },
      },
      stabilizer: {
        enabled: true,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
      wettingAgent: {
        enabled: false,
        minutes: 1,
        seconds: 0,
        agitationType: AGITATION_TYPES.STAND,
      },
    },
  },
};

export const allStages = {
  preSoak: {
    name: "Предварительное замачивание",
    description: "Выравнивание температуры плёнки",
  },
  developer: {
    name: "Проявитель",
    description: "Основной этап проявки",
  },
  stopBath: {
    name: "Стоп-ванна",
    description: "Остановка проявления",
  },
  fixer: {
    name: "Фиксаж",
    description: "Закрепление изображения",
  },
  wash: {
    name: "Промывка после фиксажа",
    description: "Удаление остатков фиксажа",
  },
  washAfterFix: {
    name: "Промывка после фиксажа",
    description: "Подготовка к отбеливанию",
  },
  bleach: {
    name: "Отбеливание",
    description: "Для обращаемой проявки",
  },
  reexposure: {
    name: "Повторная экспозиция",
    description: "Для создания позитива",
  },
  redevelopment: {
    name: "Повторная проявка",
    description: "Для обращаемой проявки",
  },
  secondFixer: {
    name: "Второй фиксаж",
    description: "Фиксаж после повторной проявки",
  },
  firstDeveloper: {
    name: "Первый проявитель (E-6)",
    description: "Чёрно-белое проявление",
  },
  reversalBath: {
    name: "Реверсивная ванна (E-6)",
    description: "Подготовка к цветному проявлению",
  },
  colorDeveloper: {
    name: "Цветной проявитель (E-6)",
    description: "Цветное проявление",
  },
  preBleach: {
    name: "Предотбеливание (E-6)",
    description: "Подготовка к отбеливанию",
  },
  stabilizer: {
    name: "Стабилизатор",
    description: "Стабилизация цветов",
  },
  hypoClear: {
    name: "Очистка (Hypo Clear)",
    description: "Ускорение удаления фиксажа",
  },
  finalWash: {
    name: "Финальная промывка",
    description: "Тщательное удаление химикатов",
  },
  wettingAgent: {
    name: "Смачиватель",
    description: "Предотвращение разводов",
  },
};

export const defaultAgitation = {
  interval: 30,
  duration: 10,
  firstMinute: 30,
  lastMinute: 15,
};

// Человеческие названия типов процесса (для кнопок в RecipeForm).
// PROCESS_TYPE_LABELS — ключи словаря; в UI используйте getProcessTypeLabel,
// чтобы не отрендерить сырой ключ вроде «recipes.processTypes.bw».
export const PROCESS_TYPE_LABELS = {
  bw: "recipes.processTypes.bw",
  bw_reversal: "recipes.processTypes.bw_reversal",
  e6: "recipes.processTypes.e6",
  c41: "recipes.processTypes.c41",
};

/**
 * Переводит тип процесса. Неизвестный тип возвращается как есть.
 * @param {(key: string) => string} t функция перевода из useTranslation()
 * @param {string} processType код типа процесса (bw, c41, ...)
 */
export const getProcessTypeLabel = (t, processType) => {
  const key = PROCESS_TYPE_LABELS[processType];
  return key ? t(key) : processType;
};

// Названия этапов в пресетах и в БД хранятся на языке создания (русском).
// Для отображения переводим по ключу этапа. Если в БД лежит нестандартное
// название (например, из импортированного XLSX-файла со «stages_json» или
// через API) — показываем его как есть, не перезаписывая.
const STAGE_NAME_OVERRIDES = {
  "Первый фиксаж": "firstFixer",
};

const translateStageField = (stageKey, storedValue, field) => {
  if (!stageKey) return storedValue || "";
  const defaultStage = allStages[stageKey];
  const isDefault =
    !storedValue || (defaultStage && storedValue === defaultStage[field]);
  if (!isDefault) return storedValue;

  const key = `timer.stageNames.${stageKey}.${field}`;
  if (i18n.exists(key)) return i18n.t(key);

  return storedValue || (defaultStage ? defaultStage[field] : "");
};

export const getStageName = (stageKey, storedName) => {
  if (storedName && STAGE_NAME_OVERRIDES[storedName]) {
    const overrideKey = `timer.stageNames.${STAGE_NAME_OVERRIDES[storedName]}.name`;
    if (i18n.exists(overrideKey)) return i18n.t(overrideKey);
  }
  return translateStageField(stageKey, storedName, "name");
};

export const getStageDescription = (stageKey, storedDescription) =>
  translateStageField(stageKey, storedDescription, "description");
