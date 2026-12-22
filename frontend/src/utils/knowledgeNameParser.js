// frontend/src/utils/knowledgeNameParser.js
// Разбор названия техники в поля карточки.
//
// Это подсказка, а не источник истины: значения подставляются только в
// пустые поля и всегда остаются редактируемыми. Правила — эвристические,
// поэтому сознательно разбираем лишь то, что в названиях пишут устойчиво:
//   * объектив — фокусное расстояние, максимальная диафрагма, тип;
//   * камера   — бренд (первое слово).
// Год выпуска, формат и серийник из названия не выводятся.

const APERTURE_MIN = 0.5;
const APERTURE_MAX = 32;
const FOCAL_MIN = 4;
const FOCAL_MAX = 1200;

const normalizeName = (value) =>
  (value || "")
    .replace(/,/g, ".")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

const toNumber = (value) => {
  const number = Number.parseFloat(String(value).replace(",", "."));
  return Number.isFinite(number) ? number : null;
};

const isValidFocal = (value) =>
  Number.isInteger(value) && value >= FOCAL_MIN && value <= FOCAL_MAX;

const isValidAperture = (value) =>
  value !== null && value >= APERTURE_MIN && value <= APERTURE_MAX;

/**
 * Разбирает название объектива.
 *
 * Понимает «Nikkor 85 1.8», «Nikon Nikkor 85mm f/1.8», «Юпитер-37А 135/3.5»,
 * «Canon FD 28-70mm 3.5-4.5». Если в названии нет однозначных чисел,
 * возвращает пустой объект — лучше ничего не подставить, чем подставить
 * неверное («Helios 44-2» — это индекс модели, а не 44 мм).
 *
 * @param {string} rawName
 * @returns {{focal_min?: number, focal_max?: number,
 *            aperture_min?: number, aperture_max?: number,
 *            lens_type?: string}}
 */
export const parseLensName = (rawName) => {
  const result = {};
  let rest = normalizeName(rawName);

  // 1. Диафрагма с явной меткой: f/1.8, F/2,8, f/3.5-4.5
  const markedAperture = rest.match(
    /\bf\s*\/\s*(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/i
  );
  if (markedAperture) {
    const first = toNumber(markedAperture[1]);
    const second = markedAperture[2] ? toNumber(markedAperture[2]) : null;
    if (isValidAperture(first) && isValidAperture(second ?? first)) {
      if (second !== null && second !== first) {
        result.aperture_min = Math.min(first, second);
        result.aperture_max = Math.max(first, second);
      } else {
        result.aperture_max = first;
      }
    }
    rest = rest.replace(markedAperture[0], " ");
  }

  // 2. Фокусное с единицами: 85mm, 28-70mm
  const withMillimetres = rest.match(
    /(\d{1,4})(?:\s*-\s*(\d{1,4}))?\s*mm\b/i
  );
  if (withMillimetres) {
    const min = toNumber(withMillimetres[1]);
    const max = withMillimetres[2] ? toNumber(withMillimetres[2]) : min;
    if (isValidFocal(min) && isValidFocal(max)) {
      result.focal_min = Math.min(min, max);
      result.focal_max = Math.max(min, max);
    }
    rest = rest.replace(withMillimetres[0], " ");
  }

  // 3. Пара в конце: «85 1.8» или «24-70 2.8»
  if (result.focal_min === undefined) {
    const trailingPair = rest.match(
      /(?:^|\s)(\d{1,4})(?:\s*-\s*(\d{1,4}))?\s+(\d(?:\.\d+)?)\s*$/
    );
    if (trailingPair) {
      const min = toNumber(trailingPair[1]);
      const max = trailingPair[2] ? toNumber(trailingPair[2]) : min;
      const aperture = toNumber(trailingPair[3]);
      if (isValidFocal(min) && isValidFocal(max)) {
        result.focal_min = Math.min(min, max);
        result.focal_max = Math.max(min, max);
        if (result.aperture_max === undefined && isValidAperture(aperture)) {
          result.aperture_max = aperture;
        }
      }
    }
  }

  // 4. Форма «фокусное/диафрагма»: 135/3.5
  if (result.focal_min === undefined) {
    const slashForm = rest.match(/(\d{1,4})\s*\/\s*(\d+(?:\.\d+)?)/);
    if (slashForm) {
      const focal = toNumber(slashForm[1]);
      const aperture = toNumber(slashForm[2]);
      if (isValidFocal(focal)) {
        result.focal_min = focal;
        result.focal_max = focal;
      }
      if (result.aperture_max === undefined && isValidAperture(aperture)) {
        result.aperture_max = aperture;
      }
    }
  }

  // 5. Диапазон диафрагм в конце: «3.5-4.5»
  //    Граница слова важна: иначе «Helios 44-2» даст ложные 4-2.
  if (result.aperture_max === undefined) {
    const apertureRange = rest.match(
      /(?:^|\s)(\d(?:\.\d+)?)\s*-\s*(\d(?:\.\d+)?)\s*$/
    );
    if (apertureRange) {
      const first = toNumber(apertureRange[1]);
      const second = toNumber(apertureRange[2]);
      if (isValidAperture(first) && isValidAperture(second)) {
        // У зума диафрагма «плавает»: от значения на коротком конце до
        // значения на длинном. Оба нужны для подписи f/3.5–4.5.
        result.aperture_min = Math.min(first, second);
        result.aperture_max = Math.max(first, second);
      }
    }
  }

  if (result.focal_min !== undefined && result.focal_max !== undefined) {
    result.lens_type = result.focal_max > result.focal_min ? "zoom" : "prime";
  }

  return result;
};

/**
 * Разбирает название камеры. Надёжно выводится только бренд — первое слово
 * перед моделью («Nikon FM2» → Nikon). Год и формат из названия не следуют.
 *
 * @param {string} rawName
 * @returns {{brand?: string}}
 */
export const parseCameraName = (rawName) => {
  const result = {};
  const match = normalizeName(rawName).match(
    /^([A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё'-]*)\s+\S/
  );
  if (match) {
    result.brand = match[1];
  }
  return result;
};

export const parseGearName = (kind, rawName) =>
  kind === "lens" ? parseLensName(rawName) : parseCameraName(rawName);

/**
 * Подставляет разобранные значения в поля формы.
 *
 * @param {object} form текущие значения формы
 * @param {object} parsed результат parseGearName
 * @param {{overwrite?: boolean}} [options] overwrite — переписать уже заполненные
 *   поля (так работает кнопка «Заполнить поля из названия»: пользователь мог
 *   поменять название, и старое значение уже неактуально)
 * @returns {{next: object, changed: string[]}}
 */
export const fillEmptyFields = (form, parsed, { overwrite = false } = {}) => {
  const next = { ...form };
  const changed = [];

  Object.entries(parsed || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    const current = next[key];
    const isEmpty = current === undefined || current === null || current === "";
    if (!isEmpty && !overwrite) return;
    const nextValue = String(value);
    if (String(current) !== nextValue) {
      changed.push(key);
    }
    next[key] = nextValue;
  });

  return { next, changed };
};
