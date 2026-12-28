// frontend/src/pages/Profile/NotificationSettings.js
import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import api from "../../api/api";
import { toast } from "react-toastify";
import DataUnavailable from "../../components/DataUnavailable";
import {
  BiBell,
  BiFilm,
  BiEnvelope,
  BiStats,
  BiUserPlus,
  BiRocket,
  BiInfoCircle,
} from "react-icons/bi";

// Подписи дней недели — notifications.weekdays.<0..6>
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

const NotificationSettings = ({
  authTokens,
  // Административные уведомления — для staff (бэкенд рассылает их
  // is_staff=True, см. notifications/services.py).
  isStaff = false,
  email = "",
  isProfileLoading = false,
  isEmailDirty = false,
}) => {
  const { t } = useTranslation();
  const [settings, setSettings] = useState({
    enable_all_notifications: false,
    notify_film_spent: false,
    notify_chemical_spent: false,
    digest_enabled: false,
    digest_frequency: "weekly",
    digest_time: "10:00",
    digest_weekday: 0,
    digest_include_films: true,
    digest_include_chemicals: true,
    digest_include_value: true,
    digest_include_attention: true,
    notify_new_users: false,
    notify_startup: false,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const fetchSettings = useCallback(async () => {
    try {
      setLoadError(false);
      const response = await api.get("/notification-settings/", {
        headers: { Authorization: `Bearer ${authTokens?.access}` },
      });
      const data = response.data;
      setSettings((prev) => ({
        ...prev,
        ...data,
        digest_time: (data.digest_time || "10:00").slice(0, 5),
        digest_weekday: Number(data.digest_weekday ?? 0),
      }));
    } catch (error) {
      console.error("Ошибка загрузки настроек:", error);
      setLoadError(true);
    }
  }, [authTokens]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSettingChange = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setIsLoading(true);
    try {
      await api.put("/notification-settings/", settings, {
        headers: { Authorization: `Bearer ${authTokens?.access}` },
      });
      toast.success(t("notifications.saved"));
    } catch (error) {
      console.error("Ошибка сохранения настроек:", error);
      toast.error(t("notifications.saveFailed"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleTestEmail = async () => {
    setIsTesting(true);
    try {
      const response = await api.post(
        "/notification-settings/test-email/",
        {},
        { headers: { Authorization: `Bearer ${authTokens?.access}` } }
      );
      toast.success(response.data.message || t("notifications.testSent"));
    } catch (error) {
      const msg =
        error.response?.data?.error || t("notifications.testFailed");
      console.error("Ошибка теста email:", error);
      toast.error(msg);
    } finally {
      setIsTesting(false);
    }
  };

  if (loadError) {
    return (
      <div className="card mb-4" id="notifications">
        <div className="card-header">
          <h5 className="mb-0">
            <BiBell className="me-2" />
            {t("notifications.title")}
          </h5>
        </div>
        <div className="card-body">
          <DataUnavailable
            compact
            title={t("notifications.unavailableTitle")}
            message={t("notifications.unavailableMessage")}
            onRetry={fetchSettings}
          />
        </div>
      </div>
    );
  }

  const hasEmail = Boolean((email || "").trim());
  const masterDisabled = !settings.enable_all_notifications;
  const digestDisabled = masterDisabled || !settings.digest_enabled;

  return (
    <div className="card mb-4" id="notifications">
      <div className="card-header">
        <h5 className="mb-0">
          <BiBell className="me-2" />
          {t("notifications.title")}
        </h5>
      </div>
      <div className="card-body">
        {!isProfileLoading && !hasEmail && (
          <div className="alert alert-warning d-flex align-items-start">
            <BiInfoCircle className="me-2 mt-1 flex-shrink-0" />
            <div>
              <strong>{t("notifications.noEmailTitle")}</strong>
              <div>{t("notifications.noEmailText")}</div>
            </div>
          </div>
        )}

        {!isProfileLoading && isEmailDirty && (
          <div className="alert alert-warning d-flex align-items-start">
            <BiInfoCircle className="me-2 mt-1 flex-shrink-0" />
            <div>
              <strong>{t("notifications.dirtyTitle")}</strong>
              <div>
                {hasEmail
                  ? t("notifications.dirtyWithEmail", { email })
                  : t("notifications.dirtyWithoutEmail")}
              </div>
            </div>
          </div>
        )}

        {masterDisabled && (
          <div className="alert alert-info d-flex align-items-start">
            <BiInfoCircle className="me-2 mt-1 flex-shrink-0" />
            <div>
              <strong>{t("notifications.disabledTitle")}</strong>
              <div>{t("notifications.disabledText")}</div>
            </div>
          </div>
        )}

        <div className="mb-4">
          <div className="form-check form-switch">
            <input
              className="form-check-input"
              type="checkbox"
              id="enableAllNotifications"
              checked={settings.enable_all_notifications}
              onChange={(e) =>
                handleSettingChange("enable_all_notifications", e.target.checked)
              }
            />
            <label
              className="form-check-label fw-bold"
              htmlFor="enableAllNotifications"
            >
              {t("notifications.master")}
            </label>
          </div>
          <div className="form-text">{t("notifications.masterHint")}</div>
        </div>

        <div className="mb-4">
          <h5 className="d-flex align-items-center mb-3">
            <BiFilm className="me-2" />
            {t("notifications.events")}
          </h5>
          <div className="row g-3">
            <div className="col-md-6">
              <div className="form-check">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="notifyFilmSpent"
                  checked={settings.notify_film_spent}
                  onChange={(e) =>
                    handleSettingChange("notify_film_spent", e.target.checked)
                  }
                  disabled={masterDisabled}
                />
                <label className="form-check-label" htmlFor="notifyFilmSpent">
                  {t("notifications.filmSpent")}
                </label>
                <div className="form-text">{t("notifications.filmSpentHint")}</div>
              </div>
            </div>
            <div className="col-md-6">
              <div className="form-check">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="notifyChemicalSpent"
                  checked={settings.notify_chemical_spent}
                  onChange={(e) =>
                    handleSettingChange(
                      "notify_chemical_spent",
                      e.target.checked
                    )
                  }
                  disabled={masterDisabled}
                />
                <label
                  className="form-check-label"
                  htmlFor="notifyChemicalSpent"
                >
                  {t("notifications.chemicalSpent")}
                </label>
                <div className="form-text">
                  {t("notifications.chemicalSpentHint")}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mb-4">
          <h5 className="d-flex align-items-center mb-3">
            <BiStats className="me-2" />
            {t("notifications.digest.title")}
          </h5>
          <div className="form-check form-switch mb-3">
            <input
              className="form-check-input"
              type="checkbox"
              id="digestEnabled"
              checked={settings.digest_enabled}
              onChange={(e) =>
                handleSettingChange("digest_enabled", e.target.checked)
              }
              disabled={masterDisabled}
            />
            <label className="form-check-label" htmlFor="digestEnabled">
              {t("notifications.digest.enable")}
            </label>
          </div>

          <div className="row g-3">
            <div className="col-md-4">
              <label className="form-label" htmlFor="digestFrequency">
                {t("notifications.digest.frequency")}
              </label>
              <select
                className="form-select"
                id="digestFrequency"
                value={settings.digest_frequency}
                onChange={(e) =>
                  handleSettingChange("digest_frequency", e.target.value)
                }
                disabled={digestDisabled}
              >
                <option value="weekly">
                  {t("notifications.digest.frequencyWeekly")}
                </option>
                <option value="daily">
                  {t("notifications.digest.frequencyDaily")}
                </option>
              </select>
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="digestTime">
                {t("notifications.digest.time")}
              </label>
              <input
                type="time"
                className="form-control"
                id="digestTime"
                value={settings.digest_time}
                onChange={(e) =>
                  handleSettingChange("digest_time", e.target.value)
                }
                disabled={digestDisabled}
              />
              <div className="form-text">
                {t("notifications.digest.timeHint")}
              </div>
            </div>
            {settings.digest_frequency === "weekly" && (
              <div className="col-md-4">
                <label className="form-label" htmlFor="digestWeekday">
                  {t("notifications.digest.weekday")}
                </label>
                <select
                  className="form-select"
                  id="digestWeekday"
                  value={settings.digest_weekday}
                  onChange={(e) =>
                    handleSettingChange(
                      "digest_weekday",
                      Number(e.target.value)
                    )
                  }
                  disabled={digestDisabled}
                >
                  {WEEKDAYS.map((day) => (
                    <option key={day} value={day}>
                      {t(`notifications.weekdays.${day}`)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="mt-3 p-3 bg-light rounded">
            <h6 className="mb-3">{t("notifications.digest.include")}</h6>
            <div className="row g-2">
              {[
                ["digest_include_films", "includeFilms"],
                ["digest_include_chemicals", "includeChemicals"],
                ["digest_include_value", "includeValue"],
                ["digest_include_attention", "includeAttention"],
              ].map(([key, labelKey]) => (
                <div className="col-md-6" key={key}>
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id={key}
                      checked={settings[key]}
                      onChange={(e) =>
                        handleSettingChange(key, e.target.checked)
                      }
                      disabled={digestDisabled}
                    />
                    <label className="form-check-label" htmlFor={key}>
                      {t(`notifications.digest.${labelKey}`)}
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {isStaff && (
          <div className="mb-4">
            <h5 className="d-flex align-items-center mb-3">
              <BiUserPlus className="me-2" />
              {t("notifications.system.title")}
            </h5>
            <div className="form-check mb-2">
              <input
                className="form-check-input"
                type="checkbox"
                id="notifyNewUsers"
                checked={settings.notify_new_users}
                onChange={(e) =>
                  handleSettingChange("notify_new_users", e.target.checked)
                }
                disabled={masterDisabled}
              />
              <label className="form-check-label" htmlFor="notifyNewUsers">
                {t("notifications.system.newUsers")}
              </label>
            </div>
            <div className="form-check">
              <input
                className="form-check-input"
                type="checkbox"
                id="notifyStartup"
                checked={settings.notify_startup}
                onChange={(e) =>
                  handleSettingChange("notify_startup", e.target.checked)
                }
                disabled={masterDisabled}
              />
              <label className="form-check-label" htmlFor="notifyStartup">
                <BiRocket className="me-1" />
                {t("notifications.system.startup")}
              </label>
            </div>
          </div>
        )}

        <div className="d-flex gap-2 flex-wrap">
          <button
            className="btn btn-primary"
            onClick={handleSave}
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" />
                {t("actions.saving")}
              </>
            ) : (
              t("notifications.save")
            )}
          </button>

          <button
            className="btn btn-outline-secondary"
            onClick={handleTestEmail}
            disabled={isTesting || !hasEmail}
            title={
              hasEmail
                ? t("notifications.testEmailTitle")
                : t("notifications.testEmailTitleDisabled")
            }
          >
            <BiEnvelope className="me-1" />
            {isTesting
              ? t("notifications.testing")
              : t("notifications.testEmail")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotificationSettings;
