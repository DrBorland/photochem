// frontend/src/utils/filmExpiry.js
// Срок годности плёнки указывают месяцем и годом — как на коробке (ММ/ГГГГ).
// В БД при этом хранится дата, поэтому договариваемся: плёнка годна **весь**
// указанный месяц, то есть до его последнего дня. Так фильтры и подсветка
// «просрочено» на бэкенде работают без изменения схемы.

/** '2027-05-31' → '2027-05' (для <input type="month">). */
export const monthFromDate = (value) =>
  value ? String(value).slice(0, 7) : "";

/** '2027-05-31' | '2027-05' → '2027-05'. */
export const monthPart = (value) => (value ? String(value).slice(0, 7) : "");

/**
 * '2027-05' → '2027-05-31' — последний день месяца.
 * Возвращает null, если месяц не задан: пустое поле должно уходить как null.
 */
export const monthToDate = (value) => {
  const month = monthPart(value);
  if (month.length < 7) return null;
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return null;
  // Нулевой день следующего месяца — последний день текущего.
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${String(lastDay).padStart(2, "0")}`;
};

/** Первое число месяца — для фильтра «срок от». */
export const monthToFirstDate = (value) => {
  const month = monthPart(value);
  return month.length === 7 ? `${month}-01` : null;
};

/** '2027-05' → '05/2027' — то, что видно в таблице. */
export const formatExpiryMonth = (value) => {
  const month = monthPart(value);
  if (month.length < 7) return "";
  const [year, monthNumber] = month.split("-");
  return `${monthNumber}/${year}`;
};

/**
 * Просрочена ли плёнка: месяц уже прошёл (внутри месяца — ещё годна).
 */
export const isExpiredMonth = (value, today = new Date()) => {
  const month = monthPart(value);
  if (month.length < 7) return false;
  const [year, monthNumber] = month.split("-").map(Number);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  return (
    year < currentYear || (year === currentYear && monthNumber < currentMonth)
  );
};
