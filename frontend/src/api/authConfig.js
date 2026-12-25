// frontend/src/api/authConfig.js
// Режим входа на этом инстансе: открыта ли регистрация и требуется ли
// подтверждение email. Нужен страницам входа и регистрации, чтобы не
// показывать форму, которая всё равно ответит 403, и не обещать письмо,
// когда проверка выключена.
import api from "./api";
import { AUTH_CONFIG_API } from "../constants";

// «Всё как раньше»: если сервер недоступен, не блокируем вход.
const DEFAULTS = {
  registration_enabled: true,
  email_verification_required: false,
  // Двухфакторная защита доступна, пока сервер не сказал обратное:
  // без ответа auth-config лучше показать раздел, чем спрятать.
  totp_enabled: true,
};

let cached = null;
let pending = null;

export const authConfigDefaults = DEFAULTS;

export const loadAuthConfig = async ({ force = false } = {}) => {
  if (cached && !force) return cached;
  if (pending) return pending;

  pending = api
    .get(AUTH_CONFIG_API)
    .then((response) => {
      const data = response.data || {};
      cached = {
        registration_enabled: data.registration_enabled !== false,
        email_verification_required: Boolean(
          data.email_verification_required
        ),
        totp_enabled: data.totp_enabled !== false,
      };
      return cached;
    })
    .catch(() => DEFAULTS)
    .finally(() => {
      pending = null;
    });

  return pending;
};

// Для тестов: сбрасывает запомненный ответ.
export const resetAuthConfigCache = () => {
  cached = null;
  pending = null;
};
