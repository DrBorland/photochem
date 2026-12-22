// frontend\src\utils\temperatureUtils.js
// Единая логика температурной коррекции Q10.
// Используется и в калькуляторе (TemperatureTime.js), и в таймере (DevTimerSetup.js).

export const Q10 = {
  bw: 2.0,     // ч/б плёнки
  color: 1.5,  // цветные (C-41, E-6)
};

/**
 * Коэффициент пересчёта времени по Q10.
 * Больше baseTemp → меньше времени (реакция быстрее).
 * Меньше baseTemp → больше времени.
 *
 * @param {number} baseTemp  Исходная температура (для которой дано время)
 * @param {number} targetTemp Желаемая температура
 * @param {number} q10        Q10-коэффициент (2.0 для ч/б, 1.5 для цветных)
 * @returns {number} множитель для времени (например, 0.76 — время уменьшилось на 24%)
 */
export const timeRatio = (baseTemp, targetTemp, q10 = Q10.bw) => {
  if (baseTemp === targetTemp) return 1;
  return Math.pow(q10, (baseTemp - targetTemp) / 10);
};

/**
 * Пересчитывает одну длительность (в минутах и секундах) с учётом коэффициента.
 * @param {number} minutes
 * @param {number} seconds
 * @param {number} ratio — из timeRatio()
 * @returns {{minutes: number, seconds: number}}
 */
const correctDuration = (minutes, seconds, ratio) => {
  const totalSeconds = (minutes || 0) * 60 + (seconds || 0);
  const newTotal = Math.round(totalSeconds * ratio);
  return {
    minutes: Math.floor(newTotal / 60),
    seconds: newTotal % 60,
  };
};

/**
 * Применяет температурную коррекцию к массиву этапов таймера.
 * По умолчанию корректируется только этап "Проявитель"
 * (у него key === "developer" или "firstDeveloper" — для E-6).
 *
 * @param {Array} stages — массив этапов (как в TimerPreset.stages / recipe.timer_stages)
 * @param {number} baseTemp
 * @param {number} targetTemp
 * @param {{q10?: number, onlyDeveloper?: boolean, developerKeys?: string[]}} options
 * @returns {Array} новый массив с пересчитанными минутами/секундами
 */
export const applyTemperatureToStages = (
  stages,
  baseTemp,
  targetTemp,
  {
    q10 = Q10.bw,
    onlyDeveloper = true,
    developerKeys = ["developer", "firstDeveloper"],
  } = {}
) => {
  if (!Array.isArray(stages) || baseTemp === targetTemp) {
    return stages;
  }

  const ratio = timeRatio(baseTemp, targetTemp, q10);

  return stages.map((stage) => {
    if (onlyDeveloper && !developerKeys.includes(stage.key)) {
      return stage;
    }
    const corrected = correctDuration(stage.minutes, stage.seconds, ratio);
    return { ...stage, ...corrected };
  });
};