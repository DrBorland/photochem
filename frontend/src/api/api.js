// frontend\src\api\api.js
import axios from "axios";
import { toast } from "react-toastify";
import i18n from "../i18n";
import { setServerAvailable } from "./serverStatus";
import {
  AUTH_TOKEN_STORAGE_KEY,
  getStoredAuthTokens,
} from "../utils/authStorage";

const getToken = getStoredAuthTokens;

// Отменённый запрос (AbortSignal от React Query: уход со страницы, очистка
// кэша при выходе) — не сбой сети: ответа нет, но сервер и не отказывал.
// Иначе такой запрос включал бы баннер «Сервер временно недоступен».
const isCanceled = (error) =>
  error?.code === "ERR_CANCELED" ||
  error?.name === "CanceledError" ||
  error?.name === "AbortError";

const isNetworkError = (error) =>
  !isCanceled(error) &&
  (error?.code === "ERR_NETWORK" ||
    error?.code === "ECONNABORTED" ||
    error?.message === "Network Error" ||
    !error?.response);

const api = axios.create({
  baseURL: "/api",
  timeout: 30000,
});

// 429 — исчерпан лимит частоты запросов. Без подсказки это выглядит как
// поломка приложения: данные «перестают приходить», хотя сервер жив.
// Показываем один тост на пачку запросов; счётчики сбрасываются сами
// (или командой `python manage.py reset_throttle`).
let lastThrottleNotice = 0;
const notifyThrottled = () => {
  const now = Date.now();
  if (now - lastThrottleNotice < 5000) return;
  lastThrottleNotice = now;
  toast.warning(i18n.t("errors.tooManyRequests"), { toastId: "api-throttled" });
};

// 401 после обновления токена: сессия браузера (общая с админкой) могла
// завершиться или сменить пользователя. Пик параллельных запросов не должен
// порождать лавину пересинхронизаций — шлём событие не чаще раза в 1.5 с.
let lastUnauthorizedNotice = 0;
const notifyUnauthorized = () => {
  const now = Date.now();
  if (now - lastUnauthorizedNotice < 1500) return;
  lastUnauthorizedNotice = now;
  window.dispatchEvent(new Event("photochem:unauthorized"));
};

api.interceptors.request.use(
  (config) => {
    const token = getToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token.access}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

axios.defaults.withCredentials = true;

api.interceptors.response.use(
  (response) => {
    setServerAvailable(true);
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const url = originalRequest?.url || "";

    if (isCanceled(error)) {
      return Promise.reject(error);
    }

    if (isNetworkError(error)) {
      setServerAvailable(false);
      return Promise.reject(error);
    }

    setServerAvailable(true);

    if (url.includes("/token/") || !getToken()) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && originalRequest && !originalRequest._isRetry) {
      originalRequest._isRetry = true;
      try {
        const response = await axios.post(
          `/api/token/refresh/`,
          {},
          { withCredentials: true, timeout: 15000 }
        );
        localStorage.setItem(
          AUTH_TOKEN_STORAGE_KEY,
          JSON.stringify(response.data)
        );
        return api(originalRequest);
      } catch (refreshError) {
        if (isCanceled(refreshError)) {
          return Promise.reject(refreshError);
        }
        if (isNetworkError(refreshError)) {
          setServerAvailable(false);
          return Promise.reject(refreshError);
        }
        // Сессия браузера (общая с админкой) завершена или в ней другой
        // пользователь: AuthContext пересинхронизируется по ней — либо
        // войдёт под её пользователем, либо выйдет локально.
        notifyUnauthorized();
        return Promise.reject(refreshError);
      }
    }

    if (error.response?.status === 401) {
      // Повторный 401 после обновления токена — тоже повод
      // пересинхронизироваться с сессией браузера.
      notifyUnauthorized();
    }

    if (error.response?.status === 429) {
      notifyThrottled();
    }

    return Promise.reject(error);
  }
);

export default api;