// frontend/src/pages/Knowledge/KnowledgeList.js
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
  BiCamera,
  BiChevronDown,
  BiChevronUp,
  BiDownload,
  BiDuplicate,
  BiEdit,
  BiFilter,
  BiGitMerge,
  BiPlus,
  BiReset,
  BiSearch,
  BiTrash,
  BiUpload,
} from "react-icons/bi";
import api from "../../api/api";
import { KNOWLEDGE_API } from "../../constants";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ConfirmModal from "../../components/ConfirmModal";
import KnowledgeMergeModal from "../../components/KnowledgeMergeModal";
import MarkdownNote from "../../components/MarkdownNote";
import ImportKnowledgeModal from "../../components/ImportKnowledgeModal";
import MultiSelectPills from "../../components/MultiSelectPills";
import MultiSelectDropdown from "../../components/MultiSelectDropdown";
import AppliedFilterChips from "../../components/AppliedFilterChips";
import HelpLink from "../../components/HelpLink";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useAuth } from "../../hooks/useAuth";
import { useFileExport } from "../../hooks/useFileExport";
import { useLanguage } from "../../hooks/useLanguage";
import { formatCurrency } from "../../utils/currency";
import { formatFilmFormat, formatFilmFormatFull } from "../../utils/filmDetail";
import {
  filtersFromSearchParams,
  searchParamsFromFilters,
} from "../../utils/filterUrl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../queryClient";
import DataTable, { actionsColumn, CopyAction, DeleteAction, EditAction, MergeAction, TableActions } from "../../components/DataTable";

// Стабильная «пустая» ссылка: иначе useMemo ниже пересчитывался бы каждый рендер.
const EMPTY_ROWS = [];
const EMPTY_VALUES = [];

const GEAR_MULTI_KEYS = [
  "status",
  "condition",
  "format",
  "lens_type",
  "brand",
  "mount",
];
const GEAR_STATUS_ORDER = ["in_use", "borrowed", "wishlist", "sold", "broken"];
const GEAR_CONDITION_ORDER = ["excellent", "good", "fair", "poor", "parts"];

const emptyGearFilters = () => ({
  status: [],
  condition: [],
  format: [],
  lens_type: [],
  brand: [],
  mount: [],
});

// В черновик попадают только непустые мультизначения из адреса.
const pickGearFilters = (source) => {
  const result = emptyGearFilters();
  GEAR_MULTI_KEYS.forEach((key) => {
    if (source[key]?.length) result[key] = source[key];
  });
  return result;
};

const collectUniqueValues = (rows, getter) => {
  const values = new Set();
  rows.forEach((row) => {
    const value = getter(row);
    if (value) values.add(String(value));
  });
  return [...values].sort((a, b) => a.localeCompare(b));
};

// Сводка по отфильтрованным строкам: считаем только сохранённые карточки,
// как и бэкенд; производные строки истории в сводку не входят.
const summarizeGearRows = (rows) => {
  const cards = rows.map((row) => row.card).filter(Boolean);
  const byStatus = {
    in_use: 0,
    borrowed: 0,
    wishlist: 0,
    sold: 0,
    broken: 0,
  };
  let spent = 0;
  cards.forEach((card) => {
    if (Object.prototype.hasOwnProperty.call(byStatus, card.status)) {
      byStatus[card.status] += 1;
    }
    // Как на бэкенде: проданная техника вернула деньги, хотелка не куплена,
    // взятое на тест у знакомых не покупалось.
    if (!["sold", "wishlist", "borrowed"].includes(card.status)) {
      spent += Number(card.purchase_price) || 0;
    }
  });
  return {
    total: cards.length,
    ...byStatus,
    spent,
  };
};

const STATUS_CLASS = {
  in_use: "badge-soft-success",
  borrowed: "badge-soft-info",
  wishlist: "badge-soft-warning",
  sold: "badge-soft",
  broken: "badge-soft-danger",
};

const formatDate = (value, locale) => {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
};

const KnowledgeList = ({ kind: routeKind = "camera" }) => {
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const { currency } = useAuth();
  const navigate = useNavigate();
  const kind = routeKind === "lens" ? "lens" : "camera";
  const listPath = kind === "lens" ? "/knowledge/lenses" : "/knowledge/cameras";
  const [searchParams, setSearchParams] = useSearchParams();

  // Применённые фильтры и поиск живут в адресе: ссылкой можно поделиться,
  // «назад» и возврат из формы карточки открывают тот же список.
  const urlQuery = searchParams.toString();
  const appliedFilters = filtersFromSearchParams(
    searchParams,
    GEAR_MULTI_KEYS,
    GEAR_MULTI_KEYS
  );
  // Старые ссылки с ?q= тоже читаем, новый адрес пишем с ?search=.
  const search = appliedFilters.searchTerm || searchParams.get("q") || "";
  const statusFilters = appliedFilters.status || EMPTY_VALUES;
  const conditionFilters = appliedFilters.condition || EMPTY_VALUES;
  const formatFilters = appliedFilters.format || EMPTY_VALUES;
  const lensTypeFilters = appliedFilters.lens_type || EMPTY_VALUES;
  const brandFilters = appliedFilters.brand || EMPTY_VALUES;
  const mountFilters = appliedFilters.mount || EMPTY_VALUES;

  const [searchInput, setSearchInput] = useState(search);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(
    () => Boolean(search) || Object.keys(appliedFilters).length > 0
  );
  const [draftFilters, setDraftFilters] = useState(() => ({
    ...emptyGearFilters(),
    ...pickGearFilters(appliedFilters),
  }));

  // Адрес меняется извне (вкладка, чипы, сброс) — синхронизируем черновик.
  useEffect(() => {
    const params = new URLSearchParams(urlQuery);
    const applied = filtersFromSearchParams(
      params,
      GEAR_MULTI_KEYS,
      GEAR_MULTI_KEYS
    );
    setSearchInput(applied.searchTerm || params.get("q") || "");
    setDraftFilters({ ...emptyGearFilters(), ...pickGearFilters(applied) });
    setIsFiltersExpanded(
      Object.keys(applied).length > 0 || Boolean(params.get("q"))
    );
  }, [urlQuery]);

  const applyUrlFilters = useCallback(
    (nextFilters) => {
      setSearchParams(
        searchParamsFromFilters(
          nextFilters,
          GEAR_MULTI_KEYS,
          GEAR_MULTI_KEYS
        ),
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const applyFilters = () => {
    const trimmedSearch = searchInput.trim();
    setSearchInput(trimmedSearch);
    applyUrlFilters({
      ...draftFilters,
      searchTerm: trimmedSearch,
    });
  };

  const resetFilters = () => {
    setSearchInput("");
    setDraftFilters(emptyGearFilters());
    applyUrlFilters({});
  };

  const setDraftFilterValues = (key, values) => {
    setDraftFilters((previous) => ({ ...previous, [key]: values }));
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyFilters();
    }
  };

  // Возврат из формы карточки — в этот же список (путь + поиск).
  const returnTo = { listPath, listSearch: searchParams.toString() };
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [showImportModal, setShowImportModal] = useState(false);
  // Ручное слияние дублей: исходная строка и признак отправки запроса.
  const [mergeSource, setMergeSource] = useState(null);
  const [isMerging, setIsMerging] = useState(false);
  const { isExporting, exportProgress, exportFile } = useFileExport();

  usePageTitle(kind === "lens" ? "knowledge.tabs.lens" : "knowledge.tabs.camera");

  const endpoint = kind === "lens" ? "lenses" : "cameras";

  const queryClient = useQueryClient();

  const overviewQuery = useQuery({
    queryKey: [...queryKeys.knowledge, "overview", kind],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(`${KNOWLEDGE_API}overview/?kind=${kind}`, {
        signal,
      });
      return {
        rows: Array.isArray(data?.rows) ? data.rows : [],
        summary: data?.summary || null,
      };
    },
  });

  const rows = overviewQuery.data?.rows ?? EMPTY_ROWS;
  const summary = overviewQuery.data?.summary ?? null;
  const isLoading = overviewQuery.isLoading;
  const loadError = overviewQuery.isError;

  // После импорта, объединения и удаления перезагружаем сводку и список.
  const loadData = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.knowledge }),
    [queryClient]
  );

  const brandOptions = useMemo(
    () => collectUniqueValues(rows, (row) => row.card?.brand),
    [rows]
  );

  const mountOptions = useMemo(
    () => collectUniqueValues(rows, (row) => row.card?.mount),
    [rows]
  );

  const statusOptions = useMemo(() => {
    const present = new Set(rows.map((row) => row.card?.status).filter(Boolean));
    return GEAR_STATUS_ORDER.filter((value) => present.has(value)).map(
      (value) => ({ value, label: t(`knowledge.status.${value}`) })
    );
  }, [rows, t]);

  const conditionOptions = useMemo(() => {
    const present = new Set(
      rows.map((row) => row.card?.condition).filter(Boolean)
    );
    return GEAR_CONDITION_ORDER.filter((value) => present.has(value)).map(
      (value) => ({ value, label: t(`knowledge.condition.${value}`) })
    );
  }, [rows, t]);

  const detailFilterKey = kind === "lens" ? "lens_type" : "format";
  const detailFilterValues =
    kind === "lens" ? lensTypeFilters : formatFilters;
  const draftDetailValues =
    kind === "lens" ? draftFilters.lens_type : draftFilters.format;
  const detailOptions = useMemo(() => {
    const present = new Set(
      rows.map((row) => row.card?.[detailFilterKey]).filter(Boolean)
    );
    return [...present].map((value) => ({
      value,
      label:
        kind === "lens"
          ? value === "prime"
            ? t("knowledge.form.lensTypePrime")
            : value === "zoom"
              ? t("knowledge.form.lensTypeZoom")
              : value
          : formatFilmFormatFull(value, t) || value,
    }));
  }, [rows, kind, detailFilterKey, t]);

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const card = row.card || {};
      if (query) {
        const haystack = [row.name, card.serial_number]
          .filter(Boolean)
          .map((value) => String(value).toLowerCase());
        if (!haystack.some((value) => value.includes(query))) return false;
      }
      if (brandFilters.length && !brandFilters.includes(card.brand)) {
        return false;
      }
      if (mountFilters.length && !mountFilters.includes(card.mount)) {
        return false;
      }
      if (statusFilters.length && !statusFilters.includes(card.status)) {
        return false;
      }
      if (
        conditionFilters.length &&
        !conditionFilters.includes(card.condition)
      ) {
        return false;
      }
      if (
        kind === "camera" &&
        formatFilters.length &&
        !formatFilters.includes(card.format)
      ) {
        return false;
      }
      if (
        kind === "lens" &&
        lensTypeFilters.length &&
        !lensTypeFilters.includes(card.lens_type)
      ) {
        return false;
      }
      return true;
    });
  }, [
    rows,
    search,
    brandFilters,
    mountFilters,
    statusFilters,
    conditionFilters,
    formatFilters,
    lensTypeFilters,
    kind,
  ]);

  const hasAppliedFilters = Boolean(
    search ||
      statusFilters.length ||
      conditionFilters.length ||
      formatFilters.length ||
      lensTypeFilters.length ||
      brandFilters.length ||
      mountFilters.length
  );
  const filteredSummary = useMemo(
    () => summarizeGearRows(visibleRows),
    [visibleRows]
  );
  const displaySummary = hasAppliedFilters ? filteredSummary : summary;

  // Ссылка на каталог сканов с включённым фильтром по этой технике.
  const catalogLink = (name) =>
    `${kind === "lens" ? "/catalog?lenses" : "/catalog?camera"}=${encodeURIComponent(
      name
    )}`;

  // «Формат» у камеры (это формат плёнки) и «Оптика» у объектива: фокусные и
  // диафрагма. Тип «фикс/зум» не пишем — он и так виден по диапазону.
  const detailsFor = (card) => {
    if (!card) return "—";

    if (kind === "lens") {
      const parts = [];
      const min = card.focal_min ? Number(card.focal_min) : null;
      const max = card.focal_max ? Number(card.focal_max) : null;
      const mm = t("knowledge.units.mm");
      if (min && max) {
        parts.push(min === max ? `${min} ${mm}` : `${min}–${max} ${mm}`);
      } else if (min || max) {
        parts.push(`${min ?? max} ${mm}`);
      }

      // У зума диафрагма меняется с фокусным: f/3.5–4.5.
      const apertureMin = card.aperture_min ? Number(card.aperture_min) : null;
      const apertureMax = card.aperture_max ? Number(card.aperture_max) : null;
      if (apertureMin && apertureMax && apertureMin !== apertureMax) {
        parts.push(`f/${apertureMin}–${apertureMax}`);
      } else if (apertureMin || apertureMax) {
        parts.push(`f/${apertureMax ?? apertureMin}`);
      }

      return parts.join(" · ") || "—";
    }

    return formatFilmFormat(card.format, t) || "—";
  };

  const detailsLabel =
    kind === "lens" ? t("knowledge.table.optics") : t("knowledge.table.format");

  const detailFilterLabel =
    kind === "lens" ? t("knowledge.form.lensType") : t("knowledge.form.format");

  const appliedChips = [];
  if (search) {
    appliedChips.push({
      key: "search",
      value: "",
      label: t("knowledge.filters.chip", {
        label: t("knowledge.filters.search"),
        value: search,
      }),
      className: "badge-soft-primary",
    });
  }
  brandFilters.forEach((value) => {
    appliedChips.push({
      key: "brand",
      value,
      label: t("knowledge.filters.chip", {
        label: t("knowledge.filters.brand"),
        value,
      }),
      className: "badge-soft-info",
    });
  });
  mountFilters.forEach((value) => {
    appliedChips.push({
      key: "mount",
      value,
      label: t("knowledge.filters.chip", {
        label: t("knowledge.filters.mount"),
        value,
      }),
      className: "badge-soft",
    });
  });
  statusFilters.forEach((value) => {
    appliedChips.push({
      key: "status",
      value,
      label: t("knowledge.filters.chip", {
        label: t("knowledge.table.status"),
        value: t(`knowledge.status.${value}`),
      }),
      className: "badge-soft-success",
    });
  });
  conditionFilters.forEach((value) => {
    appliedChips.push({
      key: "condition",
      value,
      label: t("knowledge.filters.chip", {
        label: t("knowledge.table.condition"),
        value: t(`knowledge.condition.${value}`),
      }),
      className: "badge-soft-warning",
    });
  });
  detailFilterValues.forEach((value) => {
    const option = detailOptions.find((item) => item.value === value);
    appliedChips.push({
      key: detailFilterKey,
      value,
      label: t("knowledge.filters.chip", {
        label: detailFilterLabel,
        value: option?.label || value,
      }),
      className: "badge-soft-info",
    });
  });

  const removeGearFilter = (key, value) => {
    const next = {
      ...appliedFilters,
      // Старый ?q= при снятии любого чипа мигрируем в ?search=.
      searchTerm: appliedFilters.searchTerm || search || undefined,
    };
    if (key === "search") {
      delete next.searchTerm;
    } else if (GEAR_MULTI_KEYS.includes(key)) {
      const remaining = (next[key] || []).filter((item) => item !== value);
      if (remaining.length) next[key] = remaining;
      else delete next[key];
    }
    applyUrlFilters(next);
  };

  const handleExportXlsx = () => {
    if (rows.length === 0) {
      toast.info(t("knowledge.messages.noDataToExport"));
      return;
    }
    exportFile(
      (options) => api.get(`${KNOWLEDGE_API}${endpoint}/export_xlsx/`, options),
      `photochem_knowledge_${endpoint}.xlsx`,
      t("knowledge.messages.exported")
    );
  };

  const handleDelete = async () => {
    if (!confirmDelete?.card) return;
    try {
      await api.delete(`${KNOWLEDGE_API}${endpoint}/${confirmDelete.card.id}/`);
      toast.success(t("knowledge.messages.deleted"));
      setConfirmDelete(null);
      loadData();
    } catch (error) {
      toast.error(t("knowledge.messages.deleteError"));
      setConfirmDelete(null);
    }
  };

  // Объединение карточки с историей: переименовываем карточку в то написание,
  // которое уже есть в каталоге сканов — после этого строки склеиваются.
  const handleMerge = async (row) => {
    if (!row?.card || !row.suggested) return;
    try {
      await api.post(`${KNOWLEDGE_API}merge/`, {
        kind,
        card_id: row.card.id,
        target_name: row.suggested.name,
      });
      toast.success(t("knowledge.messages.merged", { name: row.suggested.name }));
      loadData();
    } catch (error) {
      toast.error(t("knowledge.messages.mergeError"));
    }
  };

  // Ручное слияние двух строк (названия не вложены друг в друга):
  // связанные записи и карточки объединяет бэкенд одним запросом.
  const handleRowMerge = async (targetRow) => {
    if (!mergeSource || !targetRow) return;
    setIsMerging(true);
    try {
      await api.post(`${KNOWLEDGE_API}merge/`, {
        kind,
        source_name: mergeSource.name,
        target_name: targetRow.name,
      });
      toast.success(t("knowledge.merge.done", { name: targetRow.name }));
      setMergeSource(null);
      loadData();
    } catch (error) {
      toast.error(t("knowledge.messages.mergeError"));
    } finally {
      setIsMerging(false);
    }
  };

  if (isLoading) {
    return <Loader />;
  }

  if (loadError) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("knowledge.messages.unavailableTitle")}
          message={t("knowledge.messages.unavailableMessage")}
          onRetry={loadData}
        />
      </div>
    );
  }

  // Колонки таблицы: заголовки, ширины и рендер ячеек в одном месте.
  const columns = [
    {
      key: "name",
      header: t("knowledge.table.name"),
      style: { minWidth: "170px" },
      render: (row) => (
        <>
          {row.card ? (
            <Link
              to={`${listPath}/${row.card.id}`}
              state={{ listSearch: searchParams.toString() }}
              className="fw-semibold"
            >
              {row.name}
            </Link>
          ) : (
            <div className="fw-semibold">{row.name}</div>
          )}
          <div className="small text-muted">
            {[row.card?.brand, row.card?.mount].filter(Boolean).join(" · ") ||
              t("knowledge.historyRow")}
          </div>
          {row.card?.rating && (
            <div className="small text-warning">
              {"★".repeat(row.card.rating)}
              {"☆".repeat(5 - row.card.rating)}
            </div>
          )}
          {(row.card?.tags ?? []).length > 0 && (
            <div className="d-flex flex-wrap gap-1 mt-1">
              {row.card.tags.map((tag) => (
                <span key={tag} className="badge badge-soft">
                  {tag}
                </span>
              ))}
            </div>
          )}
          {row.suggested && (
            <button
              type="button"
              className="btn btn-sm btn-link p-0 mt-1 w-auto"
              onClick={() => handleMerge(row)}
            >
              {t("knowledge.mergeOffer", { name: row.suggested.name })}
            </button>
          )}
        </>
      ),
    },
    {
      key: "details",
      header: detailsLabel,
      style: { minWidth: "110px" },
      cellClassName: "small text-nowrap",
      render: (row) => detailsFor(row.card),
    },
    {
      key: "years",
      header: t("knowledge.table.years"),
      cellClassName: "small text-nowrap",
      render: (row) => row.card?.years || "—",
    },
    {
      key: "count",
      header: t("knowledge.table.count"),
      headerClassName: "text-center",
      cellClassName: "text-center",
      render: (row) =>
        row.count > 0 ? (
          <Link to={catalogLink(row.name)} title={t("knowledge.openInCatalog")}>
            {row.count}
          </Link>
        ) : (
          0
        ),
    },
    {
      key: "used",
      header: t("knowledge.table.used"),
      cellClassName: "small text-muted text-nowrap",
      render: (row) =>
        row.count === 0 ? (
          t("knowledge.noScans")
        ) : (
          <>
            {formatDate(row.first_use, locale)} /{" "}
            {formatDate(row.last_use, locale)}
          </>
        ),
    },
    {
      key: "status",
      header: t("knowledge.table.status"),
      render: (row) =>
        row.card ? (
          <span
            className={`badge ${STATUS_CLASS[row.card.status] || "badge-soft"}`}
          >
            {t(`knowledge.status.${row.card.status}`)}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "condition",
      header: t("knowledge.table.condition"),
      cellClassName: "small text-nowrap",
      render: (row) =>
        row.card?.condition ? t(`knowledge.condition.${row.card.condition}`) : "—",
    },
    {
      key: "price",
      header: t("knowledge.table.price"),
      headerClassName: "text-end",
      cellClassName: "text-end text-nowrap",
      render: (row) =>
        row.card?.purchase_price
          ? formatCurrency(row.card.purchase_price, currency, locale)
          : "—",
    },
    {
      key: "notes",
      header: t("knowledge.table.notes"),
      style: { minWidth: "150px" },
      cellClassName: "small",
      // text-truncate не даёт ячейке сжиматься: без ограничения длинная заметка
      // растягивает таблицу шире окна.
      cellStyle: { maxWidth: "200px" },
      render: (row) =>
        row.card?.notes ? (
          <MarkdownNote
            source={row.card.notes}
            className="markdown-note-compact"
          />
        ) : (
          "—"
        ),
    },
    actionsColumn({
      header: t("knowledge.table.actions"),
      render: (row) =>
        row.card ? (
          <TableActions>
            <EditAction
              to={`${listPath}/edit/${row.card.id}`}
              state={returnTo}
              title={t("actions.edit")}
            />
            <CopyAction
              to={`${listPath}/new`}
              state={{ ...returnTo, copyFrom: row.card }}
              title={t("actions.copy")}
            />
            {rows.length > 1 && (
              <MergeAction
                onClick={() => setMergeSource(row)}
                title={t("knowledge.merge.action")}
              />
            )}
            <DeleteAction
              onClick={() => setConfirmDelete(row)}
              title={t("actions.delete")}
            />
          </TableActions>
        ) : (
          <TableActions>
            <button
              type="button"
              className="btn btn-sm btn-outline-primary w-auto"
              onClick={() =>
                navigate(
                  `${listPath}/new?name=${encodeURIComponent(row.name)}`,
                  { state: returnTo }
                )
              }
            >
              {t("knowledge.fillCard")}
            </button>
            {rows.length > 1 && (
              <MergeAction
                onClick={() => setMergeSource(row)}
                title={t("knowledge.merge.action")}
              />
            )}
          </TableActions>
        ),
    }),
  ];

  return (
    <div className="container-fluid mt-4">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
        <h2 className="mb-0">
          <BiCamera className="me-2" />
          {t(`knowledge.tabs.${kind}`)}
          <HelpLink article="knowledge" />
        </h2>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={handleExportXlsx}
            disabled={rows.length === 0 || isExporting}
            title={t("knowledge.exportTitle")}
          >
            {isExporting ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" />
                {exportProgress}%
              </>
            ) : (
              <>
                <BiDownload className="me-1" />
                {t("actions.export")}
              </>
            )}
          </button>
          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={() => setShowImportModal(true)}
            title={t("knowledge.importTitle")}
          >
            <BiUpload className="me-1" />
            {t("actions.import")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate(`${listPath}/new`, { state: returnTo })}
          >
            <BiPlus className="me-1" />
            {t("actions.add")}
          </button>
        </div>
      </div>

      <div className="d-lg-none mobile-filter-toolbar mb-3">
        <button
          className="btn btn-outline-primary d-flex align-items-center"
          onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
          type="button"
          aria-expanded={isFiltersExpanded}
          aria-controls="knowledge-filters-panel"
        >
          <BiFilter className="me-2" />
          {t("knowledge.filters.title")}
          {isFiltersExpanded ? (
            <BiChevronUp className="ms-2" />
          ) : (
            <BiChevronDown className="ms-2" />
          )}
        </button>
      </div>

      <div
        id="knowledge-filters-panel"
        className={`card mb-4 ${isFiltersExpanded ? "" : "d-none d-lg-flex"}`}
      >
        <div className="card-body">
          <div className="row g-3">
            <div className="col-12 col-md-6 col-lg-4">
              <label className="form-label" htmlFor="knowledge-search">
                {t("knowledge.filters.search")}
              </label>
              <div className="input-group">
                <span className="input-group-text">
                  <BiSearch />
                </span>
                <input
                  id="knowledge-search"
                  type="search"
                  className="form-control"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={t("knowledge.searchPlaceholder")}
                />
              </div>
            </div>

            {brandOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-4 filter-section-start">
                <MultiSelectDropdown
                  id="knowledge-brand-filter"
                  label={t("knowledge.filters.brand")}
                  options={brandOptions}
                  selected={draftFilters.brand}
                  onChange={(values) => setDraftFilterValues("brand", values)}
                  allLabel={t("knowledge.filters.allBrands", {
                    count: brandOptions.length,
                  })}
                  searchPlaceholder={t("knowledge.filters.searchOptions")}
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {mountOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-4 filter-section-start">
                <MultiSelectDropdown
                  id="knowledge-mount-filter"
                  label={t("knowledge.filters.mount")}
                  options={mountOptions}
                  selected={draftFilters.mount}
                  onChange={(values) => setDraftFilterValues("mount", values)}
                  allLabel={t("knowledge.filters.allMounts", {
                    count: mountOptions.length,
                  })}
                  searchPlaceholder={t("knowledge.filters.searchOptions")}
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {detailOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-4">
                <MultiSelectPills
                  id="knowledge-detail-filter"
                  label={detailFilterLabel}
                  options={detailOptions}
                  selected={draftDetailValues}
                  onChange={(values) =>
                    setDraftFilterValues(detailFilterKey, values)
                  }
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {statusOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-4 filter-section-start">
                <MultiSelectPills
                  id="knowledge-status-filter"
                  label={t("knowledge.table.status")}
                  options={statusOptions}
                  selected={draftFilters.status}
                  onChange={(values) => setDraftFilterValues("status", values)}
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {conditionOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-4 filter-section-start">
                <MultiSelectPills
                  id="knowledge-condition-filter"
                  label={t("knowledge.table.condition")}
                  options={conditionOptions}
                  selected={draftFilters.condition}
                  onChange={(values) =>
                    setDraftFilterValues("condition", values)
                  }
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}
          </div>

          <div className="d-flex justify-content-end gap-2 mt-3">
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={resetFilters}
              title={t("knowledge.filters.resetTitle")}
            >
              <BiReset className="me-2" />
              {t("knowledge.filters.reset")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={applyFilters}
              title={t("knowledge.filters.applyTitle")}
            >
              <BiSearch className="me-2" />
              {t("knowledge.filters.apply")}
            </button>
          </div>
        </div>
      </div>

      {appliedChips.length > 0 && (
        <div className="mb-3">
          <AppliedFilterChips
            chips={appliedChips}
            onRemove={removeGearFilter}
            removeLabel={t("knowledge.filters.removeFilter")}
          />
        </div>
      )}

      {displaySummary && (
        <div className="row g-2 mb-3">
          <div className="col-6 col-lg">
            <div className="card h-100">
              <div className="card-body py-2">
                <div className="text-muted small">
                  {hasAppliedFilters
                    ? t("knowledge.summary.totalFiltered")
                    : t("knowledge.summary.total")}
                </div>
                <div className="fs-5">
                  {displaySummary.total}
                  {hasAppliedFilters && summary && (
                    <span className="text-muted fs-6 ms-1">
                      {t("knowledge.summary.ofTotal", { count: summary.total })}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="col-6 col-lg">
            <div className="card h-100">
              <div className="card-body py-2">
                <div className="text-muted small">{t("knowledge.summary.inUse")}</div>
                <div className="fs-5">{displaySummary.in_use}</div>
              </div>
            </div>
          </div>
          {/* Взятое у знакомых на тест: не покупка и не хотелка, но техника
              реально снимает — считаем отдельной плиткой. */}
          <div className="col-6 col-lg">
            <div className="card h-100">
              <div className="card-body py-2">
                <div className="text-muted small">
                  {t("knowledge.summary.borrowed")}
                </div>
                <div className="fs-5">{displaySummary.borrowed ?? 0}</div>
              </div>
            </div>
          </div>
          <div className="col-6 col-lg">
            <div className="card h-100">
              <div className="card-body py-2">
                <div className="text-muted small">
                  {t("knowledge.summary.wishlist")}
                </div>
                <div className="fs-5">{displaySummary.wishlist}</div>
              </div>
            </div>
          </div>
          <div className="col-6 col-lg">
            <div className="card h-100" title={t("knowledge.summary.spentHint")}>
              <div className="card-body py-2">
                <div className="text-muted small">{t("knowledge.summary.spent")}</div>
                <div className="fs-5">
                  {formatCurrency(displaySummary.spent, currency, locale)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Список техники */}
      {rows.length === 0 ? (
        <div className="alert alert-info">
          <h5 className="alert-heading">{t("knowledge.empty.title")}</h5>
          <p className="mb-0">{t("knowledge.empty.message")}</p>
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="alert alert-secondary">{t("knowledge.empty.noMatches")}</div>
      ) : (
        <DataTable
          id="knowledge-table"
          className="table table-hover align-middle"
          columns={columns}
          rows={visibleRows}
          rowKey={(row) => row.name_key}
        />
      )}

      {/* Мобильные: карточки */}
      {visibleRows.length > 0 && (
        <div className="d-lg-none">
          {visibleRows.map((row) => {
            const card = row.card;
            return (
              <div key={row.name_key} className="card mb-3">
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                    <div>
                      {card ? (
                        <Link
                          to={`${listPath}/${card.id}`}
                          state={{ listSearch: searchParams.toString() }}
                          className="fw-semibold"
                        >
                          {row.name}
                        </Link>
                      ) : (
                        <div className="fw-semibold">{row.name}</div>
                      )}
                      <div className="small text-muted">
                        {[card?.brand, card?.mount]
                          .filter(Boolean)
                          .join(" · ") || t("knowledge.historyRow")}
                      </div>
                    </div>
                    {card && (
                      <span
                        className={`badge ${
                          STATUS_CLASS[card.status] || "badge-soft"
                        }`}
                      >
                        {t(`knowledge.status.${card.status}`)}
                      </span>
                    )}
                  </div>

                  {card && (
                    <>
                      <div className="small text-muted mb-1">
                        <strong>{detailsLabel}:</strong> {detailsFor(card)}
                      </div>
                      <div className="small text-muted mb-1">
                        <strong>{t("knowledge.table.years")}:</strong>{" "}
                        {card.years || "—"}
                      </div>
                      {card.condition && (
                        <div className="small text-muted mb-1">
                          <strong>{t("knowledge.table.condition")}:</strong>{" "}
                          {t(`knowledge.condition.${card.condition}`)}
                        </div>
                      )}
                      <div className="small text-muted mb-1">
                        <strong>{t("knowledge.table.price")}:</strong>{" "}
                        {card.purchase_price
                          ? formatCurrency(card.purchase_price, currency, locale)
                          : "—"}
                      </div>
                    </>
                  )}

                  <div className="small text-muted mb-1">
                    <strong>{t("knowledge.table.count")}:</strong>{" "}
                    {row.count > 0 ? (
                      <Link to={catalogLink(row.name)}>{row.count}</Link>
                    ) : (
                      row.count
                    )}
                  </div>
                  <div className="small text-muted mb-2">
                    <strong>{t("knowledge.table.used")}:</strong>{" "}
                    {row.count === 0
                      ? t("knowledge.noScans")
                      : `${formatDate(row.first_use, locale)} / ${formatDate(
                          row.last_use,
                          locale
                        )}`}
                  </div>
                  {card?.notes && (
                    <MarkdownNote
                      source={card.notes}
                      className="small text-muted mb-2"
                    />
                  )}
                  {row.suggested && (
                    <button
                      type="button"
                      className="btn btn-sm btn-link p-0 mb-2"
                      onClick={() => handleMerge(row)}
                    >
                      {t("knowledge.mergeOffer", { name: row.suggested.name })}
                    </button>
                  )}

                  <div className="mobile-card-actions d-flex gap-2">
                    {card ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          title={t("actions.edit")}
                          onClick={() => navigate(`${listPath}/edit/${card.id}`)}
                        >
                          <BiEdit />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          title={t("actions.copy")}
                          onClick={() =>
                            navigate(`${listPath}/new`, {
                              state: { ...returnTo, copyFrom: card },
                            })
                          }
                        >
                          <BiDuplicate />
                        </button>
                        {rows.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            title={t("knowledge.merge.action")}
                            onClick={() => setMergeSource(row)}
                          >
                            <BiGitMerge />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          title={t("actions.delete")}
                          onClick={() => setConfirmDelete(row)}
                        >
                          <BiTrash />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          onClick={() =>
                            navigate(
                              `${listPath}/new?name=${encodeURIComponent(
                                row.name
                              )}`,
                              { state: returnTo }
                            )
                          }
                        >
                          {t("knowledge.fillCard")}
                        </button>
                        {rows.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            title={t("knowledge.merge.action")}
                            onClick={() => setMergeSource(row)}
                          >
                            <BiGitMerge />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ImportKnowledgeModal
        isOpen={showImportModal}
        kind={kind}
        onClose={() => setShowImportModal(false)}
        onSuccess={loadData}
      />

      <ConfirmModal
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title={t("knowledge.confirmDelete.title")}
        message={t("knowledge.confirmDelete.message", {
          name: confirmDelete?.name || "",
        })}
        confirmText={t("knowledge.confirmDelete.confirm")}
        cancelText={t("actions.cancel")}
      />

      <KnowledgeMergeModal
        isOpen={Boolean(mergeSource)}
        source={mergeSource}
        rows={rows}
        isSaving={isMerging}
        onClose={() => setMergeSource(null)}
        onConfirm={handleRowMerge}
      />
    </div>
  );
};

export default KnowledgeList;


