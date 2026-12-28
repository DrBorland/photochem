// frontend/src/pages/Profile/PasswordSettings.js
// Смена пароля в профиле: отдельное действие со своей кнопкой.
//
// Как и в TotpSettings: без <form> и без name у полей — пароль уходит
// только телом POST /api/profile/password/ и не может попасть в URL.
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BiKey } from "react-icons/bi";
import { toast } from "react-toastify";
import api from "../../api/api";
import { PROFILE_PASSWORD_API } from "../../constants";

// Значения берём из DOM: менеджеры паролей заполняют поля без onChange.
const readValue = (ref) => ref.current?.value || "";
const clearValue = (ref) => {
  if (ref.current) ref.current.value = "";
};

const enterTo = (action) => (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  action();
};

const firstMessage = (value) =>
  Array.isArray(value) ? String(value[0] || "") : String(value || "");

const PasswordSettings = ({ authTokens }) => {
  const { t } = useTranslation();

  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");

  const oldRef = useRef(null);
  const newRef = useRef(null);
  const confirmRef = useRef(null);

  const authHeaders = { Authorization: `Bearer ${authTokens?.access}` };

  const close = () => {
    setIsOpen(false);
    setErrors({});
    setFormError("");
    clearValue(oldRef);
    clearValue(newRef);
    clearValue(confirmRef);
  };

  const handleSubmit = async () => {
    setErrors({});
    setFormError("");
    const oldPassword = readValue(oldRef);
    const newPassword = readValue(newRef);
    const confirmPassword = readValue(confirmRef);

    const clientErrors = {};
    if (!oldPassword) {
      clientErrors.old_password = t(
        "profile.security.errors.oldPasswordRequired"
      );
    }
    if (!newPassword) {
      clientErrors.new_password = t(
        "profile.security.errors.newPasswordRequired"
      );
    } else if (newPassword.length < 8) {
      clientErrors.new_password = t("profile.errors.passwordTooShort");
    }
    if (newPassword && newPassword !== confirmPassword) {
      clientErrors.new_password2 = t("profile.errors.passwordMismatch");
    }
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }

    setIsBusy(true);
    try {
      await api.post(
        PROFILE_PASSWORD_API,
        { old_password: oldPassword, new_password: newPassword },
        { headers: authHeaders }
      );
      toast.success(t("profile.security.changedToast"));
      close();
    } catch (error) {
      const data = error.response?.data || {};
      if (error.response?.status === 429) {
        setFormError(t("profile.security.errors.tooMany"));
      } else if (data.old_password) {
        // Сообщение сервера уже на языке профиля.
        setErrors({ old_password: firstMessage(data.old_password) });
      } else if (data.new_password) {
        setErrors({ new_password: firstMessage(data.new_password) });
      } else {
        setFormError(t("profile.security.errors.failed"));
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="security-section">
      <div className="form-check form-switch mb-2">
        <input
          className="form-check-input"
          type="checkbox"
          id="changePasswordCheck"
          checked={isOpen}
          onChange={() => (isOpen ? close() : setIsOpen(true))}
        />
        <label className="form-check-label" htmlFor="changePasswordCheck">
          {t("profile.security.toggle")}
        </label>
      </div>

      {formError && (
        <div className="alert alert-danger py-2 small" role="alert">
          {formError}
        </div>
      )}

      {isOpen ? (
        <div>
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
                ref={oldRef}
                autoComplete="current-password"
              />
              {errors.old_password && (
                <div className="invalid-feedback">{errors.old_password}</div>
              )}
            </div>
            <div className="col-md-4">
              <label htmlFor="new_password1" className="form-label">
                {t("profile.security.newPassword")}
              </label>
              <input
                type="password"
                className={`form-control ${
                  errors.new_password ? "is-invalid" : ""
                }`}
                id="new_password1"
                ref={newRef}
                autoComplete="new-password"
                onKeyDown={enterTo(handleSubmit)}
              />
              {errors.new_password && (
                <div className="invalid-feedback">{errors.new_password}</div>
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
                ref={confirmRef}
                autoComplete="new-password"
                onKeyDown={enterTo(handleSubmit)}
              />
              {errors.new_password2 && (
                <div className="invalid-feedback">{errors.new_password2}</div>
              )}
            </div>
          </div>
          <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSubmit}
              disabled={isBusy}
            >
              {isBusy ? (
                <>
                  <span
                    className="spinner-border spinner-border-sm me-2"
                    aria-hidden="true"
                  ></span>
                  {t("profile.security.saving")}
                </>
              ) : (
                <>
                  <BiKey className="me-1" />
                  {t("profile.security.submit")}
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={close}
              disabled={isBusy}
            >
              {t("profile.security.cancel")}
            </button>
            <span className="form-text mb-0">
              {t("profile.security.hint")}
            </span>
          </div>
        </div>
      ) : (
        <div className="form-text mb-0">{t("profile.security.hint")}</div>
      )}
    </section>
  );
};

export default PasswordSettings;

