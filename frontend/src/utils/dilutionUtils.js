// frontend\src\utils\dilutionUtils.js
const RATIO_RE = /^\d+(?:[.,]\d+)?(?:\s*[+:]\s*\d+(?:[.,]\d+)?)+$/;

export const normalizeDilution = (value) => {
  if (value === null || value === undefined) return "";
  const text = String(value).trim().replace(/\s+/g, " ");
  if (!text) return "";
  if (!RATIO_RE.test(text)) return text;
  return text
    .split(/\s*[+:]\s*/)
    .map((part) => part.replace(",", "."))
    .join("+");
};

export const formatDilution = (value, fallback = "—") =>
  normalizeDilution(value) || fallback;
