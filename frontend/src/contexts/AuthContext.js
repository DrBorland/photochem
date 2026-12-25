// frontend\src\contexts\AuthContext.js
import { createContext, useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { jwtDecode } from "jwt-decode";
import axios from "axios";
import api from "../api/api";
import { toast } from "react-toastify";
import Loader from "../components/Loader";
import i18n from "../i18n";
import {
  AUTH_TOKEN_STORAGE_KEY,
  getStoredAuthTokens,
} from "../utils/authStorage";
import {
  clearPendingLanguage,
  getPendingLanguage,
} from "../utils/languageSync";
import {
  DEFAULT_CURRENCY,
  normalizeCurrency,
} from "../utils/currency";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PROFILE_QUERY_KEY } from "../queryClient";
import { TOTP_LOGIN_API } from "../constants";

const AuthContext = createContext({
  isAuthenticated: false,
  setAuth: () => {},
  loginUser: async () => {},
  verifyTotpLogin: async () => {},
  logoutUser: async () => {},
  authTokens: null,
  loading: true,
  username: null,
  email: "",
  first_name: null,
  last_name: null,
  setUsername: () => {},
  isSuperuser: false,
  updateUserData: () => {},
  currency: DEFAULT_CURRENCY,
  setCurrency: () => {},
});

const AUTH_CHECK_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 часов (lifetime refresh)

const isNetworkError = (error) =>
  error?.code === "ERR_NETWORK" ||
  error?.code === "ECONNABORTED" ||
  error?.message === "Network Error" ||
  !error?.response;

const isAccessValid = (token, marginSec = 60) => {
  if (!token?.access) return false;
  try {
    const decoded = jwtDecode(token.access);
    return decoded.exp * 1000 > Date.now() + marginSec * 1000;
  } catch {
    return false;
  }
};

const wasRecentlyAuthenticated = () => {
  if (!localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)) return false;
  const ts = parseInt(localStorage.getItem("auth_last_check") || "0", 10);
  return Date.now() - ts < AUTH_CHECK_MAX_AGE_MS;
};

const applyDecodedUser = (decoded, updateUserData) => {
  updateUserData({
    username: decoded.username || decoded.name,
    first_name: decoded.first_name || "",
    last_name: decoded.last_name || "",
    is_superuser: decoded.is_superuser || false,
  });
};

export const AuthProvider = ({ children }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const initialTokens = getStoredAuthTokens();
  const initialAccessValid = isAccessValid(initialTokens);
  const initialOptimistic = !navigator.onLine && wasRecentlyAuthenticated();

  const [isAuthenticated, setAuth] = useState(initialAccessValid || initialOptimistic);
  const [loading, setLoading] = useState(!initialAccessValid && !initialOptimistic);
  const [authTokens, setAuthTokens] = useState(initialTokens);
  const [username, setUsername] = useState(localStorage.getItem("username") || null);
  const [email, setEmail] = useState(localStorage.getItem("email") || "");
  const [first_name, setFirstName] = useState(localStorage.getItem("first_name") || null);
  const [last_name, setLastName] = useState(localStorage.getItem("last_name") || null);
  const [isSuperuser, setIsSuperuser] = useState(localStorage.getItem("isSuperuser") === "true");
  const [currency, setCurrencyState] = useState(
    normalizeCurrency(localStorage.getItem("currency") || DEFAULT_CURRENCY)
  );

  const setCurrency = useCallback((value) => {
    const next = normalizeCurrency(value);
    setCurrencyState(next);
    try {
      window.localStorage.setItem("currency", next);
    } catch {
      // Приватный режим — просто не запомним выбор.
    }
  }, []);

  const navigate = useNavigate();

  const updateUserData = useCallback((data) => {
    if (data.username !== undefined && data.username !== null) {
      setUsername(data.username);
      localStorage.setItem("username", data.username);
    }
    if (data.email !== undefined && data.email !== null) {
      const nextEmail = data.email;
      setEmail(nextEmail);
      if (nextEmail) {
        localStorage.setItem("email", nextEmail);
      } else {
        localStorage.removeItem("email");
      }
    }
    if (data.first_name !== undefined && data.first_name !== null) {
      setFirstName(data.first_name);
      localStorage.setItem("first_name", data.first_name);
    }
    if (data.last_name !== undefined && data.last_name !== null) {
      setLastName(data.last_name);
      localStorage.setItem("last_name", data.last_name);
    }
    if (data.is_superuser !== undefined) {
      setIsSuperuser(data.is_superuser);
      localStorage.setItem("isSuperuser", data.is_superuser ? "true" : "false");
    }
  }, []);

  const logoutUser = async () => {
    try {
      await api.post(`/LogoutUser/`, {}, { withCredentials: true });
    } catch (error) {
      console.error("Logout failed:", error);
    } finally {
      setAuthTokens(null);
      setAuth(false);
      setUsername(null);
      setEmail("");
      setFirstName(null);
      setLastName(null);
      setIsSuperuser(false);
      setCurrency(DEFAULT_CURRENCY);
      localStorage.clear();
      setLoading(false);
      navigate("/", { replace: true });
    }
  };

  // Общий финал успешного входа: не важно, пароль это был или второй фактор.
  const applyLoginSuccess = useCallback(
    (data) => {
      setAuthTokens(data);
      const decoded = jwtDecode(data.access);
      applyDecodedUser(decoded, updateUserData);
      updateUserData({ email: data.email || "" });
      setAuth(true);
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, JSON.stringify(data));
      localStorage.setItem("auth_last_check", String(Date.now()));
      navigate("/", { replace: true });
    },
    [navigate, updateUserData]
  );

  const loginUser = async (e, setIsLoading) => {
    e.preventDefault();
    const target = e.target;
    setIsLoading(true);

    try {
      const response = await api.post(
        `/token/`,
        {
          username: target.username.value,
          password: target.password.value,
        },
        { withCredentials: true }
      );

      if (response.status === 200) {
        // Второй фактор: пароль верный, но токенов сервер не выдал —
        // возвращаем вызов, чтобы страница входа попросила код.
        if (response.data?.otp_required) {
          return {
            ok: false,
            code: "otp_required",
            challenge: response.data.challenge || "",
          };
        }
        applyLoginSuccess(response.data);
      } else {
        toast.error(t("login.errors.invalidCredentials"));
      }
    } catch (error) {
      console.error("Login failed:", error);
      if (
        error.response?.status === 403 &&
        error.response?.data?.code === "email_not_verified"
      ) {
        // Аккаунт не активирован: страница входа покажет подсказку и кнопку
        // повторной отправки письма вместо «неверные данные».
        return {
          ok: false,
          code: "email_not_verified",
          email: error.response?.data?.email || "",
        };
      }
      if (error.response?.status === 429) {
        toast.error(t("login.errors.tooManyAttempts"));
      } else if (isNetworkError(error)) {
        toast.error(t("login.errors.noConnection"));
      } else {
        toast.error(t("login.errors.loginFailed"));
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Второй шаг входа: код из аутентификатора или резервный код.
  // challenge получен от /token/ и живёт 5 минут.
  const verifyTotpLogin = async (challenge, code, setIsLoading) => {
    setIsLoading?.(true);
    try {
      const response = await api.post(
        TOTP_LOGIN_API,
        { challenge, code },
        { withCredentials: true }
      );
      if (response.status === 200) {
        applyLoginSuccess(response.data);
        return { ok: true };
      }
      return { ok: false, code: "invalid_code" };
    } catch (error) {
      const errorCode = error.response?.data?.code;
      console.error("TOTP login failed:", error);
      if (
        error.response?.status === 403 &&
        errorCode === "email_not_verified"
      ) {
        return {
          ok: false,
          code: "email_not_verified",
          email: error.response?.data?.email || "",
        };
      }
      if (error.response?.status === 429) {
        return { ok: false, code: "too_many_attempts" };
      }
      if (isNetworkError(error)) {
        return { ok: false, code: "no_connection" };
      }
      return { ok: false, code: errorCode || "invalid_code" };
    } finally {
      setIsLoading?.(false);
    }
  };

  const checkAuth = useCallback(async () => {
    const storedTokens = getStoredAuthTokens();

    // Fast path: access валиден — восстанавливаем без сети
    if (isAccessValid(storedTokens)) {
      try {
        const decoded = jwtDecode(storedTokens.access);
        applyDecodedUser(decoded, updateUserData);
        setAuthTokens(storedTokens);
        setAuth(true);
        setLoading(false);
        return;
      } catch (e) {
        console.warn("[auth] Failed to decode access token:", e);
      }
    }

    // Slow path: refresh через bare axios (не через api — без интерсепторов)
    try {
      const response = await axios.post(
        "/api/token/refresh/",
        {},
        { withCredentials: true, timeout: 5000 }
      );
      if (response.status === 200) {
        const data = response.data;
        setAuthTokens(data);
        setAuth(true);
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, JSON.stringify(data));
        localStorage.setItem("auth_last_check", String(Date.now()));
        const decoded = jwtDecode(data.access);
        applyDecodedUser(decoded, updateUserData);
      }
    } catch (error) {
      if (isNetworkError(error)) {
        // Сеть/бэк недоступны — НЕ разлогиниваем
        console.log("[auth] Network error during refresh; keeping auth state");
        if (wasRecentlyAuthenticated()) {
          setAuth(true);
        }
      } else if (error.response?.status === 401 || error.response?.status === 403) {
        // Refresh реально истёк — logout
        console.log("[auth] Refresh token expired; logging out");
        localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
        localStorage.removeItem("username");
        localStorage.removeItem("email");
        localStorage.removeItem("first_name");
        localStorage.removeItem("last_name");
        localStorage.removeItem("isSuperuser");
        localStorage.removeItem("auth_last_check");
        clearPendingLanguage();
        setAuth(false);
        setAuthTokens(null);
        setUsername(null);
        setEmail("");
        setFirstName(null);
        setLastName(null);
        setIsSuperuser(false);
        setCurrency(DEFAULT_CURRENCY);
      } else {
        // 500 и прочее — не разлогиниваем
        console.warn("[auth] Unexpected refresh error:", error);
        if (wasRecentlyAuthenticated()) {
          setAuth(true);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [updateUserData, setCurrency]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Профиль (валюта и язык интерфейса): тот же кэш, что у страницы профиля,
  // поэтому второй запрос при открытии профиля не уходит.
  const profileQuery = useQuery({
    queryKey: PROFILE_QUERY_KEY,
    enabled: Boolean(isAuthenticated) && !getPendingLanguage(),
    queryFn: async ({ signal }) =>
      (await api.get("/profile/", { signal })).data || {},
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const profile = profileQuery.data;
    if (!profile) return;
    if (profile.currency) setCurrency(profile.currency);
    if (profile.language && profile.language !== i18n.resolvedLanguage) {
      i18n.changeLanguage(profile.language);
    }
    // Имя для навбара берём из профиля, а не из claims токена: после смены
    // имени/фамилии в профиле токен остаётся прежним до следующего входа, и
    // старое имя иначе возвращалось бы при каждой перезагрузке страницы.
    updateUserData({
      username: profile.username,
      email: profile.email,
      first_name: profile.first_name ?? "",
      last_name: profile.last_name ?? "",
      is_superuser: profile.is_superuser,
    });
  }, [profileQuery.data, setCurrency, updateUserData]);

  // Незавершённая смена языка: повторяем PUT и обновляем кэш профиля,
  // иначе профиль перебил бы выбор пользователя.
  useEffect(() => {
    if (!isAuthenticated) return undefined;

    const pendingLanguage = getPendingLanguage();
    if (!pendingLanguage) return undefined;

    let cancelled = false;
    api
      .put("/profile/", { language: pendingLanguage })
      .then((response) => {
        if (cancelled) return;
        clearPendingLanguage();
        if (response.data?.currency) setCurrency(response.data.currency);
        if (pendingLanguage !== i18n.resolvedLanguage) {
          i18n.changeLanguage(pendingLanguage);
        }
        queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY });
      })
      .catch(() => {
        // Оставляем локальный выбор и повторяем при следующем входе.
        if (!cancelled && pendingLanguage !== i18n.resolvedLanguage) {
          i18n.changeLanguage(pendingLanguage);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, setCurrency, queryClient]);

  const value = {
    isAuthenticated,
    setAuth,
    loginUser,
    verifyTotpLogin,
    logoutUser,
    authTokens,
    loading,
    username,
    email,
    first_name,
    last_name,
    setUsername,
    isSuperuser,
    updateUserData,
    currency,
    setCurrency,
  };

  return (
    <AuthContext.Provider value={value}>
      {loading ? <Loader /> : children}
    </AuthContext.Provider>
  );
};

export default AuthContext;