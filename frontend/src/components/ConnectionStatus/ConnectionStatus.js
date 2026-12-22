// frontend\src\components\ConnectionStatus.js
import { useTranslation } from "react-i18next";
import { BiWifiOff } from "react-icons/bi";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useServerStatus } from "../../hooks/useServerStatus";
import { useMediaQuery } from "../../hooks/useMediaQuery";

const ConnectionStatus = () => {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();
  const isServerAvailable = useServerStatus();
  const isMobile = useMediaQuery("(max-width: 767.98px)");

  if (isOnline && isServerAvailable) return null;

  const isOffline = !isOnline;
  const text = isOffline
    ? isMobile
      ? t("status.offlineShort")
      : t("status.offlineLong")
    : isMobile
    ? t("status.serverShort")
    : t("status.serverLong");

  return (
    <div
      className="text-center py-1 small"
      role="status"
      aria-live="polite"
      style={{
        backgroundColor: isOffline ? "#ffc107" : "var(--bg-secondary)",
        color: isOffline ? "#000" : "var(--text-primary)",
        borderBottom: "1px solid var(--border-color)",
      }}
    >
      <BiWifiOff className="me-1" />
      {text}
      {!isOffline && (
        <button
          type="button"
          className="btn btn-link btn-sm p-0 ms-2 align-baseline"
          onClick={() => window.location.reload()}
        >
          {t("actions.retry")}
        </button>
      )}
    </div>
  );
};

export default ConnectionStatus;