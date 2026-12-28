// frontend\src\pages\MyFilms.js
import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BiPlusCircle,
  BiFilm,
  BiTrash,
  BiEdit,
  BiMinus,
  BiReset,
  BiSearch,
  BiFilter,
  BiChevronDown,
  BiChevronUp,
  BiDownload,
  BiUpload,
} from "react-icons/bi";
import DataTable, { actionsColumn, DeleteAction, EditAction, TableActions } from "../../components/DataTable";
import api from "../../api/api";
import { FILMS_API } from "../../constants";
import { toast } from "react-toastify";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import ImportFilmsModal from "../../components/ImportFilmsModal";
import ListRefreshStatus from "../../components/ListRefreshStatus";
import InventoryDashboard from "../../components/InventoryDashboard";
import MonthYearInput from "../../components/MonthYearInput";
import ListPagination from "../../components/ListPagination";
import MultiSelectPills from "../../components/MultiSelectPills";
import MultiSelectDropdown from "../../components/MultiSelectDropdown";
import AppliedFilterChips from "../../components/AppliedFilterChips";
import { formatFilmFormatFull } from "../../utils/filmDetail";
import { useFileExport } from "../../hooks/useFileExport";
import ConfirmModal from "../../components/ConfirmModal";
import HelpLink from "../../components/HelpLink";
import KnowledgeLink from "../../components/KnowledgeLink";
import { KnowledgeIndexProvider } from "../../components/KnowledgeIndex";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useLanguage } from "../../hooks/useLanguage";
import { useAuth } from "../../hooks/useAuth";
import { useTranslation } from "react-i18next";
import { formatCurrency } from "../../utils/currency";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRecoverFromInvalidPage } from "../../hooks/useRecoverFromInvalidPage";
import {
  DEFAULT_PER_PAGE,
  PAGE_PARAM,
  PER_PAGE_PARAM,
  filtersFromSearchParams,
  readPage,
  readPerPage,
  searchParamsFromFilters,
  withPerPage,
} from "../../utils/filterUrl";
import {
  formatExpiryMonth,
  isExpiredMonth,
  monthPart,
  monthToDate,
  monthToFirstDate,
} from "../../utils/filmExpiry";
import { queryKeys } from "../../queryClient";

// Значения по умолчанию: с них начинается форма фильтров и к ним её сбрасывают.
// Одни и те же ключи используются и в адресе: `/films?format=135&color_type=bw`.
const FILM_MULTI_KEYS = ["format", "film_type", "color_type", "iso"];
const FILM_FILTER_KEYS = [
  ...FILM_MULTI_KEYS,
  "quantity_min",
  "quantity_max",
  "expiry_date_from",
  "expiry_date_to",
];
const emptyFilters = () => ({
  format: [],
  film_type: [],
  color_type: [],
  iso: [],
  quantity_min: "",
  quantity_max: "",
  expiry_date_from: "",
  expiry_date_to: "",
});
const EMPTY_OPTIONS = {
  formats: [],
  film_types: [],
  color_types: [],
  isos: [],
};

// Подписи значений справочников для пилюль и чипов.
export const filmFormatLabel = (value, t) =>
  formatFilmFormatFull(value, t) || value;
export const filmTypeLabel = (value, t) =>
  value === "negative"
    ? t("films.type.negativeFull")
    : value === "reversal"
      ? t("films.type.reversal")
      : value === "slide"
        ? t("films.type.slide")
        : value;
export const filmColorLabel = (value, t) =>
  value === "color" ? t("films.color.color") : t("films.color.bw");

const MyFilms = () => {
  const { t } = useTranslation();
  const { locale, language } = useLanguage();
  const { currency } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  // Применённые фильтры живут в адресе — единый источник истины: ссылкой можно
  // поделиться, «назад» и возврат из формы открывают тот же список.
  const appliedFilters = filtersFromSearchParams(
    searchParams,
    FILM_FILTER_KEYS,
    FILM_MULTI_KEYS
  );
  const hasAppliedFilters = Object.keys(appliedFilters).length > 0;
  // Пагинация живёт в адресе вместе с фильтрами: ссылка самодостаточна.
  const page = readPage(searchParams);
  const perPage = readPerPage(searchParams);
  // Изменение адреса — через помощник: пустые значения не оставляют хвостов.
  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === "" || value === null || value === undefined) {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    });
    setSearchParams(next, { replace: true });
  };
  // Черновик формы фильтров: применяется кнопкой и попадает в адрес.
  const [filters, setFilters] = useState(() => ({
    ...emptyFilters(),
    ...appliedFilters,
  }));
  const [searchTerm, setSearchTerm] = useState(
    appliedFilters.searchTerm || ""
  );
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);
  const [showUseConfirm, setShowUseConfirm] = useState(null);
  // Галочка в подтверждении списания: обычно катушка уходит в съёмку и скан
  // нужно оформить, но плёнку могли и подарить — тогда черновик не нужен.
  const [createScanDraft, setCreateScanDraft] = useState(true);
  const [showImportModal, setShowImportModal] = useState(false);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(hasAppliedFilters);
  const { isExporting, exportProgress, exportFile } = useFileExport();

  usePageTitle("films.title");

  const buildFilterParams = useCallback(() => {
    const params = new URLSearchParams();
    const appendValues = (param, raw) => {
      const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
      values.filter(Boolean).forEach((value) => params.append(param, value));
    };

    if (appliedFilters.searchTerm) params.set("search", appliedFilters.searchTerm);
    appendValues("film_format", appliedFilters.format);
    appendValues("film_type", appliedFilters.film_type);
    appendValues("color_type", appliedFilters.color_type);
    appendValues("iso", appliedFilters.iso);
    if (appliedFilters.quantity_min) params.set("quantity_min", appliedFilters.quantity_min);
    if (appliedFilters.quantity_max) params.set("quantity_max", appliedFilters.quantity_max);
    if (appliedFilters.expiry_date_from) {
      // Срок годности хранится датой, а фильтр выбирается месяцем:
      // «с …» — первое число месяца, «по …» — последнее.
      params.set("expiry_date_from", monthToFirstDate(appliedFilters.expiry_date_from));
    }
    if (appliedFilters.expiry_date_to) {
      params.set("expiry_date_to", monthToDate(appliedFilters.expiry_date_to));
    }
    return params;
  }, [appliedFilters]);

  const queryClient = useQueryClient();

  // Справочники фильтров меняются редко — держим их в кэше дольше списка.
  const optionsQuery = useQuery({
    queryKey: [...queryKeys.films, "options", language],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(`${FILMS_API}filter_options/`, {
        signal,
      });
      return data || EMPTY_OPTIONS;
    },
    staleTime: 5 * 60 * 1000,
  });

  const listQuery = useQuery({
    queryKey: [
      ...queryKeys.films,
      "list",
      appliedFilters,
      page,
      perPage,
      language,
    ],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams(buildFilterParams());
      // per_page=all — «показать всё»: бэкенд отдаёт плоский список.
      if (perPage === "all") {
        params.set("per_page", "all");
      } else {
        params.set("page", String(page));
        params.set("per_page", String(perPage));
      }
      const { data } = await api.get(`${FILMS_API}?${params.toString()}`, {
        signal,
      });
      const items = Array.isArray(data) ? data : data.results || [];
      const count = Array.isArray(data)
        ? items.length
        : data.count ?? items.length;
      return { items, count };
    },
  });

  const statsQuery = useQuery({
    queryKey: [...queryKeys.films, "stats", appliedFilters, language],
    queryFn: async ({ signal }) => {
      const query = buildFilterParams().toString();
      const { data } = await api.get(
        `${FILMS_API}dashboard_stats/${query ? `?${query}` : ""}`,
        { signal }
      );
      return data;
    },
  });

  const films = listQuery.data?.items ?? [];
  const totalCount = listQuery.data?.count ?? 0;
  const filterOptions = optionsQuery.data ?? EMPTY_OPTIONS;
  const dashboardStats = statsQuery.data ?? null;
  const isLoading = listQuery.isLoading;
  const isFetching = listQuery.isFetching && !listQuery.isLoading;
  const loadError = listQuery.isError;

  // Страховка от «сгоревшей» страницы (404 «Invalid page») — на первую.
  useRecoverFromInvalidPage(page, listQuery.error, () =>
    updateParams({ [PAGE_PARAM]: "" })
  );

  // После мутаций (списание, удаление, импорт) обновляем всё про плёнки:
  // список, сводку и справочники фильтров.
  const loadData = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.films }),
    [queryClient]
  );

  const availableFormats = filterOptions.formats || [];
  const availableColorTypes = filterOptions.color_types || [];
  const availableTypes = filterOptions.film_types || [];
  const availableIsos = (filterOptions.isos || []).map((value) =>
    String(value)
  );

  const formatOptions = availableFormats.map((value) => ({
    value,
    label: filmFormatLabel(value, t),
  }));
  const filmTypeOptions = availableTypes.map((value) => ({
    value,
    label: filmTypeLabel(value, t),
  }));
  const colorTypeOptions = availableColorTypes.map((value) => ({
    value,
    label: filmColorLabel(value, t),
  }));

  const asArray = (value) =>
    Array.isArray(value) ? value : value ? [value] : [];

  const appliedChips = [];
  if (appliedFilters.searchTerm) {
    appliedChips.push({
      key: "searchTerm",
      value: "",
      label: t("films.filters.badgeSearch", {
        value: appliedFilters.searchTerm,
      }),
      className: "badge-soft-primary",
    });
  }
  asArray(appliedFilters.format).forEach((value) => {
    appliedChips.push({
      key: "format",
      value,
      label: t("films.filters.badgeFormat", {
        value: filmFormatLabel(value, t),
      }),
      className: "badge-soft",
    });
  });
  asArray(appliedFilters.film_type).forEach((value) => {
    appliedChips.push({
      key: "film_type",
      value,
      label: t("films.filters.badgeType", {
        value: filmTypeLabel(value, t),
      }),
      className: "badge-soft-info",
    });
  });
  asArray(appliedFilters.color_type).forEach((value) => {
    appliedChips.push({
      key: "color_type",
      value,
      label: t("films.filters.badgeColor", {
        value: filmColorLabel(value, t),
      }),
      className: "badge-soft-warning",
    });
  });
  asArray(appliedFilters.iso).forEach((value) => {
    appliedChips.push({
      key: "iso",
      value,
      label: t("films.filters.badgeIso", { value }),
      className: "badge-soft-primary",
    });
  });
  if (appliedFilters.quantity_min || appliedFilters.quantity_max) {
    appliedChips.push({
      key: "quantity",
      value: "",
      label: t("films.filters.badgeQuantity", {
        from: appliedFilters.quantity_min || "0",
        to: appliedFilters.quantity_max || "∞",
      }),
      className: "badge-soft-success",
    });
  }
  if (appliedFilters.expiry_date_from || appliedFilters.expiry_date_to) {
    appliedChips.push({
      key: "expiry",
      value: "",
      label: t("films.filters.badgeExpiry", {
        from: formatExpiryMonth(appliedFilters.expiry_date_from) || "∞",
        to: formatExpiryMonth(appliedFilters.expiry_date_to) || "∞",
      }),
      className: "badge-soft-danger",
    });
  }

  // Адрес меняется из ссылок и кнопок «Применить»/«Сбросить» — держим черновик
  // формы в соответствии с применёнными фильтрами.
  const urlQuery = searchParams.toString();
  useEffect(() => {
    const applied = filtersFromSearchParams(
      new URLSearchParams(urlQuery),
      FILM_FILTER_KEYS,
      FILM_MULTI_KEYS
    );
    setFilters({ ...emptyFilters(), ...applied });
    setSearchTerm(applied.searchTerm || "");
    setIsFiltersExpanded(Object.keys(applied).length > 0);
  }, [urlQuery]);

  // Возврат из формы плёнки — в этот же отфильтрованный список.
  const returnTo = { listSearch: urlQuery };

  const applyUrlFilters = useCallback(
    (nextFilters) => {
      setSearchParams(
        withPerPage(
          searchParamsFromFilters(
            nextFilters,
            FILM_FILTER_KEYS,
            FILM_MULTI_KEYS
          ),
          perPage
        ),
        { replace: true }
      );
    },
    [perPage, setSearchParams]
  );

  const applyFilters = () => {
    const nextFilters = { ...filters, searchTerm: searchTerm.trim() };
    // Применённые фильтры — в адрес (вместе с размером страницы): возврат из
    // формы и перезагрузка их сохранят, ссылкой можно поделиться.
    applyUrlFilters(nextFilters);
  };

  const resetFilters = () => {
    setSearchTerm("");
    setFilters(emptyFilters());
    applyUrlFilters({});
  };

  const removeAppliedFilter = (key, value) => {
    const next = { ...appliedFilters };
    if (key === "searchTerm") {
      delete next.searchTerm;
    } else if (key === "quantity") {
      delete next.quantity_min;
      delete next.quantity_max;
    } else if (key === "expiry") {
      delete next.expiry_date_from;
      delete next.expiry_date_to;
    } else if (FILM_MULTI_KEYS.includes(key)) {
      const remaining = (next[key] || []).filter((item) => item !== value);
      if (remaining.length) next[key] = remaining;
      else delete next[key];
    }
    applyUrlFilters(next);
  };

  const handlePerPageChange = (event) => {
    const value = event.target.value;
    // "all" — показать всё; остальные значения приходят строкой.
    updateParams({
      [PER_PAGE_PARAM]: value === String(DEFAULT_PER_PAGE) ? "" : value,
      [PAGE_PARAM]: "",
    });
  };

  const handleSearchChange = (event) => {
    setSearchTerm(event.target.value);
  };

  const handleFilterChange = (event) => {
    const { name, value } = event.target;
    setFilters((previous) => ({ ...previous, [name]: value }));
  };

  const handleMultiFilterChange = (name, values) => {
    setFilters((previous) => ({ ...previous, [name]: values }));
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter") {
      applyFilters();
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`${FILMS_API}${id}/`);
      setShowDeleteConfirm(null);
      toast.success(t("films.messages.deleted"));
      if (films.length === 1 && page > 1) {
        updateParams({ [PAGE_PARAM]: page - 1 === 1 ? "" : page - 1 });
      } else {
        loadData();
      }
    } catch (error) {
      toast.error(t("films.messages.deleteError"));
    }
  };

  const handleUseOne = async (id) => {
    try {
      const response = await api.post(`${FILMS_API}${id}/use_one/`, {
        create_draft: createScanDraft,
      });

      if (response.status === 200) {
        if (response.data?.scan_draft) {
          toast.info(t("films.messages.scanDraftCreated"));
          // Каталог покажет новый черновик — сбрасываем его кэш.
          queryClient.invalidateQueries({ queryKey: queryKeys.scans });
        }
        if (response.data && response.data.status === "last item removed") {
          toast.success(t("films.messages.lastRollWrittenOff"));
          if (films.length === 1 && page > 1) {
            updateParams({ [PAGE_PARAM]: page - 1 === 1 ? "" : page - 1 });
          } else {
            loadData();
          }
        } else {
          toast.success(t("films.messages.rollWrittenOff"));
          loadData();
        }
      }
      setShowUseConfirm(null);
    } catch (error) {
      toast.error(t("films.messages.writeOffError"));
      loadData();
    }
  };

  const handleExportXlsx = () => {
    if (totalCount === 0) {
      toast.info(t("films.messages.noDataToExport"));
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const query = buildFilterParams().toString();
    exportFile(
      (options) =>
        api.get(`${FILMS_API}export_xlsx/${query ? `?${query}` : ""}`, options),
      `photochem_films_${date}.xlsx`,
      t("films.messages.exported")
    );
  };

  const handleImportSuccess = () => {
    loadData();
  };

  const formatPrice = (price) => {
    if (!price) return "—";
    return formatCurrency(price, currency, locale);
  };

  if (isLoading) {
    return <Loader />;
  }

  if (loadError && !listQuery.data) {
    return (
      <div className="container-fluid mt-4">
        <DataUnavailable
          title={t("films.unavailable.title")}
          message={t("films.unavailable.message")}
          onRetry={loadData}
        />
      </div>
    );
  }

  const totalPages =
    perPage === "all" ? 1 : Math.max(1, Math.ceil(totalCount / perPage));

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > totalPages) return;
    updateParams({ [PAGE_PARAM]: nextPage === 1 ? "" : nextPage });
  };
  const dashboardGroups = (dashboardStats?.groups || []).map((group) => ({
    key: group.key,
    title: group.title,
    count: group.count,
    badge: group.units <= 3 ? t("films.dashboard.low") : null,
    badgeClass: "badge-soft-warning",
    stats: [
      {
        label: t("films.dashboard.total"),
        value: Number(group.units || 0).toLocaleString(locale),
        unit: t("units.pcs"),
      },
      ...(group.color_units > 0
        ? [{
            label: t("films.dashboard.color"),
            value: Number(group.color_units).toLocaleString(locale),
            unit: t("units.pcs"),
          }]
        : []),
      ...(group.bw_units > 0
        ? [{
            label: t("films.dashboard.bw"),
            value: Number(group.bw_units).toLocaleString(locale),
            unit: t("units.pcs"),
          }]
        : []),
    ],
    value: group.value,
    action: {
      to: {
        pathname: "/films/new",
        search: `?format=${encodeURIComponent(group.key)}`,
      },
      state: returnTo,
      label: t("films.dashboard.add"),
    },
  }));

  // Колонки таблицы: заголовки, ширины и рендер ячеек в одном месте.
  const columns = [
    {
      key: "number",
      header: t("films.table.number"),
      cellClassName: "text-center fw-bold",
      render: (film, index) => index + 1,
    },
    {
      key: "name",
      header: t("films.table.name"),
      render: (film) => <KnowledgeLink kind="film" name={film.name} />,
    },
    {
      key: "iso",
      header: "ISO",
      render: (film) => film.iso,
    },
    {
      key: "format",
      header: t("films.table.format"),
      render: (film) =>
        film.format === "sheet"
          ? t("films.format.sheet")
          : film.format === "135"
          ? t("films.format.135short")
          : film.format,
    },
    {
      key: "frames",
      header: t("films.table.frames"),
      render: (film) => film.frames ?? "—",
    },
    {
      key: "type",
      header: t("films.table.type"),
      render: (film) =>
        film.film_type === "negative"
          ? t("films.type.negative")
          : film.film_type === "reversal"
          ? t("films.type.reversal")
          : t("films.type.slide"),
    },
    {
      key: "color",
      header: t("films.table.color"),
      render: (film) =>
        film.color_type === "color" ? (
          <span className="badge badge-soft-success">
            {t("films.color.color")}
          </span>
        ) : (
          <span className="badge badge-soft">{t("films.color.bw")}</span>
        ),
    },
    {
      key: "quantity",
      header: t("films.table.quantity"),
      render: (film) => `${film.quantity} ${t("units.pcs")}`,
    },
    {
      key: "price",
      header: t("films.table.price"),
      render: (film) => formatPrice(film.price_per_roll),
    },
    {
      key: "expiry",
      header: t("films.table.expiry"),
      cellClassName: (film) =>
        isExpiredMonth(film.expiry_date) ? "text-danger" : "",
      render: (film) => formatExpiryMonth(film.expiry_date) || "—",
    },
    {
      key: "notes",
      header: t("films.table.notes"),
      cellClassName: "small",
      render: (film) => film.notes || "—",
    },
    actionsColumn({
      header: t("films.table.actions"),
      render: (film) => (
        <TableActions>
          <button
            type="button"
            className="btn btn-sm btn-outline-success"
            onClick={() => setShowUseConfirm(film.id)}
            title={t("films.actions.writeOff")}
            disabled={film.quantity <= 0}
          >
            <BiMinus />
          </button>
          <EditAction
            to={`/films/edit/${film.id}`}
            state={returnTo}
            title={t("films.actions.edit")}
          />
          <DeleteAction
            onClick={() => setShowDeleteConfirm(film.id)}
            title={t("films.actions.delete")}
          />
        </TableActions>
      ),
    }),
  ];

  return (
    <KnowledgeIndexProvider kinds={["film"]}>
    <div className="container-fluid mt-4">
      {/* === ДЕСКТОП === */}
      <div className="d-none d-lg-flex justify-content-between align-items-center mb-4">
        <h1 className="h1 mb-0" style={{ color: "var(--text-primary)" }}>
          <BiFilm className="me-2" />
          {t("films.title")}
          <HelpLink article="films" />
        </h1>
        <div className="d-flex gap-2">
          <button
            onClick={handleExportXlsx}
            className="btn btn-outline-primary"
            disabled={films.length === 0 || isExporting}
            title={t("films.exportXlsxTitle")}
          >
            {isExporting ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                {t("films.generating", { percent: exportProgress })}
              </>
            ) : (
              <>
                <BiDownload className="me-2" />
                {t("films.exportExcel")}
              </>
            )}
          </button>
          <button
            onClick={() => setShowImportModal(true)}
            className="btn btn-outline-primary"
            title={t("films.importXlsxTitle")}
          >
            <BiUpload className="me-2" />
            {t("films.importExcel")}
          </button>
          <Link to="/films/new" state={returnTo} className="btn btn-primary">
            <BiPlusCircle className="me-2" />
            {t("actions.add")}
          </Link>
        </div>
      </div>

      {/* === МОБИЛЬНЫЙ === */}
      <div className="d-lg-none d-flex flex-column gap-3 mb-4">
        <h1 className="h4 mb-0" style={{ color: "var(--text-primary)" }}>
          {t("films.title")}
          <HelpLink article="films" />
        </h1>
        <div className="mobile-actions">
          <button
            onClick={handleExportXlsx}
            className="btn btn-outline-primary btn-sm"
            disabled={films.length === 0 || isExporting}
          >
            {isExporting ? (
              <span className="spinner-border spinner-border-sm" />
            ) : (
              <>
                <BiDownload className="me-1" />
                {t("films.excel")}
              </>
            )}
          </button>
          <button
            onClick={() => setShowImportModal(true)}
            className="btn btn-outline-primary btn-sm"
          >
            <BiUpload className="me-1" />
            {t("films.importShort")}
          </button>
          <Link to="/films/new" state={returnTo} className="btn btn-primary btn-sm mobile-actions-primary">
            <BiPlusCircle className="me-1" />
            {t("actions.add")}
          </Link>
        </div>
      </div>

      {isExporting && (
        <div className="progress mb-3">
          <div
            className="progress-bar progress-bar-striped progress-bar-animated"
            role="progressbar"
            style={{ width: `${exportProgress}%` }}
            aria-valuenow={exportProgress}
            aria-valuemin="0"
            aria-valuemax="100"
          >
            {exportProgress}%
          </div>
        </div>
      )}

      <div className="d-lg-none mobile-filter-toolbar mb-3">
        <button
          className="btn btn-outline-primary d-flex align-items-center"
          onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
          type="button"
          aria-expanded={isFiltersExpanded}
          aria-controls="films-filters-panel"
        >
          <BiFilter className="me-2" />
          {t("films.filters.title")}
          {isFiltersExpanded ? (
            <BiChevronUp className="ms-2" />
          ) : (
            <BiChevronDown className="ms-2" />
          )}
        </button>

      </div>

      <div
        id="films-filters-panel"
        className={`card mb-4 ${isFiltersExpanded ? "" : "d-none d-lg-flex"}`}
      >
        <div className="card-body">
          <div className="row g-3">
            <div className="col-12 col-md-6 col-lg-4">
              <label className="form-label">{t("films.filters.search")}</label>
              <div className="input-group">
                <span className="input-group-text">
                  <BiSearch />
                </span>
                <input
                  type="text"
                  className="form-control"
                  placeholder={t("films.filters.searchPlaceholder")}
                  value={searchTerm}
                  onChange={handleSearchChange}
                  onKeyDown={handleKeyDown}
                />
              </div>
            </div>

            <div className="col-12 col-md-6 col-lg-8 filter-film-conditions">
              <div className="filter-sections-inner">
                <div className="filter-condition-block">
                  <MultiSelectPills
                    id="films-format-filter"
                    label={t("films.filters.format")}
                    options={formatOptions}
                    selected={filters.format}
                    onChange={(values) =>
                      handleMultiFilterChange("format", values)
                    }
                    clearLabel={t("films.filters.clear")}
                  />
                </div>

                <div className="filter-divider" aria-hidden="true" />

                <div className="filter-condition-block">
                  <MultiSelectPills
                    id="films-type-filter"
                    label={t("films.filters.filmType")}
                    options={filmTypeOptions}
                    selected={filters.film_type}
                    onChange={(values) =>
                      handleMultiFilterChange("film_type", values)
                    }
                    clearLabel={t("films.filters.clear")}
                  />
                </div>

                <div className="filter-divider" aria-hidden="true" />

                <div className="filter-condition-block">
                  <MultiSelectPills
                    id="films-color-filter"
                    label={t("films.filters.colorType")}
                    options={colorTypeOptions}
                    selected={filters.color_type}
                    onChange={(values) =>
                      handleMultiFilterChange("color_type", values)
                    }
                    clearLabel={t("films.filters.clear")}
                  />
                </div>
              </div>
            </div>

            <div className="col-12 col-md-6 col-lg-3">
              <MultiSelectDropdown
                id="films-iso-filter"
                label={t("films.filters.iso")}
                options={availableIsos}
                selected={filters.iso}
                onChange={(values) => handleMultiFilterChange("iso", values)}
                allLabel={t("films.filters.allIso", {
                  count: availableIsos.length,
                })}
                searchPlaceholder={t("films.filters.searchOptions")}
                clearLabel={t("films.filters.clear")}
              />
            </div>

            <div className="col-12 col-md-6 col-lg-3 filter-section-start">
              <div className="row g-2">
                <div className="col-12 col-sm-6">
                  <label className="form-label">{t("films.filters.quantityFrom")}</label>
                  <input
                    type="number"
                    className="form-control"
                    name="quantity_min"
                    value={filters.quantity_min}
                    onChange={handleFilterChange}
                    min="0"
                  />
                </div>
                <div className="col-12 col-sm-6">
                  <label className="form-label">{t("films.filters.quantityTo")}</label>
                  <input
                    type="number"
                    className="form-control"
                    name="quantity_max"
                    value={filters.quantity_max}
                    onChange={handleFilterChange}
                    min="0"
                  />
                </div>
              </div>
            </div>

            <div className="col-12 col-md-6 col-lg-6 filter-section-start">
              <div className="row g-2">
                <div className="col-12 col-sm-6">
                  <label className="form-label">{t("films.filters.expiryFrom")}</label>
                  <MonthYearInput
                    name="expiry_date_from"
                    value={monthPart(filters.expiry_date_from)}
                    onChange={(value) =>
                      setFilters((previous) => ({
                        ...previous,
                        expiry_date_from: value,
                      }))
                    }
                  />
                </div>
                <div className="col-12 col-sm-6">
                  <label className="form-label">{t("films.filters.expiryTo")}</label>
                  <MonthYearInput
                    name="expiry_date_to"
                    value={monthPart(filters.expiry_date_to)}
                    onChange={(value) =>
                      setFilters((previous) => ({
                        ...previous,
                        expiry_date_to: value,
                      }))
                    }
                  />
                </div>
              </div>
            </div>

          </div>

          <div className="d-flex justify-content-end gap-2 mt-3">
            <button
              className="btn btn-outline-secondary"
              onClick={resetFilters}
              title={t("films.filters.resetTitle")}
            >
              <BiReset className="me-2" />
              {t("films.filters.reset")}
            </button>
            <button className="btn btn-primary" onClick={applyFilters}>
              <BiSearch className="me-2" />
              {t("films.filters.apply")}
            </button>
          </div>
        </div>
      </div>

      {appliedChips.length > 0 && (
        <div className="mb-3">
          <AppliedFilterChips
            chips={appliedChips}
            onRemove={removeAppliedFilter}
            removeLabel={t("films.filters.removeFilter")}
          />
        </div>
      )}

      {dashboardStats && (
        <InventoryDashboard
          groups={dashboardGroups}
          alerts={dashboardStats.alerts || []}
          totalCount={dashboardStats.total_count ?? totalCount}
          filteredCount={dashboardStats.filtered_count ?? totalCount}
          totalValue={dashboardStats.total_value || 0}
          currency={currency}
          hasActiveFilters={hasAppliedFilters}
          onResetFilters={resetFilters}
          groupIcon={BiFilm}
          emptyText={
            hasAppliedFilters
              ? t("films.empty.dashboardFiltered")
              : t("films.empty.dashboardEmpty")
          }
        />
      )}

      <ListRefreshStatus
        isFetching={isFetching}
        error={loadError}
        onRetry={loadData}
        label={t("films.refreshing")}
      />

      {/* === ДЕСКТОП: ТАБЛИЦА === */}
        <DataTable
          id="films-table"
          columns={columns}
          rows={films}
          rowKey={(film) => film.id}
          empty={
            <div className="alert alert-info mb-0">
              {hasAppliedFilters ? (
                t("films.empty.notFound")
              ) : (
                <>
                  {t("films.empty.none")}{" "}
                  <Link to="/films/new" state={returnTo} className="alert-link">
                    {t("films.empty.addFirst")}
                  </Link>
                </>
              )}
            </div>
          }
        />

      {/* === МОБИЛЬНЫЕ: КАРТОЧКИ === */}
      <div className="d-lg-none">
        {films.length > 0 ? (
          films.map((film, index) => (
            <div key={film.id} className="card mb-3">
              <div className="card-body">
                <h6 className="card-title mb-2">
                  <span className="fw-bold me-2">{index + 1}.</span>
                  <KnowledgeLink kind="film" name={film.name} />
                </h6>
                <div className="small text-muted mb-2">
                  <strong>ISO:</strong> {film.iso} | <strong>{t("films.table.format")}:</strong>{" "}
                  {film.format === "sheet"
                    ? t("films.format.sheet")
                    : film.format === "135"
                    ? t("films.format.135short")
                    : film.format}
                </div>
                <div className="small text-muted mb-2">
                  <strong>{t("films.table.type")}:</strong>{" "}
                  {film.film_type === "negative"
                    ? t("films.type.negative")
                    : film.film_type === "reversal"
                    ? t("films.type.reversal")
                    : t("films.type.slide")}{" "}
                  | <strong>{t("films.table.color")}:</strong>{" "}
                  {film.color_type === "color" ? (
                    <span className="badge badge-soft-success">{t("films.color.color")}</span>
                  ) : (
                    <span className="badge badge-soft">{t("films.color.bw")}</span>
                  )}
                </div>
                <div className="small text-muted mb-2">
                  <strong>{t("films.table.quantity")}:</strong> {film.quantity} {t("units.pcs")} |{" "}
                  <strong>{t("films.table.frames")}:</strong> {film.frames ?? "—"} |{" "}
                  <strong>{t("films.table.priceShort")}:</strong> {formatPrice(film.price_per_roll)}
                </div>
                <div className="small text-muted mb-2">
                  <strong>{t("films.table.expiry")}:</strong>{" "}
                  <span className={isExpiredMonth(film.expiry_date) ? "text-danger" : ""}>
                    {formatExpiryMonth(film.expiry_date) || "—"}
                  </span>
                </div>
                {film.notes && (
                  <p className="small text-muted fst-italic mb-2">{film.notes}</p>
                )}
                <div className="mobile-card-actions d-flex gap-2">
                  <button
                    className="btn btn-sm btn-outline-success"
                    onClick={() => setShowUseConfirm(film.id)}
                    title={t("films.actions.writeOff")}
                    disabled={film.quantity <= 0}
                  >
                    <BiMinus />
                  </button>

                  <Link
                    to={`/films/edit/${film.id}`}
                    state={returnTo}
                    className="btn btn-sm btn-outline-primary"
                    title={t("films.actions.edit")}
                  >
                    <BiEdit />
                  </Link>

                  <button
                    className="btn btn-sm btn-outline-danger"
                    onClick={() => setShowDeleteConfirm(film.id)}
                    title={t("films.actions.delete")}
                  >
                    <BiTrash />
                  </button>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="alert alert-info">
            {hasAppliedFilters ? (
              t("films.empty.notFound")
            ) : (
              <>
                {t("films.empty.none")}{" "}
                <Link to="/films/new" state={returnTo} className="alert-link">
                  {t("films.empty.addFirst")}
                </Link>
              </>
            )}
          </div>
        )}
      </div>

      <ListPagination
        currentPage={page}
        totalPages={totalPages}
        onPageChange={handlePageChange}
        perPage={perPage}
        onPerPageChange={handlePerPageChange}
        totalCount={totalCount}
        shownCount={films.length}
        selectId="films-per-page"
      />

      <ScrollToTopButton />

      <ConfirmModal
        isOpen={!!showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(null)}
        onConfirm={() => handleDelete(showDeleteConfirm)}
        title={t("films.confirmDelete.title")}
        message={t("films.confirmDelete.message")}
        confirmText={t("films.confirmDelete.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      <ConfirmModal
        isOpen={!!showUseConfirm}
        onClose={() => setShowUseConfirm(null)}
        onConfirm={() => handleUseOne(showUseConfirm)}
        title={t("films.confirmUse.title")}
        message={t("films.confirmUse.message")}
        confirmText={t("films.confirmUse.confirm")}
        cancelText={t("actions.cancel")}
      >
        <div className="form-check mt-3">
          <input
            className="form-check-input"
            type="checkbox"
            id="create-scan-draft"
            checked={createScanDraft}
            onChange={(event) => setCreateScanDraft(event.target.checked)}
          />
          <label className="form-check-label" htmlFor="create-scan-draft">
            {t("films.confirmUse.createDraft")}
          </label>
          <div className="form-text">
            {t("films.confirmUse.createDraftHint")}
          </div>
        </div>
      </ConfirmModal>

      <ImportFilmsModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={handleImportSuccess}
      />
    </div>
    </KnowledgeIndexProvider>
  );
};

export default MyFilms;
