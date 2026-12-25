// frontend/src/pages/Profile/TotpSettings.js
// Двухфакторная защита (TOTP): включение, резервные коды, отключение.
// Секрет показывается один раз при включении, резервные коды — один раз
// при включении и перегенерации: сервер хранит только их хеши.
import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  BiShieldQuarter,
  BiCheckCircle,
  BiCopy,
  BiRefresh,
  BiXCircle,
  BiKey,
} from "react-icons/bi";
import { toast } from "react-toastify";
import api from "../../api/api";
import {
  TOTP_API,
  TOTP_SETUP_API,
  TOTP_CONFIRM_API,
  TOTP_RECOVERY_CODES_API,
  TOTP_DISABLE_API,
} from "../../constants";

const EMPTY_STATUS = {
  available: true,
  enabled: false,
  pending: false,
  recovery_codes_left: 0,
};

const describeError = (error, t) => {
  const data = error?.response?.data || {};
  if (data.password) return t("profile.totp.errors.wrongPassword");
  if (data.code === "invalid_code") {
    return t("profile.totp.errors.invalidCode");
  }
  if (data.code === "already_enabled") {
    return t("profile.totp.errors.alreadyEnabled");
  }
  if (data.code === "disabled") return t("profile.totp.errors.disabled");
  if (error?.response?.status === 429) {
    return t("profile.totp.errors.tooMany");
  }
  return t("profile.totp.errors.failed");
};

const TotpSettings = ({ authTokens, totpEnabled = true }) => {
  const { t } = useTranslation();

  const [status, setStatus] = useState(EMPTY_STATUS);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [formError, setFormError] = useState("");

  // Мастер включения: пароль → QR и секрет → код → резервные коды.
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  // Резервные коды показываем один раз — потом сервер их уже не отдаст.
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  // Пароль для отключения и перегенерации кодов — отдельный шаг.
  const [passwordAction, setPasswordAction] = useState("");

  const authHeaders = { Authorization: `Bearer ${authTokens?.access}` };

  const fetchStatus = useCallback(async () => {
    try {
      const response = await api.get(TOTP_API, {
        headers: { Authorization: `Bearer ${authTokens?.access}` },
      });
      setStatus({ ...EMPTY_STATUS, ...(response.data || {}) });
    } catch (error) {
      console.error("TOTP status failed:", error);
    } finally {
      setIsLoading(false);
    }
  }, [authTokens]);

  useEffect(() => {
    if (totpEnabled) fetchStatus();
  }, [totpEnabled, fetchStatus]);

  const handleSetup = async (event) => {
    event.preventDefault();
    setFormError("");
    setIsBusy(true);
    try {
      const response = await api.post(
        TOTP_SETUP_API,
        { password },
        { headers: authHeaders }
      );
      setSetup(response.data || null);
      setPassword("");
      setCode("");
      setRecoveryCodes([]);
    } catch (error) {
      setFormError(describeError(error, t));
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirm = async (event) => {
    event.preventDefault();
    setFormError("");
    setIsBusy(true);
    try {
      const response = await api.post(
        TOTP_CONFIRM_API,
        { code: code.trim() },
        { headers: authHeaders }
      );
      const codes = response.data?.recovery_codes || [];
      setRecoveryCodes(codes);
      setSetup(null);
      setCode("");
      setStatus((prev) => ({
        ...prev,
        enabled: true,
        pending: false,
        recovery_codes_left: codes.length,
      }));
      toast.success(t("profile.totp.enabledToast"));
    } catch (error) {
      setFormError(describeError(error, t));
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisable = async (event) => {
    event.preventDefault();
    setFormError("");
    setIsBusy(true);
    try {
      await api.post(
        TOTP_DISABLE_API,
        { password: passwordAction },
        { headers: authHeaders }
      );
      setStatus((prev) => ({
        ...prev,
        enabled: false,
        pending: false,
        recovery_codes_left: 0,
      }));
      setRecoveryCodes([]);
      setPasswordAction("");
      setSetup(null);
      toast.success(t("profile.totp.disabledToast"));
    } catch (error) {
      setFormError(describeError(error, t));
    } finally {
      setIsBusy(false);
    }
  };

  const handleRegenerate = async (event) => {
    event.preventDefault();
    setFormError("");
    setIsBusy(true);
    try {
      const response = await api.post(
        TOTP_RECOVERY_CODES_API,
        { password: passwordAction },
        { headers: authHeaders }
      );
      const codes = response.data?.recovery_codes || [];
      setRecoveryCodes(codes);
      setPasswordAction("");
      setStatus((prev) => ({
        ...prev,
        recovery_codes_left: codes.length,
      }));
      toast.success(t("profile.totp.codesRegeneratedToast"));
    } catch (error) {
      setFormError(describeError(error, t));
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyCodes = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      toast.success(t("profile.totp.copied"));
    } catch {
      toast.error(t("profile.totp.copyFailed"));
    }
  };

  // Защита выключена на инстансе — раздел не показываем вовсе.
  if (!totpEnabled || isLoading || status.available === false) {
    return null;
  }

  return (
    <div className="card mb-4">
      <div className="card-header">
        <h5 className="mb-0">
          <BiShieldQuarter className="me-2" />
          {t("profile.totp.title")}
        </h5>
      </div>
      <div className="card-body">
        {formError && (
          <div className="alert alert-danger py-2 small" role="alert">
            {formError}
          </div>
        )}

        {recoveryCodes.length > 0 && (
          <div className="alert alert-warning" role="status">
            <div className="d-flex align-items-start justify-content-between gap-2">
              <div>
                <strong>{t("profile.totp.codesTitle")}</strong>
                <div className="small">{t("profile.totp.codesHint")}</div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-dark"
                onClick={handleCopyCodes}
              >
                <BiCopy className="me-1" />
                {t("profile.totp.copy")}
              </button>
            </div>
            <ul className="totp-recovery-codes mt-3 mb-0">
              {recoveryCodes.map((value) => (
                <li key={value} className="font-monospace">
                  {value}
                </li>
              ))}
            </ul>
          </div>
        )}

        {setup ? (
          <div>
            <p className="small text-muted">{t("profile.totp.setupHint")}</p>
            <div className="d-flex flex-wrap gap-4 align-items-start">
              <img
                src={setup.qr}
                alt={t("profile.totp.qrAlt")}
                width="180"
                height="180"
                className="border rounded bg-white p-1"
              />
              <div className="flex-grow-1">
                <div className="form-text mb-1">
                  {t("profile.totp.secretHint")}
                </div>
                <code className="d-block mb-3 user-select-all">
                  {setup.secret}
                </code>
                <form onSubmit={handleConfirm} className="row g-2">
                  <div className="col-sm-6">
                    <label htmlFor="totpCode" className="form-label">
                      {t("profile.totp.codeLabel")}
                    </label>
                    <input
                      type="text"
                      className="form-control font-monospace"
                      id="totpCode"
                      name="totpCode"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="123456"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                    />
                  </div>
                  <div className="col-sm-6 d-flex align-items-end gap-2">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isBusy}
                    >
                      <BiCheckCircle className="me-1" />
                      {t("profile.totp.confirm")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={() => {
                        setSetup(null);
                        setCode("");
                        setFormError("");
                      }}
                      disabled={isBusy}
                    >
                      {t("profile.totp.cancel")}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        ) : status.enabled ? (
          <div>
            <p className="mb-2">
              <span className="badge bg-success me-2">
                <BiCheckCircle className="me-1" />
                {t("profile.totp.stateOn")}
              </span>
              <span className="small text-muted">
                {t("profile.totp.codesLeft", {
                  count: status.recovery_codes_left ?? 0,
                })}
              </span>
            </p>
            <p className="small text-muted">{t("profile.totp.onHint")}</p>
            <form className="row g-2" onSubmit={handleDisable}>
              <div className="col-sm-5">
                <label htmlFor="totpPassword" className="visually-hidden">
                  {t("profile.totp.passwordLabel")}
                </label>
                <input
                  type="password"
                  className="form-control"
                  id="totpPassword"
                  name="totpPassword"
                  value={passwordAction}
                  onChange={(e) => setPasswordAction(e.target.value)}
                  placeholder={t("profile.totp.passwordPlaceholder")}
                  autoComplete="current-password"
                  required
                />
              </div>
              <div className="col-sm-7 d-flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-outline-dark"
                  onClick={handleRegenerate}
                  disabled={isBusy || !passwordAction}
                >
                  <BiRefresh className="me-1" />
                  {t("profile.totp.regenerate")}
                </button>
                <button
                  type="submit"
                  className="btn btn-outline-danger"
                  disabled={isBusy || !passwordAction}
                >
                  <BiXCircle className="me-1" />
                  {t("profile.totp.disable")}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div>
            <p className="small text-muted">{t("profile.totp.offHint")}</p>
            <form className="row g-2" onSubmit={handleSetup}>
              <div className="col-sm-5">
                <label htmlFor="totpSetupPassword" className="visually-hidden">
                  {t("profile.totp.passwordLabel")}
                </label>
                <input
                  type="password"
                  className="form-control"
                  id="totpSetupPassword"
                  name="totpSetupPassword"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("profile.totp.passwordPlaceholder")}
                  autoComplete="current-password"
                  required
                />
              </div>
              <div className="col-sm-7">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isBusy || !password}
                >
                  <BiKey className="me-1" />
                  {t("profile.totp.enable")}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

export default TotpSettings;

