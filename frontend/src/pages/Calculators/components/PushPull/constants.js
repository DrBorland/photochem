// frontend/src/pages/Calculators/components/PushPull/constants.js
export const DEFAULT_VALUES = {
  filmIso: 400,
  shotEi: 800,
  baseTime: "10:00",
  factor: "1.4",
};

// Кнопки-пресеты коэффициента: столько времени добавляет каждый стоп push.
export const FACTOR_PRESETS = [
  { id: "soft", value: "1.3" },
  { id: "normal", value: "1.4" },
  { id: "hard", value: "1.5" },
];
