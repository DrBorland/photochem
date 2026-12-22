// frontend\src\components\ListRefreshStatus.js
import { useTranslation } from "react-i18next";
import { BiError, BiRefresh } from "react-icons/bi";

/**
 * Ненавязчивый индикатор фонового обновления списка.
 *
 * Не размонтирует страницу и не перекрывает уже загруженные данные:
 * показывает маленький спиннер во время refetch и предупреждение с
 * кнопкой повтора, если обновление не удалось.
 */
const ListRefreshStatus = ({
  isFetching = false,
  error = false,
  onRetry,
  label,
  className = "",
}) => {
  const { t } = useTranslation();

  if (!isFetching && !error) return null;

  return (
    <div
      className={`list-refresh-status d-flex flex-wrap align-items-center gap-2 small mb-3 ${
        error ? "text-warning" : "text-muted"
      } ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      {error ? (
        <>
          <BiError className="flex-shrink-0" />
          <span>{t("status.refreshFailed")}</span>
          {onRetry && (
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary py-0"
              onClick={onRetry}
            >
              <BiRefresh className="me-1" />
              {t("actions.retry")}
            </button>
          )}
        </>
      ) : (
        <>
          <span
            className="spinner-border spinner-border-sm flex-shrink-0"
            aria-hidden="true"
          />
          <span>{label ?? t("status.refreshing")}</span>
        </>
      )}
    </div>
  );
};

export default ListRefreshStatus;
