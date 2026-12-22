// frontend/src/setupTests.js
// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// Node 24+ объявляет собственный WebStorage-глобал: без флага
// --localstorage-file его геттер возвращает undefined и перекрывает
// реализацию jsdom. Vitest 2 не копирует localStorage из window, потому что
// ключ уже существует в globalThis (см. getWindowKeys в его jsdom-окружении),
// поэтому в тестах window.localStorage оказывается undefined. Тесты
// рассчитывают на рабочий localStorage — подставляем минимальную реализацию
// в памяти. sessionStorage у jsdom остаётся своим.
if (!window.localStorage) {
  const store = new Map();
  const storage = {
    get length() {
      return store.size;
    },
    key: (index) => Array.from(store.keys())[index] ?? null,
    getItem: (key) => (store.has(String(key)) ? store.get(String(key)) : null),
    setItem: (key, value) => {
      store.set(String(key), String(value));
    },
    removeItem: (key) => {
      store.delete(String(key));
    },
    clear: () => {
      store.clear();
    },
  };

  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: storage,
  });
}


// Тесты ожидают русскую локаль по умолчанию: jsdom отдаёт navigator.language
// 'en-US', и без этого i18next включил бы английский в существующих тестах.
window.localStorage.setItem('photochem_lang', 'ru');

// Data-router (createMemoryRouter/RouterProvider) создаёт Request с
// AbortSignal. В jsdom AbortSignal из другого realm, и undici отвечает
// «Expected signal to be an instance of AbortSignal». Для тестов сигнал не
// нужен — отдаём Request без него.
if (typeof globalThis.Request === "function") {
  const NativeRequest = globalThis.Request;
  globalThis.Request = class Request extends NativeRequest {
    constructor(input, init = {}) {
      const { signal: _signal, ...rest } = init || {};
      super(input, rest);
    }
  };
}

// Инициализируем i18next до того, как тесты импортируют компоненты
// (в приложении это делает src/index.js). Динамический импорт нужен, чтобы
// localStorage выставился раньше детекции языка.
await import('./i18n');
