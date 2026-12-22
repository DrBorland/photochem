// frontend\src\utils\recipeUtils.js
import { processPresets, allStages, defaultAgitation } from "./timerConstants";

// "6:45" → 405 секунд
const normalizeTime = (str) => {
  if (!str) return null;
  const s = String(str).trim();
  if (s.includes(":")) {
    const [m, sec] = s.split(":").map(Number);
    return (m || 0) * 60 + (sec || 0);
  }
  const num = parseFloat(s);
  return isNaN(num) ? null : Math.round(num * 60);
};

// Подписи форматов держим ключами словаря (recipes.formats.*): перевод
// выполняется на месте рендера, поэтому утилита остаётся независимой от языка.
export const FORMAT_LABEL_KEYS = {
  "135": "recipes.formats.135",
  "120": "recipes.formats.120",
  sheet: "recipes.formats.sheet",
};

// Какие форматы есть у рецепта и одинаковые ли времена?
export const getFormatOptions = (recipe) => {
  const formats = [
    { key: "135", time: recipe.time_135 },
    { key: "120", time: recipe.time_120 },
    { key: "sheet", time: recipe.time_sheet },
  ]
    .filter((f) => f.time && f.time.trim())
    .map((f) => ({ ...f, labelKey: FORMAT_LABEL_KEYS[f.key] }));

  const uniqueTimes = new Set(
    formats.map((f) => normalizeTime(f.time)).filter((v) => v !== null)
  );

  return {
    formats,
    isUniversal: uniqueTimes.size === 1,
    hasAnyTime: formats.length > 0,
  };
};

// Открыть таймер с этапами рецепта, подменив время проявителя на выбранный формат
export const openTimerWithFormat = (navigate, recipe, format) => {
  const preset = recipe.timer_preset;
  if (!preset || !preset.stages || preset.stages.length === 0) return;

  const stages = preset.stages.map((s) => ({ ...s }));
  const devTime = normalizeTime(format.time);

  if (devTime !== null) {
    const devKeys = ["developer", "firstDeveloper"];
    const devIdx = stages.findIndex((s) => devKeys.includes(s.key));
    if (devIdx >= 0) {
      stages[devIdx] = {
        ...stages[devIdx],
        minutes: Math.floor(devTime / 60),
        seconds: devTime % 60,
      };
    }
  }

  navigate("/timer-setup", {
    state: {
      stages,
      autoAdvance: preset.auto_advance,
      advanceDelay: preset.advance_delay,
      processType: preset.process_type,
      baseTemp: recipe.temp_c ?? 20,
      recipeName: recipe.name,
      // Для «Сохранить как…» в run-режиме: обновить пресет этого рецепта.
      fromRecipeId: recipe.id,
      presetId: preset.id,
    },
  });
};

// ===== Построение этапов из processPresets =====
// Используется в RecipeForm при создании нового пресета из типа процесса.

// "6:45" -> { minutes, seconds }
const parseTimeString = (str) => {
  if (!str) return { minutes: 0, seconds: 0 };
  const s = String(str).trim();
  if (s.includes(":")) {
    const [m, sec] = s.split(":").map(Number);
    return { minutes: m || 0, seconds: sec || 0 };
  }
  const num = parseFloat(s);
  if (isNaN(num)) return { minutes: 0, seconds: 0 };
  return {
    minutes: Math.floor(num),
    seconds: Math.round((num - Math.floor(num)) * 60),
  };
};

// Найти «главный» этап проявителя в зависимости от типа процесса
const findDeveloperKey = (processType) => {
  return processType === "e6" ? "firstDeveloper" : "developer";
};

/**
 * Строит массив этапов для TimerPreset из processPresets[processType].
 * Время проявки подставляется в главный этап (developer / firstDeveloper).
 *
 * @param {string} processType — 'bw' | 'bw_reversal' | 'e6' | 'c41'
 * @param {string} devTimeStr — "6:45" или "8"
 * @returns {Array} массив этапов (того же формата, что ожидает DevTimer)
 */
export const buildStagesFromPreset = (processType, devTimeStr) => {
  const preset = processPresets[processType];
  if (!preset) return [];

  const devTime = parseTimeString(devTimeStr);
  const devKey = findDeveloperKey(processType);
  const stagesObj = preset.stages || {};

  const result = [];
  Object.entries(stagesObj).forEach(([key, stage]) => {
    if (!stage.enabled) return;

    const meta = allStages[key] || {};
    const isDeveloper = key === devKey;

    result.push({
      key,
      name: stage.name || meta.name || key,
      description: stage.description || meta.description || "",
      enabled: true,
      minutes: isDeveloper ? devTime.minutes : stage.minutes || 0,
      seconds: isDeveloper ? devTime.seconds : stage.seconds || 0,
      agitationType: stage.agitationType || "standard",
      agitation: stage.agitation ? { ...stage.agitation } : { ...defaultAgitation },
    });
  });

  return result;
};