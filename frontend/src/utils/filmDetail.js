// frontend/src/utils/filmDetail.js
// Вторая строка ячейки «Плёнка»: формат и число кадров.
//
// Формат и кадры необязательны — у старых записей их нет, поэтому строка
// собирается из того, что заполнено, и не занимает места, если пусто.

/**
 * Подпись формата плёнки для интерфейса.
 *
 * @param {string} value код формата («135», «120», «sheet»)
 * @param {(key: string) => string} t функция перевода
 * @returns {string} пустая строка, если формат не указан
 */
export const formatFilmFormat = (value, t) => {
  if (!value) return "";
  if (value === "135") return t("films.format.135short");
  if (value === "sheet") return t("films.format.sheet");
  return value;
};

/**
 * Полная подпись формата для фильтров и чипов: «135 (35 мм)», «Листовая».
 *
 * @param {string} value код формата
 * @param {(key: string) => string} t функция перевода
 * @returns {string}
 */
export const formatFilmFormatFull = (value, t) => {
  if (!value) return "";
  if (value === "135") return t("films.format.135full");
  if (value === "sheet") return t("films.format.sheet");
  return value;
};

/**
 * «135 (35мм) · 36 кд.» — то, что видно под названием плёнки.
 *
 * @param {{film_format?: string, frames?: number|null}} item запись скана или черновик
 * @param {(key: string, options?: object) => string} t функция перевода
 * @returns {string}
 */
export const filmDetails = (item, t) => {
  const parts = [];
  const format = formatFilmFormat(item?.film_format, t);
  if (format) parts.push(format);
  if (item?.frames) {
    parts.push(t("scans.catalog.table.framesShort", { count: item.frames }));
  }
  return parts.join(" · ");
};
