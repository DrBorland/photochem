// frontend\src\pages\Profile\Profile.js
import { useState, useEffect, useContext, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation, Trans } from "react-i18next";
import api from "../../api/api";
import { toast } from "react-toastify";
import AuthContext from "../../contexts/AuthContext";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import DataUnavailable from "../../components/DataUnavailable";
import LanguageSwitcher from "../../components/LanguageSwitcher";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PROFILE_QUERY_KEY } from "../../queryClient";
import {
  BiIdCard,
  BiGlobe,
  BiWorld,
  BiEnvelope,
  BiSave,
  BiShieldQuarter,
} from "react-icons/bi";
import NotificationSettings from "./NotificationSettings";
import TotpSettings from "./TotpSettings";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useAuthConfig } from "../../hooks/useAuthConfig";
import { RESEND_VERIFICATION_API } from "../../constants";
import { CURRENCY_OPTIONS, DEFAULT_CURRENCY } from "../../utils/currency";

const FALLBACK_TIMEZONES = [
  "UTC",
  "Europe/Moscow",
  "Europe/Kaliningrad",
  "Europe/Samara",
  "Asia/Yekaterinburg",
  "Asia/Omsk",
  "Asia/Krasnoyarsk",
  "Asia/Irkutsk",
  "Asia/Yakutsk",
  "Asia/Vladivostok",
  "Asia/Magadan",
  "Asia/Kamchatka",
];

const getBrowserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

const getAllTimezones = () => {
  let zones = [];
  try {
    if (typeof Intl.supportedValuesOf === "function") {
      zones = Intl.supportedValuesOf("timeZone");
    }
  } catch {
    // ignore
  }
  const set = new Set(zones);
  FALLBACK_TIMEZONES.forEach((z) => set.add(z));
  return Array.from(set).sort();
};

const Profile = () => {
  const { t } = useTranslation();
  const {
    isAuthenticated,
    username,
    email: contextEmail,
    first_name: contextFirstName,
    last_name: contextLastName,
    isSuperuser,
    logoutUser,
    authTokens,
    updateUserData,
    currency: contextCurrency,
    setCurrency,
  } = useContext(AuthContext);

  const [formData, setFormData] = useState({
    username: username || "",
    email: contextEmail || "",
    first_name: contextFirstName || "",
    last_name: contextLastName || "",
    timezone: "UTC",
    currency: contextCurrency || DEFAULT_CURRENCY,
  });
  const [savedEmail, setSavedEmail] = useState(contextEmail || "");
  const [passwordData, setPasswordData] = useState({
    old_password: "",
    new_password1: "",
    new_password2: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const authConfig = useAuthConfig();
  // Смена адреса: что именно произошло при последнем сохранении
  // ({ email, sent }), чтобы баннер говорил правду, а не «сохранено».
  const [emailVerificationNotice, setEmailVerificationNotice] = useState(null);
  const [isResendingVerification, setIsResendingVerification] = useState(false);

  usePageTitle("profile.title");

  const timezones = useMemo(() => getAllTimezones(), []);
  const browserTimezone = useMemo(() => getBrowserTimezone(), []);

  const displayName =
    [formData.first_name, formData.last_name].filter(Boolean).join(" ").trim() ||
    formData.username ||
    username ||
    t("profile.roles.user");

  const initials = useMemo(() => {
    const source =
      [formData.first_name, formData.last_name].filter(Boolean).join(" ") ||
      formData.username ||
      username ||
      "";
    const parts = source.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }, [formData.first_name, formData.last_name, formData.username, username]);

  // Профиль в кэше: ключ общий с провайдером авторизации, поэтому при открытии
  // страницы второй такой же запрос не уходит.
  const profileQuery = useQuery({
    queryKey: PROFILE_QUERY_KEY,
    enabled: isAuthenticated,
    queryFn: async ({ signal }) => {
      const { data } = await api.get("/profile/", {
        headers: { Authorization: `Bearer ${authTokens?.access}` },
        signal,
      });
      return data || {};
    },
  });

  const isProfileLoading = profileQuery.isLoading;
  const loadError =
    profileQuery.isError && profileQuery.error?.response?.status !== 401;

  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/login");
    }
  }, [isAuthenticated, navigate]);

  // Сервер → форма: заполняем поля, когда профиль пришёл или обновился.
  useEffect(() => {
    if (!profileQuery.data) return;

    const profileData = profileQuery.data;
    const nextEmail = (profileData.email || "").trim();
    setFormData({
      username: profileData.username || username || "",
      email: nextEmail,
      first_name: profileData.first_name || "",
      last_name: profileData.last_name || "",
      timezone: profileData.timezone || "UTC",
      currency: profileData.currency || DEFAULT_CURRENCY,
    });
    setSavedEmail(nextEmail);
  }, [profileQuery.data, username]);

  // 401 при загрузке профиля — сессия истекла, разлогиниваем.
  useEffect(() => {
    if (profileQuery.isError && profileQuery.error?.response?.status === 401) {
      logoutUser();
    }
  }, [profileQuery.isError, profileQuery.error, logoutUser]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handlePasswordChange = (e) => {
    setPasswordData({
      ...passwordData,
      [e.target.name]: e.target.value,
    });
  };

  const handleUseBrowserTimezone = () => {
    setFormData((prev) => ({ ...prev, timezone: browserTimezone }));
    toast.info(t("profile.timezoneChangedToast", { timezone: browserTimezone }));
  };

  // Повторная отправка письма о подтверждении адреса.
  const handleResendVerification = async () => {
    const identifier = (
      emailVerificationNotice?.email ||
      savedEmail ||
      formData.email
    ).trim();
    if (!identifier) return;

    setIsResendingVerification(true);
    try {
      await api.post(
        RESEND_VERIFICATION_API,
        { identifier },
        { headers: { Authorization: `Bearer ${authTokens?.access}` } }
      );
      toast.success(t("profile.emailVerification.sent"));
      setEmailVerificationNotice((prev) =>
        prev ? { ...prev, sent: true } : prev
      );
    } catch (error) {
      if (error.response?.status === 429) {
        toast.error(t("profile.emailVerification.tooMany"));
      } else {
        toast.error(t("profile.emailVerification.failed"));
      }
    } finally {
      setIsResendingVerification(false);
    }
  };

  const validatePasswordChange = () => {
    const newErrors = {};

    if (isChangingPassword) {
      if (!passwordData.old_password) {
        newErrors.old_password = t("profile.errors.oldPasswordRequired");
      }
      if (passwordData.new_password1 !== passwordData.new_password2) {
        newErrors.new_password2 = t("profile.errors.passwordMismatch");
      }
      if (passwordData.new_password1.length < 8) {
        newErrors.new_password1 = t("profile.errors.passwordTooShort");
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validatePasswordChange()) return;

    setIsLoading(true);
    try {
      let dataToSend = { ...formData };
      if (isChangingPassword) {
        dataToSend = {
          ...dataToSend,
          old_password: passwordData.old_password,
          new_password: passwordData.new_password1,
        };
      }

      const response = await api.put("/profile/", dataToSend, {
        headers: { Authorization: `Bearer ${authTokens?.access}` },
      });

      const savedData = response.data || {};
      const nextEmail = (savedData.email || "").trim();
      const nextFirstName = savedData.first_name ?? "";
      const nextLastName = savedData.last_name ?? "";
      const nextCurrency = savedData.currency || formData.currency;

      // Синхронизируем форму и контекст с тем, что реально сохранил сервер:
      // он может нормализовать email (trim/lowercase) или время.
      setFormData((prev) => ({
        ...prev,
        username: savedData.username || prev.username,
        email: nextEmail,
        first_name: nextFirstName,
        last_name: nextLastName,
        timezone: savedData.timezone || prev.timezone,
        currency: nextCurrency,
      }));
      setSavedEmail(nextEmail);
      setCurrency(nextCurrency);
      // Держим общий кэш профиля в актуальном состоянии без лишнего запроса.
      queryClient.setQueryData(PROFILE_QUERY_KEY, savedData);

      // Смена адреса при включённом подтверждении: сервер отзывает отметку и
      // отправляет ссылку. Тост «сохранено» здесь малоинформативен — показываем
      // баннер с честным статусом (ушло письмо или почта не настроена).
      setEmailVerificationNotice(
        savedData.email_changed && savedData.email_verified === false
          ? {
              email: nextEmail,
              sent: Boolean(savedData.email_verification_sent),
            }
          : null
      );

      updateUserData({
        email: nextEmail,
        first_name: nextFirstName,
        last_name: nextLastName,
      });

      toast.success(t("profile.savedToast"));
      setPasswordData({
        old_password: "",
        new_password1: "",
        new_password2: "",
      });
      setIsChangingPassword(false);
    } catch (error) {
      console.error("Ошибка обновления:", error);
      if (error.response?.data?.old_password) {
        const errorMessage = Array.isArray(error.response.data.old_password)
          ? error.response.data.old_password[0]
          : error.response.data.old_password;
        setErrors({ ...errors, old_password: errorMessage });
      } else if (error.response?.data?.new_password) {
        const errorMessage = Array.isArray(error.response.data.new_password)
          ? error.response.data.new_password[0]
          : error.response.data.new_password;
        setErrors({ ...errors, new_password1: errorMessage });
      } else if (error.response?.data?.timezone) {
        toast.error(error.response.data.timezone[0] || t("profile.errors.timezoneInvalid"));
      } else {
        toast.error(t("profile.errors.updateFailed"));
      }
      if (error.response?.status === 401) {
        logoutUser();
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (loadError) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("profile.errors.loadFailedTitle")}
          message={t("profile.errors.loadFailedMessage")}
          onRetry={() => profileQuery.refetch()}
        />
      </div>
    );
  }

  const roleLabel = isSuperuser
    ? t("profile.roles.admin")
    : t("profile.roles.user");

  // «Сохранённый» email (то, что реально лежит на сервере) и черновик формы —
  // разные вещи: hero и статистика должны показывать только сохранённое
  // значение, иначе можно увидеть «Указан», хотя письма уйти не смогут.
  const normalizedSavedEmail = savedEmail.trim();
  const hasSavedEmail = Boolean(normalizedSavedEmail);
  const isEmailDirty = formData.email.trim() !== normalizedSavedEmail;
  const emailVerificationRequired = Boolean(
    authConfig.email_verification_required
  );
  const isSavedEmailVerified = profileQuery.data?.email_verified !== false;
  // Баннер нужен, если адрес только что сменили или профиль пришёл без
  // подтверждения при включённой проверке.
  const showEmailVerificationNotice =
    Boolean(emailVerificationNotice) ||
    (emailVerificationRequired && !isSavedEmailVerified);

  return (
    <div className="container mt-4">
      <div className="profile-page">
        {/* Заголовок страницы */}
        <div className="mb-4">
          <h1 className="h3 mb-1">{t("profile.title")}</h1>
          <p className="text-muted mb-0">{t("profile.subtitle")}</p>
        </div>

        {/* Профиль-«герой» */}
        <div className="profile-hero card mb-4">
          <div className="card-body d-flex flex-wrap align-items-center gap-3">
            <div className="profile-avatar" aria-hidden="true">
              {initials}
            </div>

            <div className="profile-hero-text flex-grow-1">
              <div className="profile-name">{displayName}</div>
              <div className="profile-username">
                @{formData.username || username || t("profile.usernamePlaceholder")}
              </div>
              <div className="profile-badges">
                <span
                  className={`badge ${
                    isSuperuser ? "badge-soft-primary" : "badge-soft"
                  }`}
                >
                  {roleLabel}
                </span>
                <span className="badge badge-soft">
                  <BiEnvelope className="me-1" />
                  {hasSavedEmail
                    ? normalizedSavedEmail
                    : isProfileLoading
                    ? t("profile.loading")
                    : t("profile.emailNotSet")}
                </span>
              </div>
            </div>

            <div className="profile-stats">
              <div className="profile-stat">
                <span className="profile-stat-label">{t("profile.stats.timezone")}</span>
                <span
                  className="profile-stat-value profile-stat-value--sm"
                  title={formData.timezone}
                >
                  {formData.timezone}
                </span>
              </div>
              <div className="profile-stat">
                <span className="profile-stat-label">{t("profile.stats.email")}</span>
                <span className="profile-stat-value profile-stat-value--sm">
                  {isProfileLoading && !hasSavedEmail
                    ? "…"
                    : hasSavedEmail
                    ? t("profile.emailSet")
                    : t("profile.emailMissing")}
                </span>
              </div>
            </div>
          </div>
        </div>

        {showEmailVerificationNotice && hasSavedEmail && (
          <div className="alert alert-warning" role="alert">
            <div className="d-flex align-items-start">
              <BiEnvelope className="me-2 mt-1 flex-shrink-0" />
              <div className="flex-grow-1">
                <strong>{t("profile.emailVerification.title")}</strong>
                <div className="small">
                  {emailVerificationNotice
                    ? emailVerificationNotice.sent
                      ? t("profile.emailVerification.sentTo", {
                          email: emailVerificationNotice.email,
                        })
                      : t("profile.emailVerification.notSent")
                    : t("profile.emailVerification.pending", {
                        email: normalizedSavedEmail,
                      })}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-dark mt-2"
              onClick={handleResendVerification}
              disabled={isResendingVerification}
            >
              {isResendingVerification
                ? t("profile.emailVerification.sending")
                : t("profile.emailVerification.resend")}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Личные данные */}
          <div className="card mb-4">
            <div className="card-header">
              <h5 className="mb-0">
                <BiIdCard className="me-2" />
                {t("profile.personal.title")}
              </h5>
            </div>
            <div className="card-body">
              <div className="row g-3">
                <div className="col-md-6">
                  <label htmlFor="first_name" className="form-label">
                    {t("profile.personal.firstName")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="first_name"
                    name="first_name"
                    value={formData.first_name}
                    onChange={handleChange}
                  />
                </div>
                <div className="col-md-6">
                  <label htmlFor="last_name" className="form-label">
                    {t("profile.personal.lastName")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="last_name"
                    name="last_name"
                    value={formData.last_name}
                    onChange={handleChange}
                  />
                </div>
                <div className="col-md-6">
                  <label htmlFor="email" className="form-label">
                    {t("profile.personal.email")}
                  </label>
                  <input
                    type="email"
                    className="form-control"
                    id="email"
                    name="email"
                    autoComplete="email"
                    value={formData.email}
                    onChange={handleChange}
                  />
                  <div className={`form-text ${isEmailDirty ? "text-warning" : ""}`}>
                    {isEmailDirty
                      ? t("profile.personal.emailDirty")
                      : t("profile.personal.emailHint")}
                  </div>
                  {emailVerificationRequired && (
                    <div
                      className={`form-text ${
                        isEmailDirty ? "text-warning" : "text-muted"
                      }`}
                    >
                      {isEmailDirty
                        ? t("profile.personal.emailChangeNeedsVerification")
                        : t("profile.personal.emailVerificationHint")}
                    </div>
                  )}
                </div>
                <div className="col-md-6">
                  <label htmlFor="username" className="form-label">
                    {t("profile.personal.username")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="username"
                    name="username"
                    value={formData.username}
                    disabled
                  />
                  <div className="form-text">{t("profile.personal.usernameHint")}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Регион и валюта */}
          <div className="card mb-4">
            <div className="card-header">
              <h5 className="mb-0">
                <BiGlobe className="me-2" />
                {t("profile.region.title")}
              </h5>
            </div>
            <div className="card-body">
              <div className="row g-3">
                <div className="col-12 col-lg-6">
                  <label htmlFor="timezone" className="form-label">
                    {t("profile.timezone.label")}
                  </label>
                  <div className="d-flex flex-wrap gap-2">
                    <select
                      className="form-select flex-grow-1"
                      id="timezone"
                      name="timezone"
                      value={formData.timezone}
                      onChange={handleChange}
                    >
                      {timezones.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-outline-secondary text-nowrap"
                      onClick={handleUseBrowserTimezone}
                      title={t("profile.timezone.detectTitle", {
                        timezone: browserTimezone,
                      })}
                    >
                      {t("profile.timezone.detect")}
                    </button>
                  </div>
                  <div className="form-text">
                    <Trans
                      i18nKey="profile.timezone.hint"
                      values={{ timezone: browserTimezone }}
                      components={{ code: <code /> }}
                    />
                  </div>
                </div>

                <div className="col-12 col-lg-6">
                  <label htmlFor="currency" className="form-label">
                    {t("profile.currency.label")}
                  </label>
                  <select
                    className="form-select"
                    id="currency"
                    name="currency"
                    value={formData.currency}
                    onChange={handleChange}
                  >
                    {CURRENCY_OPTIONS.map((code) => (
                      <option key={code} value={code}>
                        {t(`profile.currency.names.${code}`, code)}
                      </option>
                    ))}
                  </select>
                  <div className="form-text">{t("profile.currency.hint")}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Язык интерфейса */}
          <div className="card mb-4">
            <div className="card-header">
              <h5 className="mb-0">
                <BiWorld className="me-2" />
                {t("language.sectionTitle")}
              </h5>
            </div>
            <div className="card-body d-flex flex-wrap align-items-center justify-content-between gap-3">
              <span className="form-text mb-0">{t("language.sectionHint")}</span>
              <LanguageSwitcher variant="on-light" />
            </div>
          </div>

          {/* Безопасность */}
          <div className="card mb-4">
            <div className="card-header">
              <h5 className="mb-0">
                <BiShieldQuarter className="me-2" />
                {t("profile.security.title")}
              </h5>
            </div>
            <div className="card-body">
              <div className="form-check form-switch mb-3">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="changePasswordCheck"
                  checked={isChangingPassword}
                  onChange={() => setIsChangingPassword(!isChangingPassword)}
                />
                <label
                  className="form-check-label"
                  htmlFor="changePasswordCheck"
                >
                  {t("profile.security.toggle")}
                </label>
              </div>

              {isChangingPassword ? (
                <div className="row g-3">
                  <div className="col-md-4">
                    <label htmlFor="old_password" className="form-label">
                      {t("profile.security.oldPassword")}
                    </label>
                    <input
                      type="password"
                      className={`form-control ${
                        errors.old_password ? "is-invalid" : ""
                      }`}
                      id="old_password"
                      name="old_password"
                      value={passwordData.old_password}
                      onChange={handlePasswordChange}
                    />
                    {errors.old_password && (
                      <div className="invalid-feedback">
                        {errors.old_password}
                      </div>
                    )}
                  </div>
                  <div className="col-md-4">
                    <label htmlFor="new_password1" className="form-label">
                      {t("profile.security.newPassword")}
                    </label>
                    <input
                      type="password"
                      className={`form-control ${
                        errors.new_password1 ? "is-invalid" : ""
                      }`}
                      id="new_password1"
                      name="new_password1"
                      value={passwordData.new_password1}
                      onChange={handlePasswordChange}
                    />
                    {errors.new_password1 && (
                      <div className="invalid-feedback">
                        {errors.new_password1}
                      </div>
                    )}
                  </div>
                  <div className="col-md-4">
                    <label htmlFor="new_password2" className="form-label">
                      {t("profile.security.confirmPassword")}
                    </label>
                    <input
                      type="password"
                      className={`form-control ${
                        errors.new_password2 ? "is-invalid" : ""
                      }`}
                      id="new_password2"
                      name="new_password2"
                      value={passwordData.new_password2}
                      onChange={handlePasswordChange}
                    />
                    {errors.new_password2 && (
                      <div className="invalid-feedback">
                        {errors.new_password2}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="form-text mb-0">
                  {t("profile.security.hint")}
                </div>
              )}
            </div>
          </div>

          {/* Панель действий */}
          <div className="profile-actions card mb-4">
            <div className="card-body d-flex justify-content-end gap-2 flex-wrap">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <span
                      className="spinner-border spinner-border-sm me-2"
                      aria-hidden="true"
                    />
                    {t("actions.saving")}
                  </>
                ) : (
                  <>
                    <BiSave className="me-2" />
                    {t("actions.saveChanges")}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Двухфакторная защита (TOTP): своя форма — вне общей формы профиля,
            иначе вложенные <form> ломают отправку */}
        <TotpSettings
          authTokens={authTokens}
          totpEnabled={authConfig.totp_enabled}
        />

        <NotificationSettings
          authTokens={authTokens}
          isSuperuser={isSuperuser}
          email={normalizedSavedEmail}
          isProfileLoading={isProfileLoading}
          isEmailDirty={isEmailDirty}
        />

        <ScrollToTopButton />
      </div>
    </div>
  );
};

export default Profile;