// frontend\src\pages\ScanCatalog.js
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import api from "../../api/api";
import { SCANS_API } from "../../constants";
import { toast } from "react-toastify";
import ListPagination from "../../components/ListPagination";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ListRefreshStatus from "../../components/ListRefreshStatus";
import { ScanDraftCard, ScanDraftTableRow } from "../../components/ScanDraftRow";
import FilmCell from "../../components/FilmCell";
import KnowledgeLink from "../../components/KnowledgeLink";
import { KnowledgeIndexProvider } from "../../components/KnowledgeIndex";
import DeveloperLabCell from "../../components/DeveloperLabCell";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import MultiSelectPills from "../../components/MultiSelectPills";
import MultiSelectDropdown from "../../components/MultiSelectDropdown";
import AppliedFilterChips from "../../components/AppliedFilterChips";
import { useAuth } from "../../hooks/useAuth";
import { useFileExport } from "../../hooks/useFileExport";
import { formatFilmFormatFull } from "../../utils/filmDetail";
import {
  developmentTimeText,
  developmentTypeText,
  eiText,
} from "../../utils/scanDisplay";
import { splitLensNames } from "../../utils/knowledgeLinks";
import { useTranslation } from "react-i18next";
import HelpLink from "../../components/HelpLink";
import { usePageTitle } from "../../hooks/usePageTitle";
import { currentLocale } from "../../i18n";
import ConfirmModal from "../../components/ConfirmModal";
import ImportScansModal from "../../components/ImportScansModal";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRecoverFromInvalidPage } from "../../hooks/useRecoverFromInvalidPage";
import { queryKeys } from "../../queryClient";
import { scanFilterOptionsQuery } from "../../api/scanOptions";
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
  BiFilter,
  BiCollection,
  BiChevronDown,
  BiChevronUp,
  BiSearch,
  BiPrinter,
  BiPlusCircle,
  BiEdit,
  BiTrash,
  BiDuplicate,
  BiLinkExternal,
  BiReset,
  BiDownload,
  BiUpload,
  BiInfoCircle,
} from "react-icons/bi";
import DataTable, {
  actionsColumn,
  CopyAction,
  DeleteAction,
  EditAction,
  TableActions,
} from "../../components/DataTable";

const MULTI_FILTER_KEYS = ["film", "film_format", "ei", "camera", "lenses"];
const FILTER_KEYS = [
  "film",
  "film_format",
  "ei",
  "development_type",
  "camera",
  "lenses",
  "from_date",
  "to_date",
];

// Значения фильтров по умолчанию: нужны и для старта, и для сброса кнопкой.
// Мульти-фильтры всегда массивы, остальные — строки.
const emptyFilters = () => ({
  film: [],
  film_format: [],
  ei: [],
  camera: [],
  lenses: [],
  development_type: "",
  from_date: "",
  to_date: "",
});

const EMPTY_FILTER_OPTIONS = {
  films: [],
  cameras: [],
  lenses: [],
  filmFormats: [],
  eiValues: [],
  hasUnsetFormat: false,
  hasUnsetEi: false,
};

const ScanCatalog = () => {
  const { t } = useTranslation();

  usePageTitle("scans.catalog.title");

  const [searchParams, setSearchParams] = useSearchParams();
  // Применённые фильтры читаются из адреса — без отдельного состояния, чтобы
  // «назад», перезагрузка и возврат из формы открывали тот же отфильтрованный
  // список.
  const appliedFilters = filtersFromSearchParams(
    searchParams,
    FILTER_KEYS,
    MULTI_FILTER_KEYS
  );
  const hasAppliedFilters = Object.keys(appliedFilters).length > 0;

  // Пагинация живёт в адресе вместе с фильтрами: ссылка самодостаточна.
  const currentPage = readPage(searchParams);
  const perPage = readPerPage(searchParams);
  const [showConfirm, setShowConfirm] = useState(null);
  const [showImportModal, setShowImportModal] = useState(false);
  // Черновик формы фильтров: применяется кнопкой и попадает в адрес.
  const [searchTerm, setSearchTerm] = useState(
    appliedFilters.searchTerm || ""
  );
  const [filters, setFilters] = useState(() => ({
    ...emptyFilters(),
    ...appliedFilters,
  }));
  const [isFiltersExpanded, setIsFiltersExpanded] =
    useState(hasAppliedFilters);
  const location = useLocation();
  // Диапазон сдвинувшихся номеров: какие этикетки надо перепечатать.
  // Приходит из ответа API (create/update/delete) или из ScanRecord.
  const [renumbered, setRenumbered] = useState(
    () => location.state?.renumbered ?? null
  );
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { isExporting, exportProgress, exportFile } = useFileExport();

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/login");
      return;
    }
  }, [isAuthenticated, authLoading, navigate]);

  // Адрес меняется из ссылок («Техника»), из кнопок «Применить»/«Сбросить» и
  // пагинации — держим черновик формы в соответствии с применёнными фильтрами.
  const urlQuery = searchParams.toString();
  useEffect(() => {
    const applied = filtersFromSearchParams(
      new URLSearchParams(urlQuery),
      FILTER_KEYS,
      MULTI_FILTER_KEYS
    );
    setFilters({ ...emptyFilters(), ...applied });
    setSearchTerm(applied.searchTerm || "");
    setIsFiltersExpanded(Object.keys(applied).length > 0);
  }, [urlQuery]);

  // Любое изменение адреса — через этот помощник: пустые значения вычищаем,
  // иначе в ссылке остаются хвосты вида `page=`.
  const updateParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(patch).forEach(([key, value]) => {
        if (value === "" || value === null || value === undefined) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      });
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  // Возврат из формы скана — в этот же отфильтрованный список.
  const returnTo = { listSearch: urlQuery };

  const queryClient = useQueryClient();

  // Значения фильтров (сканы + черновики) меняются редко — кэшируем дольше списка.
  const filterOptionsQuery = useQuery({
    ...scanFilterOptionsQuery,
    enabled: isAuthenticated,
  });

  const buildFilterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (appliedFilters.searchTerm) {
      params.set("search", appliedFilters.searchTerm);
    }
    MULTI_FILTER_KEYS.forEach((key) => {
      const raw = appliedFilters[key];
      const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
      values.filter(Boolean).forEach((value) => params.append(key, value));
    });
    if (appliedFilters.development_type) {
      params.set("development_type", appliedFilters.development_type);
    }
    if (appliedFilters.from_date) {
      params.set("from_date", appliedFilters.from_date);
    }
    if (appliedFilters.to_date) {
      params.set("to_date", appliedFilters.to_date);
    }
    return params;
  }, [appliedFilters]);

  const listQuery = useQuery({
    queryKey: [
      ...queryKeys.scans,
      "list",
      appliedFilters,
      currentPage,
      perPage,
    ],
    enabled: isAuthenticated,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams(buildFilterParams());

      if (perPage === "all") {
        params.set("per_page", "all");
      } else {
        params.set("page", String(currentPage));
        params.set("per_page", String(perPage));
      }

      const query = params.toString();
      const { data } = await api.get(
        `${SCANS_API}${query ? `?${query}` : ""}`,
        { signal }
      );
      const results = data.results || data;
      const count = data.count !== undefined ? data.count : results.length;
      const scanCount =
        data.scan_count !== undefined
          ? data.scan_count
          : results.filter((item) => (item.kind || "scan") !== "draft").length;
      const draftCount =
        data.draft_count !== undefined
          ? data.draft_count
          : results.filter((item) => item.kind === "draft").length;
      return { results, count, scanCount, draftCount };
    },
  });

  const items = (listQuery.data?.results ?? []).map((item) => ({
    ...item,
    kind: item.kind || "scan",
  }));
  const totalCount = listQuery.data?.count ?? 0;
  const scanCount = listQuery.data?.scanCount ?? 0;
  const totalPages =
    perPage === "all" ? 1 : Math.max(1, Math.ceil(totalCount / perPage));
  const filterOptions = filterOptionsQuery.data ?? EMPTY_FILTER_OPTIONS;
  const catalogCount = filterOptionsQuery.data?.catalogCount;
  const isLoading = listQuery.isLoading;
  const isFetching = listQuery.isFetching && !listQuery.isLoading;
  const loadError = listQuery.isError;

  // Страховка от «сгоревшей» страницы (404 «Invalid page»): возвращаемся на первую.
  useRecoverFromInvalidPage(currentPage, listQuery.error, () =>
    updateParams({ [PAGE_PARAM]: "" })
  );

  // Перезагрузка каталога после мутаций: список, справочники и черновики.
  const loadData = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.scans }),
    [queryClient]
  );

  const handleDelete = async (id) => {
    try {
      const response = await api.delete(`${SCANS_API}${id}/`);
      setRenumbered(response?.data?.renumbered ?? null);
      setShowConfirm(null);
      // Номера каталога могли сдвинуться — перезагружаем список,
      // а не просто убираем строку из локального состояния.
      if (items.length === 1 && currentPage > 1) {
        updateParams({ [PAGE_PARAM]: currentPage - 1 === 1 ? "" : currentPage - 1 });
      } else {
        loadData();
      }
      toast.success(t("scans.catalog.messages.deleted"), {
        position: "top-right",
        autoClose: 3000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
      });
    } catch (error) {
      console.error("Ошибка удаления:", error);
      toast.error(t("scans.catalog.messages.deleteError"), {
        position: "top-right",
        autoClose: 5000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
      });
    }
  };

  const handleOpenDraft = (draft) => {
    navigate("/catalog/new", {
      state: { copyFrom: draft, draftId: draft.id, ...returnTo },
    });
  };

  // Копия черновика — форма с теми же полями (как у обычной записи): из неё
  // можно сохранить и новый скан, и новый черновик.
  const handleCopyDraft = (draft) => {
    navigate("/catalog/new", { state: { copyFrom: draft, ...returnTo } });
  };

  const handleDeleteDraft = async (draft) => {
    try {
      await api.delete(`${SCANS_API}drafts/${draft.id}/`);
      if (items.length === 1 && currentPage > 1) {
        updateParams({
          [PAGE_PARAM]: currentPage - 1 === 1 ? "" : currentPage - 1,
        });
      } else {
        // Черновик — часть общего списка каталога, поэтому сбрасываем его.
        queryClient.invalidateQueries({ queryKey: queryKeys.scans });
      }
      toast.success(t("scans.drafts.deleted"), { position: "top-right" });
    } catch (error) {
      console.error("Ошибка удаления черновика:", error);
      toast.error(t("scans.drafts.deleteError"), { position: "top-right" });
    }
  };

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > totalPages) return;
    updateParams({ [PAGE_PARAM]: nextPage === 1 ? "" : nextPage });
  };

  const handleSearchChange = (e) => {
    setSearchTerm(e.target.value);
  };

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleMultiFilterChange = (name, values) => {
    setFilters((prev) => ({
      ...prev,
      [name]: values,
    }));
  };

  const applyUrlFilters = useCallback(
    (nextFilters) => {
      setSearchParams(
        withPerPage(
          searchParamsFromFilters(
            nextFilters,
            FILTER_KEYS,
            MULTI_FILTER_KEYS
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
    // формы и перезагрузка их сохранят, ссылкой можно поделиться. Страница
    // сбрасывается на первую — в адресе её просто нет.
    applyUrlFilters(nextFilters);
  };

  const resetFilters = () => {
    setSearchTerm("");
    setFilters(emptyFilters());
    applyUrlFilters({});
  };

  // Снятие одного чипа сразу меняет выборку (и сбрасывает страницу на первую).
  const removeAppliedFilter = (key, value) => {
    const next = { ...appliedFilters };
    if (key === "searchTerm") {
      delete next.searchTerm;
    } else if (key === "dates") {
      delete next.from_date;
      delete next.to_date;
    } else if (key === "development_type") {
      delete next.development_type;
    } else if (MULTI_FILTER_KEYS.includes(key)) {
      const remaining = (next[key] || []).filter((item) => item !== value);
      if (remaining.length) next[key] = remaining;
      else delete next[key];
    }
    applyUrlFilters(next);
  };

  const handleExportLabels = (range = null) => {
    if (!range && scanCount === 0) {
      toast.info(t("scans.catalog.messages.noDataToExport"));
      return;
    }

    let query = "";
    if (range) {
      // Перепечатка сдвинутых номеров — ровно диапазон, без фильтров.
      query = `?from=${range.from}&to=${range.to}`;
    } else {
      const filterQuery = buildFilterParams().toString();
      if (filterQuery) query = `?${filterQuery}`;
    }
    exportFile(
      (options) => api.get(`${SCANS_API}export-labels/file/${query}`, options),
      "film_labels.pdf",
      range
        ? t("scans.catalog.messages.labelsRange", {
            from: range.from,
            to: range.to,
          })
        : t("scans.catalog.messages.labelsExported")
    );
  };

  const handleExportXlsx = () => {
    if (catalogCount === 0) {
      toast.info(t("scans.catalog.messages.noDataToExport"));
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    // Экспорт/импорт — всегда весь каталог, фильтры к нему не применяются.
    exportFile(
      (options) => api.get(`${SCANS_API}export_xlsx/`, options),
      `photochem_scans_${date}.xlsx`,
      t("scans.catalog.messages.catalogExported")
    );
  };

  const handleImportSuccess = () => {
    // После импорта — перезагрузка с 1-й страницы, потому что
    // номера каталога пересчитаны и порядок мог измениться
    updateParams({ [PAGE_PARAM]: "" });
    loadData();
  };

  const handlePerPageChange = (event) => {
    const value = event.target.value;
    updateParams({
      [PER_PAGE_PARAM]: value === String(DEFAULT_PER_PAGE) ? "" : value,
      [PAGE_PARAM]: "",
    });
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      applyFilters();
    }
  };

  const formatOptions = [
    ...filterOptions.filmFormats.map((value) => ({
      value,
      label: formatFilmFormatFull(value, t),
    })),
    ...(filterOptions.hasUnsetFormat
      ? [{ value: "none", label: t("scans.catalog.filters.formatNone") }]
      : []),
  ];

  const eiOptions = [
    ...filterOptions.eiValues.map((value) => ({
      value: String(value),
      label: String(value),
    })),
    ...(filterOptions.hasUnsetEi
      ? [{ value: "none", label: t("scans.catalog.filters.eiNone") }]
      : []),
  ];

  const asArray = (value) =>
    Array.isArray(value) ? value : value ? [value] : [];

  const appliedChips = [];
  if (appliedFilters.searchTerm) {
    appliedChips.push({
      key: "searchTerm",
      value: "",
      label: t("scans.catalog.filters.chipSearch", {
        value: appliedFilters.searchTerm,
      }),
      className: "badge-soft-primary",
    });
  }
  asArray(appliedFilters.film).forEach((value) => {
    appliedChips.push({
      key: "film",
      value,
      label: t("scans.catalog.filters.chipFilm", { value }),
      className: "badge-soft",
    });
  });
  asArray(appliedFilters.film_format).forEach((value) => {
    appliedChips.push({
      key: "film_format",
      value,
      label: t("scans.catalog.filters.chipFormat", {
        value:
          value === "none"
            ? t("scans.catalog.filters.formatNone")
            : formatFilmFormatFull(value, t),
      }),
      className: "badge-soft-info",
    });
  });
  asArray(appliedFilters.ei).forEach((value) => {
    appliedChips.push({
      key: "ei",
      value,
      label: t("scans.catalog.filters.chipEi", {
        value: value === "none" ? t("scans.catalog.filters.eiNone") : value,
      }),
      className: "badge-soft-primary",
    });
  });
  asArray(appliedFilters.camera).forEach((value) => {
    appliedChips.push({
      key: "camera",
      value,
      label: t("scans.catalog.filters.chipCamera", { value }),
      className: "badge-soft-warning",
    });
  });
  asArray(appliedFilters.lenses).forEach((value) => {
    appliedChips.push({
      key: "lenses",
      value,
      label: t("scans.catalog.filters.chipLenses", { value }),
      className: "badge-soft-success",
    });
  });
  if (appliedFilters.development_type) {
    appliedChips.push({
      key: "development_type",
      value: "",
      label: t("scans.catalog.filters.chipDevelopment", {
        value:
          appliedFilters.development_type === "home"
            ? t("scans.catalog.filters.home")
            : t("scans.catalog.filters.lab"),
      }),
      className: "badge-soft-info",
    });
  }
  if (appliedFilters.from_date || appliedFilters.to_date) {
    appliedChips.push({
      key: "dates",
      value: "",
      label: t("scans.catalog.filters.chipDates", {
        from: appliedFilters.from_date || "∞",
        to: appliedFilters.to_date || "∞",
      }),
      className: "badge-soft-danger",
    });
  }

  const labelsTitle = hasAppliedFilters
    ? t("scans.catalog.labelsTitleByFilter", { count: scanCount })
    : t("scans.catalog.labelsTitleAll", { count: scanCount });

  if (isLoading) {
    return <Loader />;
  }

  if (loadError && !listQuery.data) {
    return (
      <div className="container-fluid mt-4">
        <DataUnavailable
          title={t("scans.catalog.unavailableTitle")}
          message={t("scans.catalog.unavailableMessage")}
          onRetry={loadData}
        />
      </div>
    );
  }

  // Колонки таблицы: заголовки, ширины и рендер ячеек в одном месте.
  const columns = [
    {
      key: "number",
      header: t("scans.catalog.number"),
      style: { width: "50px" },
      cellClassName: "text-center fw-bold",
      render: (scan) => scan.catalog_number,
    },
    {
      key: "date",
      header: t("scans.catalog.table.date"),
      style: { width: "100px" },
      render: (scan) =>
        scan.scan_date
          ? new Date(scan.scan_date).toLocaleDateString(currentLocale())
          : "—",
    },
    {
      key: "location",
      header: t("scans.catalog.table.location"),
      render: (scan) => scan.location || "—",
    },
    {
      key: "camera",
      header: t("scans.catalog.table.camera"),
      render: (scan) =>
        scan.camera ? (
          <KnowledgeLink kind="camera" name={scan.camera} />
        ) : (
          "—"
        ),
    },
    {
      key: "lenses",
      header: t("scans.catalog.table.lenses"),
      render: (scan) => {
        const lenses = splitLensNames(scan.lenses);
        return lenses.length ? (
          <div className="d-flex flex-wrap gap-1">
            {lenses.map((lens, index) => (
              <KnowledgeLink
                key={`${lens}-${index}`}
                kind="lens"
                name={lens}
                className="badge badge-soft text-decoration-none"
              />
            ))}
          </div>
        ) : (
          "—"
        );
      },
    },
    {
      key: "film",
      header: t("scans.catalog.table.film"),
      render: (scan) => (
        <FilmCell
          film={scan.film}
          filmFormat={scan.film_format}
          frames={scan.frames}
        />
      ),
    },
    {
      key: "developmentType",
      header: t("scans.catalog.table.developmentType"),
      render: (scan) => (
        <>
          {developmentTypeText(scan, t)}
          {eiText(scan) ? (
            <div className="small text-muted">{eiText(scan)}</div>
          ) : null}
        </>
      ),
    },
    {
      key: "developerLab",
      header: t("scans.catalog.table.developerLab"),
      render: (scan) => <DeveloperLabCell item={scan} />,
    },
    {
      key: "time",
      header: t("scans.catalog.table.time"),
      render: (scan) => developmentTimeText(scan),
    },
    {
      key: "comments",
      header: t("scans.catalog.table.comments"),
      cellClassName: "small",
      render: (scan) => scan.comments || "—",
    },
    {
      key: "link",
      header: t("scans.catalog.table.link"),
      render: (scan) =>
        scan.link ? (
          <a
            href={scan.link}
            target="_blank"
            rel="noopener noreferrer"
            className="text-decoration-none"
          >
            <BiLinkExternal />
          </a>
        ) : (
          "—"
        ),
    },
    actionsColumn({
      header: t("scans.catalog.table.actions"),
      render: (scan) => (
        <TableActions>
          <EditAction
            to={`/catalog/edit/${scan.id}`}
            state={returnTo}
            title={t("scans.catalog.actions.edit")}
          />
          <CopyAction
            to="/catalog/new"
            state={{ copyFrom: scan, ...returnTo }}
            title={t("scans.catalog.actions.copy")}
          />
          <DeleteAction
            onClick={() => setShowConfirm(scan.id)}
            title={t("scans.catalog.actions.delete")}
          />
        </TableActions>
      ),
    }),
  ];

  return (
    <KnowledgeIndexProvider kinds={["camera", "lens", "film", "developer", "lab"]}>
      <div className="container-fluid mt-4">
      {/* === ДЕСКТОП: Полные кнопки === */}
      <div className="d-none d-lg-flex justify-content-between align-items-center mb-4">
        <h1 className="mb-0">
          <BiCollection className="me-2" />
          {t("scans.catalog.title")}
          <HelpLink article="scan-catalog" />
        </h1>
        <div className="d-flex gap-2">
          <button
            onClick={handleExportXlsx}
            className="btn btn-outline-primary"
            disabled={catalogCount === 0 || isExporting}
            title={t("scans.catalog.exportXlsxTitle")}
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
            title={t("scans.catalog.importXlsxTitle")}
          >
            <BiUpload className="me-2" />
            {t("scans.catalog.importExcel")}
          </button>
          <Link to="/catalog/new" state={returnTo} className="btn btn-primary">
            <BiPlusCircle className="me-2" />
            {t("actions.add")}
          </Link>
        </div>
      </div>

      {/* === МОБИЛЬНЫЙ === */}
      <div className="d-lg-none d-flex flex-column gap-3 mb-4">
        <h1 className="h4 mb-0">
          {t("scans.catalog.title")}
          <HelpLink article="scan-catalog" />
        </h1>
        <div className="mobile-actions">
          <button
            onClick={handleExportXlsx}
            className="btn btn-outline-primary btn-sm"
            disabled={catalogCount === 0 || isExporting}
          >
            {isExporting ? (
              <span className="spinner-border spinner-border-sm" />
            ) : (
              <><BiDownload className="me-1" />Excel</>
            )}
          </button>
          <button
            onClick={() => setShowImportModal(true)}
            className="btn btn-outline-primary btn-sm"
          >
            <BiUpload className="me-1" />
            {t("scans.catalog.importShort")}
          </button>
          <Link to="/catalog/new" state={returnTo} className="btn btn-primary btn-sm mobile-actions-primary">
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
          aria-controls="scans-filters-panel"
        >
          <BiFilter className="me-2" />
          {t("scans.catalog.filters.title")}
          {isFiltersExpanded ? (
            <BiChevronUp className="ms-2" />
          ) : (
            <BiChevronDown className="ms-2" />
          )}
        </button>
      </div>

      <div
        id="scans-filters-panel"
        className={`card mb-4 ${isFiltersExpanded ? "" : "d-none d-lg-flex"}`}
      >
        <div className="card-body">
          <div className="row g-3">
            <div className="col-12 col-md-6 col-lg-3 filter-order-1">
              <label className="form-label">{t("scans.catalog.filters.search")}</label>
              <div className="input-group">
                <span className="input-group-text">
                  <BiSearch />
                </span>
                <input
                  type="text"
                  className="form-control"
                  placeholder={t("scans.catalog.filters.searchPlaceholder")}
                  value={searchTerm}
                  onChange={handleSearchChange}
                  onKeyDown={handleKeyDown}
                />
              </div>
            </div>

            <div className="col-12 col-md-6 col-lg-3 filter-order-2">
              <MultiSelectDropdown
                id="scans-film-filter"
                label={t("scans.catalog.filters.film")}
                options={filterOptions.films}
                selected={filters.film}
                onChange={(values) => handleMultiFilterChange("film", values)}
                allLabel={t("scans.catalog.filters.allFilms")}
                searchPlaceholder={t("scans.catalog.filters.searchOptions")}
                clearLabel={t("scans.catalog.filters.clear")}
              />
            </div>

            <div className="col-12 col-md-6 col-lg-2 filter-order-5">
              <label className="form-label">
                  {t("scans.catalog.filters.developmentType")}
                </label>
              <select
                className="form-select"
                name="development_type"
                value={filters.development_type}
                onChange={handleFilterChange}
              >
                <option value="">{t("scans.catalog.filters.all")}</option>
                <option disabled>---</option>
                <option value="home">{t("scans.catalog.filters.home")}</option>
                <option value="lab">{t("scans.catalog.filters.lab")}</option>
              </select>
            </div>

            <div className="col-12 col-md-6 col-lg-3 filter-order-3">
              <MultiSelectDropdown
                id="scans-camera-filter"
                label={t("scans.catalog.filters.camera")}
                options={filterOptions.cameras}
                selected={filters.camera}
                onChange={(values) => handleMultiFilterChange("camera", values)}
                allLabel={t("scans.catalog.filters.allCameras")}
                searchPlaceholder={t("scans.catalog.filters.searchOptions")}
                clearLabel={t("scans.catalog.filters.clear")}
              />
            </div>

            {(formatOptions.length > 0 || eiOptions.length > 0) && (
              <div className="col-12 col-lg-6 col-xl-7 filter-order-6 filter-film-conditions">
                <div className="filter-film-conditions-inner">
                  {formatOptions.length > 0 && (
                    <div className="filter-condition-block">
                      <MultiSelectPills
                        id="scans-format-filter"
                        label={t("scans.catalog.filters.filmFormat")}
                        options={formatOptions}
                        selected={filters.film_format}
                        onChange={(values) =>
                          handleMultiFilterChange("film_format", values)
                        }
                        clearLabel={t("scans.catalog.filters.clear")}
                      />
                    </div>
                  )}
                  {formatOptions.length > 0 && eiOptions.length > 0 && (
                    <div className="filter-divider" aria-hidden="true" />
                  )}
                  {eiOptions.length > 0 && (
                    <div className="filter-condition-block">
                      <MultiSelectPills
                        id="scans-ei-filter"
                        label={t("scans.catalog.filters.ei")}
                        options={eiOptions}
                        selected={filters.ei}
                        onChange={(values) =>
                          handleMultiFilterChange("ei", values)
                        }
                        clearLabel={t("scans.catalog.filters.clear")}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="col-12 col-md-6 col-lg-3 filter-order-4">
              <MultiSelectDropdown
                id="scans-lenses-filter"
                label={t("scans.catalog.filters.lenses")}
                options={filterOptions.lenses}
                selected={filters.lenses}
                onChange={(values) => handleMultiFilterChange("lenses", values)}
                allLabel={t("scans.catalog.filters.allLenses")}
                searchPlaceholder={t("scans.catalog.filters.searchOptions")}
                clearLabel={t("scans.catalog.filters.clear")}
              />
            </div>

            <div className="col-12 col-md-6 col-lg-4 col-xl-3 filter-order-7 filter-dates">
              <div className="row g-2">
                <div className="col-12 col-sm-6">
                  <label className="form-label">{t("scans.catalog.filters.dateFrom")}</label>
                  <input
                    type="date"
                    className="form-control"
                    name="from_date"
                    value={filters.from_date}
                    onChange={handleFilterChange}
                  />
                </div>
                <div className="col-12 col-sm-6">
                  <label className="form-label">{t("scans.catalog.filters.dateTo")}</label>
                  <input
                    type="date"
                    className="form-control"
                    name="to_date"
                    value={filters.to_date}
                    onChange={handleFilterChange}
                  />
                </div>
              </div>
            </div>

          </div>

          <div className="form-text mt-2">
            {t("scans.catalog.filtersScopeHint")}
          </div>

          <div className="d-flex justify-content-end gap-2 mt-3">
            <button
              className="btn btn-outline-secondary"
              onClick={resetFilters}
              title={t("scans.catalog.filters.resetTitle")}
            >
              <BiReset className="me-2" />
              {t("scans.catalog.filters.reset")}
            </button>
            <button className="btn btn-primary" onClick={applyFilters}>
              <BiSearch className="me-2" />
              {t("scans.catalog.filters.apply")}
            </button>
          </div>
        </div>
      </div>

      <ListRefreshStatus
        isFetching={isFetching}
        error={loadError}
        onRetry={loadData}
        label={t("scans.catalog.refreshing")}
      />

      {(appliedChips.length > 0 || scanCount > 0) && (
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
          <AppliedFilterChips
            chips={appliedChips}
            onRemove={removeAppliedFilter}
            removeLabel={t("scans.catalog.filters.removeFilter")}
          />
          <button
            type="button"
            onClick={() => handleExportLabels()}
            className="btn btn-outline-primary ms-auto"
            disabled={scanCount === 0 || isExporting}
            title={labelsTitle}
          >
            {isExporting ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" />
                {t("scans.catalog.generating")}
              </>
            ) : (
              <>
                <BiPrinter className="me-2" />
                {t("scans.catalog.labelsCount", { count: scanCount })}
              </>
            )}
          </button>
        </div>
      )}

      {renumbered && (
        <div className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <BiInfoCircle className="me-1" />
            {t("scans.catalog.renumberedPrefix")}{" "}
            <strong>
              {t("scans.catalog.number")}
              {renumbered.from}–{t("scans.catalog.number")}
              {renumbered.to}
            </strong>
            {t("scans.catalog.renumberedSuffix")}
          </div>
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-sm btn-warning"
              onClick={() => handleExportLabels(renumbered)}
              disabled={isExporting}
            >
              <BiPrinter className="me-1" />
              {t("scans.catalog.printRange", {
                from: renumbered.from,
                to: renumbered.to,
              })}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => setRenumbered(null)}
            >
              {t("scans.catalog.hide")}
            </button>
          </div>
        </div>
      )}

      {/* === ДЕСКТОП: ТАБЛИЦА === */}
      <DataTable
        id="scans-table"
        columns={columns}
        rows={items}
        rowKey={(item) => `${item.kind}-${item.id}`}
        renderRow={(item) =>
          item.kind === "draft" ? (
            <ScanDraftTableRow
              draft={item}
              onOpen={handleOpenDraft}
              onCopy={handleCopyDraft}
              onDelete={handleDeleteDraft}
            />
          ) : null
        }
        empty={
          !isLoading && (
            <div className="alert alert-info mb-0">
              {hasAppliedFilters ? (
                t("scans.catalog.empty.notFound")
              ) : (
                <>
                  {t("scans.catalog.empty.nonePrefix")}{" "}
                  <Link
                    to="/catalog/new"
                    state={returnTo}
                    className="alert-link"
                  >
                    {t("scans.catalog.empty.createFirst")}
                  </Link>
                  .
                </>
              )}
            </div>
          )
        }
      />

      {/* === МОБИЛЬНЫЕ === */}
      <div className="d-lg-none">
        {items.length > 0 ? (
          items.map((item) =>
            item.kind === "draft" ? (
              <ScanDraftCard
                key={`draft-${item.id}`}
                draft={item}
                onOpen={handleOpenDraft}
                onCopy={handleCopyDraft}
                onDelete={handleDeleteDraft}
              />
            ) : (
              <div key={`scan-${item.id}`} className="card mb-3">
                <div className="card-body">
                  <h6 className="card-title mb-2">
                    <span className="fw-bold me-2">
                      {t("scans.catalog.number")}
                      {item.catalog_number}
                    </span>
                    {item.scan_date ? new Date(item.scan_date).toLocaleDateString(currentLocale()) : "—"}
                  </h6>
                  <div className="small text-muted mb-2"><strong>{t("scans.catalog.table.location")}:</strong> {item.location || "—"}</div>
                  <div className="small text-muted mb-2">
                    <strong>{t("scans.catalog.table.camera")}:</strong>{" "}
                    {item.camera ? (
                      <KnowledgeLink kind="camera" name={item.camera} />
                    ) : (
                      "—"
                    )}
                  </div>
                  <div className="small text-muted mb-2">
                    <strong>{t("scans.catalog.table.lenses")}:</strong>{" "}
                    {splitLensNames(item.lenses).length > 0 ? (
                      splitLensNames(item.lenses).map((lens, index) => (
                        <KnowledgeLink
                          key={`${lens}-${index}`}
                          kind="lens"
                          name={lens}
                          className="badge badge-soft text-decoration-none me-1"
                        />
                      ))
                    ) : (
                      "—"
                    )}
                  </div>
                  <div className="small text-muted mb-2"><strong>{t("scans.catalog.table.film")}:</strong>{" "}
                    <FilmCell
                      film={item.film}
                      filmFormat={item.film_format}
                      frames={item.frames}
                    />
                  </div>
                  <div className="small text-muted mb-2">
                    <strong>{t("scans.catalog.table.developmentType")}:</strong>{" "}
                    {developmentTypeText(item, t)}
                    {eiText(item) ? (
                      <div className="small text-muted">{eiText(item)}</div>
                    ) : null}
                  </div>
                  <div className="small text-muted mb-2">
                    <strong>{t("scans.catalog.table.developerLab")}:</strong>{" "}
                    <DeveloperLabCell item={item} />
                  </div>
                  <div className="small text-muted mb-2">
                    <strong>{t("scans.catalog.table.time")}:</strong>{" "}
                    {developmentTimeText(item)}
                  </div>
                  {item.comments && (
                    <p className="small text-muted fst-italic mb-2">{item.comments}</p>
                  )}
                  <div className="small text-muted mb-2">
                    <strong>{t("scans.catalog.table.link")}:</strong>{" "}
                    {item.link ? (
                      <a href={item.link} target="_blank" rel="noopener noreferrer" className="text-decoration-none">
                        <BiLinkExternal className="me-1" />
                        {t("scans.catalog.actions.open")}
                      </a>
                    ) : ("—")}
                  </div>
                  <div className="mobile-card-actions d-flex gap-2">
                    <Link to={`/catalog/edit/${item.id}`} state={returnTo} className="btn btn-sm btn-outline-primary" title={t("scans.catalog.actions.edit")}>
                      <BiEdit />
                    </Link>
                    <Link to="/catalog/new" state={{ copyFrom: item, ...returnTo }} className="btn btn-sm btn-outline-secondary" title={t("scans.catalog.actions.copy")}>
                      <BiDuplicate />
                    </Link>
                    <button className="btn btn-sm btn-outline-danger" onClick={() => setShowConfirm(item.id)} title={t("scans.catalog.actions.delete")}>
                      <BiTrash />
                    </button>
                  </div>
                </div>
              </div>
            )
          )
        ) : (
          <div className="alert alert-info">
            {!isLoading && (
              <>
                {hasAppliedFilters ? (
                  t("scans.catalog.empty.notFound")
                ) : (
                  <>{t("scans.catalog.empty.nonePrefix")} <Link to="/catalog/new" state={returnTo} className="alert-link">{t("scans.catalog.empty.createFirst")}</Link>.</>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <ScrollToTopButton />

      <ListPagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={handlePageChange}
        perPage={perPage}
        onPerPageChange={handlePerPageChange}
        totalCount={totalCount}
        shownCount={items.length}
        selectId="scans-per-page"
      />

      <ConfirmModal
        isOpen={!!showConfirm}
        onClose={() => setShowConfirm(null)}
        onConfirm={() => handleDelete(showConfirm)}
        title={t("scans.catalog.confirmDelete.title")}
        message={t("scans.catalog.confirmDelete.message")}
        confirmText={t("scans.catalog.confirmDelete.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      <ImportScansModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={handleImportSuccess}
      />
      </div>
    </KnowledgeIndexProvider>
  );
};

export default ScanCatalog;
