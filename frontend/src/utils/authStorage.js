// frontend/src/utils/authStorage.js
// Единое место для ключа токена: его используют api.js, AuthContext и
// синхронизация языка. Так имя ключа не дублируется по коду.

export const AUTH_TOKEN_STORAGE_KEY = "access_token";

export const getStoredAuthTokens = () => {
  try {
    const raw = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.error("Error parsing authTokens from localStorage:", error);
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    return null;
  }
};

export const hasStoredAuth = () => Boolean(getStoredAuthTokens());

export default {
  AUTH_TOKEN_STORAGE_KEY,
  getStoredAuthTokens,
  hasStoredAuth,
};
