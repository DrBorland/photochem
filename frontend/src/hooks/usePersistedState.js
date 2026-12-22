// frontend/src/hooks/usePersistedState.js
import { useEffect, useState } from "react";

// Префикс отделяет состояние интерфейса от токенов и прочих ключей.
export const PERSISTED_PREFIX = "photochem_ui_";

const isPlainObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype;

export const persistedKey = (key) => `${PERSISTED_PREFIX}${key}`;

/**
 * Чтение значения из localStorage.
 *
 * Если сохранён объект, он накладывается на значения по умолчанию: так новые
 * поля фильтров не ломают старое сохранённое состояние.
 */
export const readPersisted = (key, fallback) => {
  const defaultValue =
    typeof fallback === "function" ? fallback() : fallback;

  try {
    const raw = window.localStorage.getItem(persistedKey(key));
    if (raw === null) return defaultValue;

    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return defaultValue;
    if (isPlainObject(defaultValue) && isPlainObject(parsed)) {
      return { ...defaultValue, ...parsed };
    }
    return parsed;
  } catch (error) {
    console.warn(`[persisted] не удалось прочитать «${key}»`, error);
    return defaultValue;
  }
};

export const writePersisted = (key, value) => {
  try {
    window.localStorage.setItem(persistedKey(key), JSON.stringify(value));
  } catch (error) {
    console.warn(`[persisted] не удалось сохранить «${key}»`, error);
  }
};

/**
 * useState, который переживает перезагрузку и переходы по истории.
 *
 * Используется для состояния списков: страница пагинации, размер страницы,
 * выбранные фильтры. Источник истины остаётся в React-состоянии, localStorage —
 * только снимок для восстановления.
 *
 * `options.ignoreStored` — начать с `initialValue`, даже если в localStorage
 * есть сохранённое значение. Нужно для ссылок с фильтрами: страница из прошлой
 * сессии под новым фильтром может «сгореть» (404 «Invalid page»).
 */
const usePersistedState = (key, initialValue, options = {}) => {
  const { ignoreStored = false } = options;
  const [state, setState] = useState(() => {
    if (ignoreStored) {
      return typeof initialValue === "function" ? initialValue() : initialValue;
    }
    return readPersisted(key, initialValue);
  });

  useEffect(() => {
    writePersisted(key, state);
  }, [key, state]);

  return [state, setState];
};

export default usePersistedState;
