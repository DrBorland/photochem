// frontend/src/pages/Knowledge/ReferenceList.js
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
  BiAdjust,
  BiBuilding,
  BiChevronDown,
  BiChevronUp,
  BiDownload,
  BiEdit,
  BiFilm,
  BiFilter,
  BiGitMerge,
  BiLinkExternal,
  BiPalette,
  BiPlusCircle,
  BiRepeat,
  BiReset,
  BiSearch,
  BiSlideshow,
  BiSolidFlask,
  BiTrash,
  BiUpload,
} from "react-icons/bi";

import api from "../../api/api";
import { KNOWLEDGE_API } from "../../constants";
import { queryKeys } from "../../queryClient";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useFileExport } from "../../hooks/useFileExport";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ConfirmModal from "../../components/ConfirmModal";
import KnowledgeMergeModal from "../../components/KnowledgeMergeModal";
import ImportKnowledgeModal from "../../components/ImportKnowledgeModal";
import HelpLink from "../../components/HelpLink";
import MarkdownNote from "../../components/MarkdownNote";
import DataTable, {
  actionsColumn,
  DeleteAction,
  EditAction,
  MergeAction,
  TableActions,
} from "../../components/DataTable";
import MultiSelectDropdown from "../../components/MultiSelectDropdown";
import MultiSelectPills from "../../components/MultiSelectPills";
import AppliedFilterChips from "../../components/AppliedFilterChips";
import {
  filtersFromSearchParams,
  searchParamsFromFilters,
} from "../../utils/filterUrl";
import { formatFilmFormat } from "../../utils/filmDetail";

const EMPTY_VALUES = [];

const FILM_COLOR_META = {
  bw: { Icon: BiAdjust, className: "badge-soft" },
  color: { Icon: BiPalette, className: "badge-soft-warning" },
};

const FILM_TYPE_META = {
  negative: { Icon: BiFilm, className: "badge-soft-info" },
  reversal: { Icon: BiRepeat, className: "badge-soft-warning" },
  slide: { Icon: BiSlideshow, className: "badge-soft-primary" },
};

const FILM_COLOR_LABEL_KEY = {
  bw: "knowledge.form.colorBw",
  color: "knowledge.form.colorColor",
};

const FILM_TYPE_LABEL_KEY = {
  negative: "knowledge.form.filmTypeNegative",
  reversal: "knowledge.form.filmTypeReversal",
  slide: "knowledge.form.filmTypeSlide",
};

const REFERENCE_MULTI_KEYS = [
  "tags",
  "rating",
  "iso",
  "color_type",
  "film_type",
  "stock",
  "has_card",
];

const emptyReferenceFilters = () => ({
  tags: [],
  rating: [],
  iso: [],
  color_type: [],
  film_type: [],
  stock: [],
  has_card: [],
});

const pickReferenceFilters = (source) => {
  const result = emptyReferenceFilters();
  REFERENCE_MULTI_KEYS.forEach((key) => {
    if (source[key]?.length) result[key] = source[key];
  });
  return result;
};

const collectTags = (rows) => {
  const values = new Set();
  rows.forEach((row) => {
    (row.card?.tags ?? []).forEach((tag) => {
      if (tag) values.add(String(tag));
    });
  });
  return [...values].sort((a, b) => a.localeCompare(b));
};

const stockState = (stock) => {
  if (!stock || !stock.rolls) return "out";
  if (stock.expired) return "expired";
  if (stock.low) return "low";
  return "in";
};

const summarizeReferenceRows = (rows) => {
  const cards = rows.map((row) => row.card).filter(Boolean);
  return {
    total: cards.length,
    rated: cards.filter((card) => card.rating).length,
    withNotes: cards.filter((card) => (card.notes || "").trim()).length,
    historyOnly: rows.filter((row) => !row.card).length,
  };
};

const ReferenceList = ({ kind = "developer" }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const plural =
    kind === "film" ? "films" : kind === "lab" ? "labs" : "developers";
  const listPath = `/knowledge/${plural}`;
  const [searchParams, setSearchParams] = useSearchParams();
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [showImportModal, setShowImportModal] = useState(false);
  // Ручное слияние дублей: исходная строка и признак отправки запроса.
  const [mergeSource, setMergeSource] = useState(null);
  const [isMerging, setIsMerging] = useState(false);
  const { isExporting, exportProgress, exportFile } = useFileExport();

  usePageTitle(`knowledge.tabs.${kind}`);

  const urlQuery = searchParams.toString();
  const appliedFilters = filtersFromSearchParams(
    searchParams,
    REFERENCE_MULTI_KEYS,
    REFERENCE_MULTI_KEYS
  );
  const search = appliedFilters.searchTerm || searchParams.get("q") || "";
  const tagFilters = appliedFilters.tags || EMPTY_VALUES;
  const ratingFilters = appliedFilters.rating || EMPTY_VALUES;
  const isoFilters = appliedFilters.iso || EMPTY_VALUES;
  const colorTypeFilters = appliedFilters.color_type || EMPTY_VALUES;
  const filmTypeFilters = appliedFilters.film_type || EMPTY_VALUES;
  const stockFilters = appliedFilters.stock || EMPTY_VALUES;
  const hasCardFilters = appliedFilters.has_card || EMPTY_VALUES;

  const [searchInput, setSearchInput] = useState(search);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(
    () => Boolean(search) || Object.keys(appliedFilters).length > 0
  );
  const [draftFilters, setDraftFilters] = useState(() => ({
    ...emptyReferenceFilters(),
    ...pickReferenceFilters(appliedFilters),
  }));

  useEffect(() => {
    const params = new URLSearchParams(urlQuery);
    const applied = filtersFromSearchParams(
      params,
      REFERENCE_MULTI_KEYS,
      REFERENCE_MULTI_KEYS
    );
    setSearchInput(applied.searchTerm || params.get("q") || "");
    setDraftFilters({
      ...emptyReferenceFilters(),
      ...pickReferenceFilters(applied),
    });
    setIsFiltersExpanded(
      Object.keys(applied).length > 0 || Boolean(params.get("q"))
    );
  }, [urlQuery]);

  const applyUrlFilters = useCallback(
    (nextFilters) => {
      setSearchParams(
        searchParamsFromFilters(
          nextFilters,
          REFERENCE_MULTI_KEYS,
          REFERENCE_MULTI_KEYS
        ),
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const applyFilters = () => {
    const trimmedSearch = searchInput.trim();
    setSearchInput(trimmedSearch);
    applyUrlFilters({ ...draftFilters, searchTerm: trimmedSearch });
  };

  const resetFilters = () => {
    setSearchInput("");
    setDraftFilters(emptyReferenceFilters());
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

  const overviewQuery = useQuery({
    queryKey: [...queryKeys.knowledge, "overview", kind],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(
        `${KNOWLEDGE_API}overview/?kind=${kind}`,
        { signal }
      );
      return { rows: data?.rows ?? [], summary: data?.summary ?? {} };
    },
  });

  const rows = useMemo(
    () => overviewQuery.data?.rows ?? [],
    [overviewQuery.data]
  );
  const isFetching = overviewQuery.isFetching;

  const tagOptions = useMemo(() => collectTags(rows), [rows]);

  const ratingOptions = useMemo(() => {
    const present = new Set(
      rows.map((row) => row.card?.rating).filter(Boolean).map(String)
    );
    return ["1", "2", "3", "4", "5"]
      .filter((value) => present.has(value))
      .map((value) => ({ value, label: "★".repeat(Number(value)) }));
  }, [rows]);

  const isoOptions = useMemo(() => {
    if (kind !== "film") return [];
    const present = new Set(
      rows.map((row) => row.card?.iso).filter(Boolean).map(String)
    );
    return [...present]
      .sort((a, b) => Number(a) - Number(b))
      .map((value) => ({ value, label: `ISO ${value}` }));
  }, [rows, kind]);

  const colorOptions = useMemo(() => {
    if (kind !== "film") return [];
    const present = new Set(
      rows.map((row) => row.card?.color_type).filter(Boolean)
    );
    return ["bw", "color"]
      .filter((value) => present.has(value))
      .map((value) => ({
        value,
        label:
          value === "bw"
            ? t("knowledge.form.colorBw")
            : t("knowledge.form.colorColor"),
      }));
  }, [rows, kind, t]);

  const filmTypeOptions = useMemo(() => {
    if (kind !== "film") return [];
    const present = new Set(
      rows.map((row) => row.card?.film_type).filter(Boolean)
    );
    return ["negative", "reversal", "slide"]
      .filter((value) => present.has(value))
      .map((value) => ({
        value,
        label: t(
          `knowledge.form.filmType${
            value === "negative"
              ? "Negative"
              : value === "reversal"
                ? "Reversal"
                : "Slide"
          }`
        ),
      }));
  }, [rows, kind, t]);

  const stockOptions = useMemo(() => {
    if (kind !== "film") return [];
    const present = new Set(rows.map((row) => stockState(row.stock)));
    return ["in", "low", "expired", "out"]
      .filter((value) => present.has(value))
      .map((value) => ({
        value,
        label: t(
          `knowledge.reference.filters.stock${value
            .charAt(0)
            .toUpperCase()}${value.slice(1)}`
        ),
      }));
  }, [rows, kind, t]);

  const hasCardOptions = useMemo(() => {
    const present = new Set(rows.map((row) => (row.card ? "with" : "history")));
    return ["with", "history"]
      .filter((value) => present.has(value))
      .map((value) => ({
        value,
        label: t(`knowledge.reference.filters.card_${value}`),
      }));
  }, [rows, t]);

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const card = row.card || {};
      if (query) {
        const haystack = [
          row.name,
          card.address,
          card.url,
          card.notes,
          ...(card.tags ?? []),
        ]
          .filter(Boolean)
          .map((value) => String(value).toLowerCase());
        if (!haystack.some((value) => value.includes(query))) return false;
      }
      if (
        tagFilters.length &&
        !(card.tags ?? []).some((tag) => tagFilters.includes(tag))
      ) {
        return false;
      }
      if (
        ratingFilters.length &&
        (!card.rating || !ratingFilters.includes(String(card.rating)))
      ) {
        return false;
      }
      if (
        isoFilters.length &&
        (!card.iso || !isoFilters.includes(String(card.iso)))
      ) {
        return false;
      }
      if (
        colorTypeFilters.length &&
        !colorTypeFilters.includes(card.color_type)
      ) {
        return false;
      }
      if (
        filmTypeFilters.length &&
        !filmTypeFilters.includes(card.film_type)
      ) {
        return false;
      }
      if (
        stockFilters.length &&
        !stockFilters.includes(stockState(row.stock))
      ) {
        return false;
      }
      if (
        hasCardFilters.length &&
        !hasCardFilters.includes(row.card ? "with" : "history")
      ) {
        return false;
      }
      return true;
    });
  }, [
    rows,
    search,
    tagFilters,
    ratingFilters,
    isoFilters,
    colorTypeFilters,
    filmTypeFilters,
    stockFilters,
    hasCardFilters,
  ]);

  const hasAppliedFilters = Boolean(
    search ||
      tagFilters.length ||
      ratingFilters.length ||
      isoFilters.length ||
      colorTypeFilters.length ||
      filmTypeFilters.length ||
      stockFilters.length ||
      hasCardFilters.length
  );

  const filteredSummary = useMemo(
    () => summarizeReferenceRows(visibleRows),
    [visibleRows]
  );

  const loadData = () => {
    queryClient.invalidateQueries({
      queryKey: [...queryKeys.knowledge, "overview", kind],
    });
  };

  const handleExportXlsx = () => {
    if (rows.length === 0) {
      toast.info(t("knowledge.messages.noDataToExport"));
      return;
    }
    exportFile(
      (options) => api.get(`${KNOWLEDGE_API}${plural}/export_xlsx/`, options),
      `photochem_knowledge_${plural}.xlsx`,
      t("knowledge.messages.exported")
    );
  };

  const handleDelete = async () => {
    if (!confirmDelete?.card) return;
    try {
      await api.delete(`${KNOWLEDGE_API}${plural}/${confirmDelete.card.id}/`);
      toast.success(t("knowledge.reference.messages.deleted"));
      setConfirmDelete(null);
      loadData();
    } catch (error) {
      console.error("Ошибка удаления карточки:", error);
      toast.error(t("knowledge.reference.messages.deleteError"));
    }
  };

  const handleMerge = async (row) => {
    if (!row?.card || !row?.suggested) return;
    try {
      // Один атомарный запрос: бэкенд переименовывает и связанные записи,
      // и саму карточку, чтобы не осталось двух строк с разными названиями.
      await api.post(`${KNOWLEDGE_API}merge/`, {
        kind,
        card_id: row.card.id,
        target_name: row.suggested.name,
      });
      toast.success(
        t("knowledge.reference.messages.merged", { name: row.suggested.name })
      );
      loadData();
    } catch (error) {
      console.error("Ошибка объединения:", error);
      toast.error(t("knowledge.reference.messages.mergeError"));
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
      console.error("Ошибка объединения:", error);
      toast.error(t("knowledge.reference.messages.mergeError"));
    } finally {
      setIsMerging(false);
    }
  };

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
  tagFilters.forEach((value) => {
    appliedChips.push({
      key: "tags",
      value,
      label: t("knowledge.filters.chip", {
        label: t("knowledge.form.tags"),
        value,
      }),
      className: "badge-soft",
    });
  });
  ratingFilters.forEach((value) => {
    appliedChips.push({
      key: "rating",
      value,
      label: t("knowledge.filters.chip", {
        label: t("knowledge.form.rating"),
        value: "★".repeat(Number(value)),
      }),
      className: "badge-soft-warning",
    });
  });
  isoFilters.forEach((value) => {
    appliedChips.push({
      key: "iso",
      value,
      label: t("knowledge.filters.chip", {
        label: t("knowledge.form.iso"),
        value: `ISO ${value}`,
      }),
      className: "badge-soft-info",
    });
  });
  const addOptionChips = (filters, key, labelKey, options, className) => {
    filters.forEach((value) => {
      const option = options.find((item) => item.value === value);
      appliedChips.push({
        key,
        value,
        label: t("knowledge.filters.chip", {
          label: t(labelKey),
          value: option?.label || value,
        }),
        className,
      });
    });
  };
  addOptionChips(
    colorTypeFilters,
    "color_type",
    "knowledge.form.colorType",
    colorOptions,
    "badge-soft-info"
  );
  addOptionChips(
    filmTypeFilters,
    "film_type",
    "knowledge.form.filmType",
    filmTypeOptions,
    "badge-soft"
  );
  addOptionChips(
    stockFilters,
    "stock",
    "knowledge.reference.filters.stock",
    stockOptions,
    "badge-soft-success"
  );
  addOptionChips(
    hasCardFilters,
    "has_card",
    "knowledge.reference.filters.card",
    hasCardOptions,
    "badge-soft"
  );

  const removeReferenceFilter = (key, value) => {
    const next = {
      ...appliedFilters,
      searchTerm: appliedFilters.searchTerm || search || undefined,
    };
    if (key === "search") {
      delete next.searchTerm;
    } else if (REFERENCE_MULTI_KEYS.includes(key)) {
      const remaining = (next[key] || []).filter((item) => item !== value);
      if (remaining.length) next[key] = remaining;
      else delete next[key];
    }
    applyUrlFilters(next);
  };

  if (overviewQuery.isLoading) return <Loader />;
  if (overviewQuery.isError && !overviewQuery.data) {
    return (
      <div className="container-fluid mt-4 pb-4">
        <DataUnavailable
          title={t("knowledge.reference.unavailableTitle")}
          message={t("knowledge.reference.unavailableMessage")}
          onRetry={loadData}
        />
      </div>
    );
  }

  const catalogLink = (row) =>
    kind === "film"
      ? `/catalog?film=${encodeURIComponent(row.name)}`
      : `/catalog?search=${encodeURIComponent(row.name)}`;

  const recipesLink = (row) =>
    `/devchart?${kind === "film" ? "film" : "dev"}=${encodeURIComponent(
      row.name
    )}`;

  const stockLink = (name, format) => {
    const params = new URLSearchParams({ search: name });
    if (format) params.append("format", format);
    return `/films?${params.toString()}`;
  };

  const usageText = (row) => {
    const counts = row.counts || {};
    const items = [];
    if (counts.scans) {
      items.push({
        key: "scans",
        to: catalogLink(row),
        label: `${t("knowledge.reference.usage.scans")}: ${counts.scans}`,
      });
    }
    if (counts.drafts) {
      items.push({
        key: "drafts",
        to: catalogLink(row),
        label: `${t("knowledge.reference.usage.drafts")}: ${counts.drafts}`,
      });
    }
    if (counts.recipes) {
      items.push({
        key: "recipes",
        to: recipesLink(row),
        label: `${t("knowledge.reference.usage.recipes")}: ${counts.recipes}`,
      });
    }
    if (!items.length) return null;
    return items.map((item, index) => (
      <span key={item.key}>
        {index > 0 && " · "}
        <Link to={item.to}>{item.label}</Link>
      </span>
    ));
  };

  const detailPath = (row) =>
    row.card
      ? `${listPath}/${row.card.id}`
      : `${listPath}/new?name=${encodeURIComponent(row.name)}`;

  const editPath = (row) =>
    row.card
      ? `${listPath}/edit/${row.card.id}`
      : `${listPath}/new?name=${encodeURIComponent(row.name)}`;

  const returnTo = { listPath, listSearch: searchParams.toString() };

  const stockBadges = (row) => {
    const stock = row.stock;
    if (kind !== "film" || !stock?.rolls) return null;
    return (
      <div className="d-flex flex-wrap align-items-center gap-1 film-stock-badges">
        {(stock.by_format?.length
          ? stock.by_format
          : (stock.formats ?? []).map((format) => ({
              format,
              rolls: null,
              low: false,
              expired: false,
            }))
        )
          .filter((item) => item.format)
          .map((item) => {
            const filmFormatLabel =
              formatFilmFormat(item.format, t) || item.format;
            const formatPrefix = t("knowledge.reference.formatLabel", {
              format: filmFormatLabel,
            });
            const label =
              item.rolls != null
                ? t("knowledge.reference.formatStock", {
                    format: formatPrefix,
                    count: item.rolls,
                  })
                : formatPrefix;
            return (
              <Link
                key={item.format}
                to={stockLink(row.name, item.format)}
                className={`badge text-decoration-none ${
                  item.expired
                    ? "bg-danger"
                    : item.low
                      ? "bg-warning text-dark"
                      : "badge-soft"
                }`}
                title={
                  item.expired
                    ? t("knowledge.reference.expiredStock")
                    : item.low
                      ? t("knowledge.reference.lowStock")
                      : undefined
                }
              >
                {label}
              </Link>
            );
          })}
      </div>
    );
  };

  const columns = [
    {
      key: "name",
      header: t("knowledge.table.name"),
      style: { minWidth: "190px" },
      render: (row) => {
        const card = row.card;
        return (
          <>
            <div className="d-flex flex-wrap align-items-center gap-1">
              {card ? (
                <Link
                  to={detailPath(row)}
                  state={{ listSearch: searchParams.toString() }}
                  className="fw-semibold"
                >
                  {row.name}
                </Link>
              ) : (
                <span className="fw-semibold">{row.name}</span>
              )}
              {!card && (
                <span className="badge badge-soft">
                  {t("knowledge.reference.fromHistory")}
                </span>
              )}
              {card?.rating && (
                <span
                  className="small text-warning"
                  title={t("knowledge.form.rating")}
                >
                  {"★".repeat(card.rating)}
                  {"☆".repeat(5 - card.rating)}
                </span>
              )}
            </div>
            {(card?.tags ?? []).length > 0 && (
              <div className="d-flex flex-wrap gap-1 mt-1">
                {card.tags.map((tag) => (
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
        );
      },
    },
    ...(kind === "lab"
      ? [
          {
            key: "address",
            header: t("knowledge.table.address"),
            style: { minWidth: "180px" },
            cellClassName: "small",
            render: (row) => row.card?.address || "—",
          },
          {
            key: "url",
            header: t("knowledge.table.url"),
            style: { minWidth: "160px" },
            cellClassName: "small",
            render: (row) =>
              row.card?.url ? (
                <a
                  href={row.card.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-break"
                >
                  {row.card.url}
                  <BiLinkExternal className="ms-1" aria-hidden="true" />
                </a>
              ) : (
                "—"
              ),
          },
        ]
      : []),
    ...(kind === "film"
      ? [
          {
            key: "iso",
            header: t("knowledge.form.iso"),
            cellClassName: "small text-nowrap",
            render: (row) =>
              row.card?.iso ? (
                <span className="badge badge-soft">ISO {row.card.iso}</span>
              ) : (
                "—"
              ),
          },
          {
            key: "color",
            header: t("knowledge.form.colorType"),
            cellClassName: "small text-nowrap",
            render: (row) =>
              row.card?.color_type ? (
                <span
                  className={`badge ${
                    FILM_COLOR_META[row.card.color_type]?.className ||
                    "badge-soft"
                  }`}
                >
                  {t(FILM_COLOR_LABEL_KEY[row.card.color_type])}
                </span>
              ) : (
                "—"
              ),
          },
          {
            key: "filmType",
            header: t("knowledge.form.filmType"),
            cellClassName: "small text-nowrap",
            render: (row) =>
              row.card?.film_type ? (
                <span
                  className={`badge ${
                    FILM_TYPE_META[row.card.film_type]?.className ||
                    "badge-soft"
                  }`}
                >
                  {t(FILM_TYPE_LABEL_KEY[row.card.film_type])}
                </span>
              ) : (
                "—"
              ),
          },
          {
            key: "stock",
            header: t("knowledge.reference.filters.stock"),
            cellStyle: { minWidth: "170px" },
            render: (row) => stockBadges(row) || "—",
          },
        ]
      : []),
    {
      key: "usage",
      header: t("knowledge.table.usage"),
      style: { minWidth: "150px" },
      cellClassName: "small",
      render: (row) => usageText(row) || t("knowledge.reference.noUsage"),
    },
    {
      key: "notes",
      header: t("knowledge.table.notes"),
      style: { minWidth: "160px" },
      cellClassName: "small",
      cellStyle: { maxWidth: "240px" },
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
              to={editPath(row)}
              state={returnTo}
              title={t("actions.edit")}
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
            <Link
              to={detailPath(row)}
              state={returnTo}
              className="btn btn-sm btn-outline-primary w-auto"
            >
              {t("knowledge.fillCard")}
            </Link>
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
    <div className="container-fluid mt-4 pb-4">
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <h2 className="mb-0">
          {kind === "film" ? (
            <BiFilm className="me-2" />
          ) : kind === "lab" ? (
            <BiBuilding className="me-2" />
          ) : (
            <BiSolidFlask className="me-2" />
          )}
          {t(`knowledge.tabs.${kind}`)}
          <HelpLink article="knowledge" />
        </h2>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline-primary text-nowrap"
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
            className="btn btn-outline-primary text-nowrap"
            onClick={() => setShowImportModal(true)}
            title={t("knowledge.importTitle")}
          >
            <BiUpload className="me-1" />
            {t("actions.import")}
          </button>
          <Link
            to={`${listPath}/new`}
            state={returnTo}
            className="btn btn-primary text-nowrap flex-shrink-0"
          >
            <BiPlusCircle className="me-2" />
            {t("actions.add")}
          </Link>
        </div>
      </div>

      <div className="d-lg-none mobile-filter-toolbar mb-3">
        <button
          className="btn btn-outline-primary d-flex align-items-center"
          onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
          type="button"
          aria-expanded={isFiltersExpanded}
          aria-controls="knowledge-reference-filters-panel"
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
        id="knowledge-reference-filters-panel"
        className={`card mb-4 ${isFiltersExpanded ? "" : "d-none d-lg-flex"}`}
      >
        <div className="card-body">
          <div className="row g-3">
            <div className="col-12 col-md-6 col-lg-3">
              <label
                className="form-label"
                htmlFor="knowledge-reference-search"
              >
                {t("knowledge.filters.search")}
              </label>
              <div className="input-group">
                <span className="input-group-text">
                  <BiSearch />
                </span>
                <input
                  id="knowledge-reference-search"
                  type="search"
                  className="form-control"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={t(
                    kind === "lab"
                      ? "knowledge.reference.searchPlaceholderLab"
                      : "knowledge.reference.searchPlaceholder"
                  )}
                />
              </div>
            </div>

            {tagOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-3 filter-section-start">
                <MultiSelectDropdown
                  id="knowledge-reference-tags-filter"
                  label={t("knowledge.form.tags")}
                  options={tagOptions}
                  selected={draftFilters.tags}
                  onChange={(values) => setDraftFilterValues("tags", values)}
                  allLabel={t("knowledge.reference.filters.allTags", {
                    count: tagOptions.length,
                  })}
                  searchPlaceholder={t("knowledge.filters.searchOptions")}
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {ratingOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-3">
                <MultiSelectPills
                  id="knowledge-reference-rating-filter"
                  label={t("knowledge.form.rating")}
                  options={ratingOptions}
                  selected={draftFilters.rating}
                  onChange={(values) => setDraftFilterValues("rating", values)}
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {kind === "film" && isoOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-3">
                <MultiSelectPills
                  id="knowledge-reference-iso-filter"
                  label={t("knowledge.form.iso")}
                  options={isoOptions}
                  selected={draftFilters.iso}
                  onChange={(values) => setDraftFilterValues("iso", values)}
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {kind === "film" && colorOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-3 filter-section-start">
                <MultiSelectPills
                  id="knowledge-reference-color-filter"
                  label={t("knowledge.form.colorType")}
                  options={colorOptions}
                  selected={draftFilters.color_type}
                  onChange={(values) =>
                    setDraftFilterValues("color_type", values)
                  }
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {kind === "film" && filmTypeOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-3 filter-section-start">
                <MultiSelectPills
                  id="knowledge-reference-film-type-filter"
                  label={t("knowledge.form.filmType")}
                  options={filmTypeOptions}
                  selected={draftFilters.film_type}
                  onChange={(values) =>
                    setDraftFilterValues("film_type", values)
                  }
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}


            {kind === "film" && stockOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-3 filter-section-start">
                <MultiSelectPills
                  id="knowledge-reference-stock-filter"
                  label={t("knowledge.reference.filters.stock")}
                  options={stockOptions}
                  selected={draftFilters.stock}
                  onChange={(values) => setDraftFilterValues("stock", values)}
                  clearLabel={t("knowledge.filters.clear")}
                />
              </div>
            )}

            {hasCardOptions.length > 0 && (
              <div className="col-12 col-md-6 col-lg-3 filter-section-start">
                <MultiSelectPills
                  id="knowledge-reference-card-filter"
                  label={t("knowledge.reference.filters.card")}
                  options={hasCardOptions}
                  selected={draftFilters.has_card}
                  onChange={(values) =>
                    setDraftFilterValues("has_card", values)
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
            onRemove={removeReferenceFilter}
            removeLabel={t("knowledge.filters.removeFilter")}
          />
        </div>
      )}

      <div className="row g-2 mb-3">
        <div className="col-6 col-lg">
          <div className="card h-100">
            <div className="card-body py-2">
              <div className="text-muted small">
                {hasAppliedFilters
                  ? t("knowledge.summary.totalFiltered")
                  : t("knowledge.summary.total")}
              </div>
              <div className="fs-5">{filteredSummary.total}</div>
            </div>
          </div>
        </div>
        <div className="col-6 col-lg">
          <div className="card h-100">
            <div className="card-body py-2">
              <div className="text-muted small">
                {t("knowledge.reference.summary.rated")}
              </div>
              <div className="fs-5">{filteredSummary.rated}</div>
            </div>
          </div>
        </div>
        <div className="col-6 col-lg">
          <div className="card h-100">
            <div className="card-body py-2">
              <div className="text-muted small">
                {t("knowledge.reference.summary.withNotes")}
              </div>
              <div className="fs-5">{filteredSummary.withNotes}</div>
            </div>
          </div>
        </div>
        <div className="col-6 col-lg">
          <div className="card h-100">
            <div className="card-body py-2">
              <div className="text-muted small">
                {t("knowledge.reference.summary.historyOnly")}
              </div>
              <div className="fs-5">{filteredSummary.historyOnly}</div>
            </div>
          </div>
        </div>
      </div>

      {isFetching && (
        <div className="small text-muted mb-2">
          {t("knowledge.messages.refreshing")}
        </div>
      )}

      {visibleRows.length === 0 ? (
        <div className="alert alert-secondary">
          {rows.length === 0
            ? t("knowledge.reference.empty")
            : t("knowledge.empty.noMatches")}
        </div>
      ) : (
        <>
          <DataTable
            id="knowledge-reference-table"
            className="table table-hover align-middle"
            columns={columns}
            rows={visibleRows}
            rowKey={(row) => row.name_key}
          />

          <div className="d-lg-none">
            {visibleRows.map((row) => {
              const card = row.card;
              const colorMeta = card?.color_type
                ? FILM_COLOR_META[card.color_type]
                : null;
              const typeMeta = card?.film_type
                ? FILM_TYPE_META[card.film_type]
                : null;
              const ColorIcon = colorMeta?.Icon;
              const TypeIcon = typeMeta?.Icon;
              return (
                <div className="card mb-3" key={row.name_key}>
                  <div className="card-body">
                    <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                      <div>
                        <div className="fw-semibold fs-5 d-flex flex-wrap align-items-center gap-2">
                          {card ? (
                            <Link
                              to={detailPath(row)}
                              state={{ listSearch: searchParams.toString() }}
                            >
                              {row.name}
                            </Link>
                          ) : (
                            <span>{row.name}</span>
                          )}
                          {!card && (
                            <span className="badge badge-soft">
                              {t("knowledge.reference.fromHistory")}
                            </span>
                          )}
                          {card?.rating && (
                            <span
                              className="small text-warning"
                              title={t("knowledge.form.rating")}
                            >
                              {"★".repeat(card.rating)}
                              {"☆".repeat(5 - card.rating)}
                            </span>
                          )}
                        </div>
                        <div className="small text-muted">
                          {usageText(row) || t("knowledge.reference.noUsage")}
                        </div>
                      </div>
                      <div className="d-flex gap-1 flex-shrink-0">
                        <Link
                          to={editPath(row)}
                          state={returnTo}
                          className="btn btn-sm btn-outline-primary"
                          title={card ? t("actions.edit") : t("actions.add")}
                        >
                          {card ? <BiEdit /> : <BiPlusCircle />}
                        </Link>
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
                        {card && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => setConfirmDelete(row)}
                            title={t("actions.delete")}
                          >
                            <BiTrash />
                          </button>
                        )}
                      </div>
                    </div>

                    {kind === "lab" && card && (card.address || card.url) && (
                      <div className="small mb-2">
                        {card.address && (
                          <div className="text-muted">{card.address}</div>
                        )}
                        {card.url && (
                          <a
                            href={card.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-break"
                          >
                            {card.url}
                            <BiLinkExternal
                              className="ms-1"
                              aria-hidden="true"
                            />
                          </a>
                        )}
                      </div>
                    )}

                    {kind === "film" && (card?.iso || colorMeta || typeMeta) && (
                      <div className="d-flex flex-wrap align-items-center gap-1 mb-2">
                        {card?.iso && (
                          <span className="badge badge-soft">
                            ISO {card.iso}
                          </span>
                        )}
                        {colorMeta && (
                          <span
                            className={`badge ${colorMeta.className} d-inline-flex align-items-center gap-1`}
                          >
                            <ColorIcon aria-hidden="true" />
                            {t(FILM_COLOR_LABEL_KEY[card.color_type])}
                          </span>
                        )}
                        {typeMeta && (
                          <span
                            className={`badge ${typeMeta.className} d-inline-flex align-items-center gap-1`}
                          >
                            <TypeIcon aria-hidden="true" />
                            {t(FILM_TYPE_LABEL_KEY[card.film_type])}
                          </span>
                        )}
                      </div>
                    )}

                    {kind === "film" && stockBadges(row)}

                    {(row.card?.tags ?? []).length > 0 && (
                      <div className="d-flex flex-wrap gap-1 mb-2">
                        {row.card.tags.map((tag) => (
                          <span key={tag} className="badge badge-soft">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}


                    {row.card?.notes && (
                      <MarkdownNote
                        source={row.card.notes}
                        className="small text-muted mb-2"
                      />
                    )}

                    {row.suggested && (
                      <button
                        type="button"
                        className="btn btn-sm btn-link p-0 mt-2"
                        onClick={() => handleMerge(row)}
                      >
                        {t("knowledge.mergeOffer", {
                          name: row.suggested.name,
                        })}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <KnowledgeMergeModal
        isOpen={Boolean(mergeSource)}
        source={mergeSource}
        rows={rows}
        isSaving={isMerging}
        onClose={() => setMergeSource(null)}
        onConfirm={handleRowMerge}
      />

      <ConfirmModal
        isOpen={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title={t("knowledge.confirmDelete.title")}
        message={t("knowledge.confirmDelete.message", {
          name: confirmDelete?.name || "",
        })}
        confirmText={t("knowledge.confirmDelete.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      <ImportKnowledgeModal
        isOpen={showImportModal}
        kind={kind}
        onClose={() => setShowImportModal(false)}
        onSuccess={loadData}
      />
    </div>
  );
};

export default ReferenceList;

