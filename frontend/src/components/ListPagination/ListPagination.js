// frontend/src/components/ListPagination.js
// Единый футер списков: «На странице» и диапазон «1–20 из 123» слева,
// переключатель страниц справа. Так пагинация выглядит одинаково в рецептах,
// плёнках, химии и каталоге сканов.
import { useTranslation } from "react-i18next";
import Pagination from "../Pagination";

// Значения размера страницы; "all" — показать всё (бэкенд отдаёт плоский список).
export const PER_PAGE_OPTIONS = [20, 50, 100, "all"];

const ListPagination = ({
  currentPage,
  totalPages,
  onPageChange,
  perPage,
  onPerPageChange,
  totalCount,
  shownCount,
  perPageOptions = PER_PAGE_OPTIONS,
  selectId = "list-per-page",
}) => {
  const { t } = useTranslation();

  // Пустой список — нечего листать.
  if (!totalCount) return null;

  const isAll = perPage === "all";
  const pageSize = isAll ? totalCount : perPage;
  const count = shownCount ?? pageSize;
  // Пустая выборка (например, «сгоревшая» страница) даёт «0–0 из N», а не
  // «1–0» и не отрицательный диапазон.
  const from = !count
    ? 0
    : isAll
      ? 1
      : Math.min((currentPage - 1) * pageSize + 1, totalCount);
  const to = isAll
    ? totalCount
    : Math.max(from, Math.min(from + count - 1, totalCount));

  return (
    <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mt-3 mb-4">
      <div className="d-flex align-items-center gap-2">
        <label className="form-label mb-0 small text-muted" htmlFor={selectId}>
          {t("pagination.perPage")}
        </label>
        <select
          id={selectId}
          className="form-select form-select-sm w-auto"
          value={perPage}
          onChange={onPerPageChange}
        >
          {perPageOptions.map((option) => (
            <option key={option} value={option}>
              {option === "all" ? t("pagination.all") : option}
            </option>
          ))}
        </select>
        <span className="small text-muted">
          {t("pagination.range", { from, to, total: totalCount })}
        </span>
      </div>

      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={onPageChange}
      />
    </div>
  );
};

export default ListPagination;
