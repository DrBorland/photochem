// frontend\src\utils\pushPullUtils.js
// Push/pull: одна формула для калькулятора, таймера и бейджей.
//
// Стопы считаются от экспозиции: EI (exposure index) — на какой
// чувствительности реально снимали. EI вдвое больше номинального ISO — это
// push +1 стоп (недодержка на стоп, компенсируем проявкой).
//
// Время растёт как k^stops: 1.3 — мягкий push, 1.4 — обычный, 1.5 — жёсткий.
// Для pull (stops < 0) коэффициент меньше единицы, время уменьшается.
import { formatDuration, parseDuration } from "./timeUtils";

export const PUSH_FACTORS = {
  soft: 1.3,
  normal: 1.4,
  hard: 1.5,
};

export const DEFAULT_PUSH_FACTOR = PUSH_FACTORS.normal;

// Больше ±5 стопов на практике не бывает; сервер тоже это проверяет.
export const MAX_PUSH_STOPS = 5;

const isPositiveNumber = (value) =>
  Number.isFinite(value) && value > 0;

/**
 * Сколько стопов между номинальным ISO и EI съёмки.
 * EI = ISO → 0; EI вдвое больше → +1; вдвое меньше → −1.
 *
 * @returns {number|null} null, если данные неполные или некорректные
 */
export const stopsFromExposureIndex = (iso, ei) => {
  const nominal = Number(iso);
  const exposure = Number(ei);
  if (!isPositiveNumber(nominal) || !isPositiveNumber(exposure)) return null;
  const stops = Math.log2(exposure / nominal);
  // Округляем до 0.1 стопа: 1/3 стопа на глаз всё равно не отличить.
  return Math.round(stops * 10) / 10;
};

/** EI, соответствующий числу стопов от номинального ISO (для подсказок). */
export const exposureIndexForStops = (iso, stops) => {
  const nominal = Number(iso);
  const value = Number(stops);
  if (!isPositiveNumber(nominal) || !Number.isFinite(value)) return null;
  return Math.round(nominal * Math.pow(2, value));
};

/**
 * Множитель времени проявки для заданного числа стопов.
 * Push (stops > 0) — дольше, pull (stops < 0) — короче.
 */
export const pushTimeRatio = (stops, factor = DEFAULT_PUSH_FACTOR) => {
  const value = Number(stops);
  const k = Number(factor);
  if (!Number.isFinite(value) || value === 0) return 1;
  // Коэффициент ≤ 1 не имеет физического смысла (push не удлинял бы время).
  if (!Number.isFinite(k) || k <= 1) return 1;
  return Math.pow(k, value);
};

/**
 * Пересчитывает время ("MM:SS" или минуты) с учётом push/pull.
 * @returns {string} "MM:SS" (или исходная строка, если разобрать не удалось)
 */
export const applyPushToDuration = (
  value,
  stops,
  factor = DEFAULT_PUSH_FACTOR
) => {
  const parsed = parseDuration(value);
  if (!parsed) return value;
  const ratio = pushTimeRatio(stops, factor);
  if (ratio === 1) return formatDuration(value, String(value));
  const totalSeconds = Math.round((parsed.minutes * 60 + parsed.seconds) * ratio);
  return formatDuration(totalSeconds / 60, String(value));
};

/**
 * Применяет push/pull к массиву этапов таймера.
 * По умолчанию меняется только этап проявителя — фиксаж и промывку
 * push не трогает.
 *
 * @param {Array} stages — [{key, minutes, seconds, ...}]
 * @param {number} stops
 * @param {number} factor
 * @param {{onlyDeveloper?: boolean, developerKeys?: string[]}} options
 */
export const applyPushToStages = (
  stages,
  stops,
  factor = DEFAULT_PUSH_FACTOR,
  {
    onlyDeveloper = true,
    developerKeys = ["developer", "firstDeveloper"],
  } = {}
) => {
  if (!Array.isArray(stages)) return stages;
  const ratio = pushTimeRatio(stops, factor);
  if (ratio === 1) return stages;

  return stages.map((stage) => {
    if (onlyDeveloper && !developerKeys.includes(stage.key)) {
      return stage;
    }
    const totalSeconds = Math.round(
      ((Number(stage.minutes) || 0) * 60 + (Number(stage.seconds) || 0)) * ratio
    );
    return {
      ...stage,
      minutes: Math.floor(totalSeconds / 60),
      seconds: totalSeconds % 60,
    };
  });
};

/** "push +2" / "pull −1" / "" — метка для бейджей в списках. */
export const formatPushStops = (stops) => {
  const value = Number(stops);
  if (!Number.isFinite(value) || value === 0) return "";
  return `${value > 0 ? "+" : "−"}${Math.abs(value)}`;
};
