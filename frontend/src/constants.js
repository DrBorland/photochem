// frontend\src\constants.js
export const APP_NAME = "Фотохимия";
export const APP_VERSION = import.meta.env.VITE_APP_VERSION || "0.0.0.0";

export const GET_REGISTER_API = `/register/`;
export const SCANS_API = "/scans/";
export const FILMS_API = "/materials/films/";
export const CHEMICALS_API = "/materials/chemicals/";
export const CHEMICAL_TYPES_API = "/materials/chemical-types/";
export const KNOWLEDGE_API = "/knowledge/";

// Страницы входа: открыта ли регистрация, требуется ли подтверждение email.
export const AUTH_CONFIG_API = "/auth-config/";
// Подтверждение email и восстановление доступа
export const VERIFY_EMAIL_API = "/verify-email/";
export const RESEND_VERIFICATION_API = "/resend-verification/";
export const PASSWORD_RESET_API = "/password-reset/";
export const PASSWORD_RESET_CONFIRM_API = "/password-reset/confirm/";

// Двухфакторная защита (TOTP): код из аутентификатора.
// Второй шаг входа — после /token/ с ответом otp_required.
export const TOTP_LOGIN_API = "/token/totp/";
// Единая сессия браузера с /admin/: токены по активной Django-сессии
// (вход в админку → приложение входит без пароля) и сверка личности.
export const AUTH_SESSION_API = "/token/session/";
export const AUTH_SESSION_STATE_API = "/session-state/";
// Настройки в профиле.
export const TOTP_API = "/totp/";
export const TOTP_SETUP_API = "/totp/setup/";
export const TOTP_CONFIRM_API = "/totp/confirm/";
export const TOTP_RECOVERY_CODES_API = "/totp/recovery-codes/";
export const TOTP_DISABLE_API = "/totp/disable/";
// Смена пароля в профиле (своя кнопка, отдельно от PUT /profile/).
export const PROFILE_PASSWORD_API = "/profile/password/";
