// frontend\src\utils\timeUtils.js
const pad2 = (value) => String(value).padStart(2, "0");

// Канон отображения — MM:SS.
// Строки с ":" — минуты:секунды, числа/строки без ":" — десятичные минуты.
export const parseDuration = (value) => {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    const totalSeconds = Math.round(value * 60);
    return {
      minutes: Math.floor(totalSeconds / 60),
      seconds: totalSeconds % 60,
    };
  }

  const raw = String(value).trim().replace(",", ".");
  if (!raw) return null;

  if (raw.includes(":")) {
    const [minutesPart, secondsPart = "0"] = raw.split(":");
    const minutes = Number.parseInt(minutesPart, 10);
    const seconds = Number.parseInt(secondsPart, 10);
    if (
      !Number.isFinite(minutes) ||
      !Number.isFinite(seconds) ||
      minutes < 0 ||
      seconds < 0
    ) {
      return null;
    }
    return {
      minutes: minutes + Math.floor(seconds / 60),
      seconds: seconds % 60,
    };
  }

  const minutes = Number.parseFloat(raw);
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  const totalSeconds = Math.round(minutes * 60);
  return {
    minutes: Math.floor(totalSeconds / 60),
    seconds: totalSeconds % 60,
  };
};

export const formatDuration = (value, fallback = "—") => {
  const parsed = parseDuration(value);
  if (!parsed) return fallback;
  return `${parsed.minutes}:${pad2(parsed.seconds)}`;
};

export const formatStageTime = (minutes, seconds) =>
  `${Number(minutes) || 0}:${pad2(Number(seconds) || 0)}`;

export const durationToMinutes = (value) => {
  const parsed = parseDuration(value);
  if (!parsed) return null;
  return parsed.minutes + parsed.seconds / 60;
};

export const normalizeDurationInput = (value) =>
  formatDuration(value, value ? String(value).trim() : "");
