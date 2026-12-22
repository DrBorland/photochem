// frontend\src\api\serverStatus.js
// Глобальный признак доступности API.
// Нужен, чтобы показать мягкий баннер вместо пугающего тоста при недоступном бэке.

let serverAvailable = true;
const listeners = new Set();

export const getServerAvailable = () => serverAvailable;

export const setServerAvailable = (value) => {
  if (serverAvailable === value) return;
  serverAvailable = value;
  listeners.forEach((listener) => listener(value));
};

export const subscribeServerStatus = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};