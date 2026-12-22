// frontend/src/components/DataUnavailable.js
import { useTranslation } from "react-i18next";
import { BiRefresh, BiWifiOff } from "react-icons/bi";

// title/message по умолчанию — из словаря; страницы могут передать свои.
const DataUnavailable = ({
  title,
  message,
  onRetry,
  compact = false,
  className = "",
}) => {
  const { t } = useTranslation();

  return (
    <div className={`card ${className}`} role="status" aria-live="polite">
      <div className={`card-body text-center ${compact ? "py-4" : "py-5"}`}>
        <BiWifiOff
          size={compact ? "2em" : "3em"}
          className="text-secondary mb-3"
        />
        <h5 className="mb-2">{title ?? t("status.dataUnavailableTitle")}</h5>
        <p className="text-muted mb-3">
          {message ?? t("status.dataUnavailableMessage")}
        </p>
        {onRetry && (
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={onRetry}
          >
            <BiRefresh className="me-2" />
            {t("actions.retry")}
          </button>
        )}
      </div>
    </div>
  );
};

export default DataUnavailable;
