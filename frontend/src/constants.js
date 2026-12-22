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
