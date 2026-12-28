// frontend\src\pages\Chemicals.js
import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BiPlusCircle,
  BiTrash,
  BiEdit,
  BiMinus,
  BiCheck,
  BiX,
  BiSearch,
  BiFilter,
  BiChevronDown,
  BiChevronUp,
  BiReset,
  BiError,
  BiSolidFlask,
  BiDownload,
  BiUpload,
} from "react-icons/bi";
import DataTable, { actionsColumn, DeleteAction, EditAction, TableActions } from "../../components/DataTable";
import api from "../../api/api";
import { CHEMICALS_API, CHEMICAL_TYPES_API } from "../../constants";
import { toast } from "react-toastify";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ConfirmModal from "../../components/ConfirmModal";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import ImportChemicalsModal from "../../components/ImportChemicalsModal";
import ListRefreshStatus from "../../components/ListRefreshStatus";
import InventoryDashboard from "../../components/InventoryDashboard";
import ListPagination from "../../components/ListPagination";
import MultiSelectDropdown from "../../components/MultiSelectDropdown";
import MultiSelectPills from "../../components/MultiSelectPills";
import AppliedFilterChips from "../../components/AppliedFilterChips";
import { useFileExport } from "../../hooks/useFileExport";
import { formatDilution } from "../../utils/dilutionUtils";
import { useTranslation } from "react-i18next";
import HelpLink from "../../components/HelpLink";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useLanguage } from "../../hooks/useLanguage";
import { useAuth } from "../../hooks/useAuth";
import { getChemicalTypeName } from "../../utils/chemicalTypeUtils";
import { currentLocale } from "../../i18n";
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
import { queryKeys } from "../../queryClient";

// Значения по умолчанию для формы фильтров и её сброса.
// Те же ключи используются в адресе: `/chemicals?chemical_type=…&state=liquid`.
const CHEMICAL_MULTI_KEYS = [
  "chemical_type",
  "state",
  "accounting_type",
  "is_working_solution",
  "expiry_status",
];
const CHEMICAL_FILTER_KEYS = CHEMICAL_MULTI_KEYS;
const emptyFilters = () => ({
  chemical_type: [],
  state: [],
  accounting_type: [],
  is_working_solution: [],
  expiry_status: [],
});

const Chemicals = () => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { currency } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  // Применённые фильтры живут в адресе — единый источник истины: ссылкой можно
  // поделиться, «назад» и возврат из формы открывают тот же список.
  const appliedFilters = filtersFromSearchParams(
    searchParams,
    CHEMICAL_FILTER_KEYS,
    CHEMICAL_MULTI_KEYS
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
  const [showImportModal, setShowImportModal] = useState(false);
  const [useAmount, setUseAmount] = useState("");
  const [useProcess, setUseProcess] = useState("");
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(hasAppliedFilters);
  const { isExporting, exportProgress, exportFile } = useFileExport();

  usePageTitle("chemicals.title");

  const buildFilterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (appliedFilters.searchTerm) params.set("search", appliedFilters.searchTerm);
    CHEMICAL_MULTI_KEYS.forEach((key) => {
      const raw = appliedFilters[key];
      const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
      values.filter(Boolean).forEach((value) => params.append(key, value));
    });
    return params;
  }, [appliedFilters]);

  const queryClient = useQueryClient();

  // Справочник типов химии меняется редко — кэшируем дольше списка.
  const typesQuery = useQuery({
    queryKey: [...queryKeys.chemicals, "types", language],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(CHEMICAL_TYPES_API, { signal });
      return Array.isArray(data) ? data : [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const listQuery = useQuery({
    queryKey: [
      ...queryKeys.chemicals,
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
      const { data } = await api.get(`${CHEMICALS_API}?${params.toString()}`, {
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
    queryKey: [...queryKeys.chemicals, "stats", appliedFilters, language],
    queryFn: async ({ signal }) => {
      const query = buildFilterParams().toString();
      const { data } = await api.get(
        `${CHEMICALS_API}dashboard_stats/${query ? `?${query}` : ""}`,
        { signal }
      );
      return data;
    },
  });

  const chemicals = listQuery.data?.items ?? [];
  const chemicalTypes = typesQuery.data ?? [];
  const totalCount = listQuery.data?.count ?? 0;
  const dashboardStats = statsQuery.data ?? null;

  const typeById = Object.fromEntries(
    chemicalTypes.map((type) => [String(type.id), type])
  );
  const chemicalTypeOptions = chemicalTypes.map((type) => ({
    value: String(type.id),
    label: getChemicalTypeName(type, language),
  }));
  const stateOptions = [
    { value: "powder", label: t("chemicals.state.powder") },
    { value: "liquid", label: t("chemicals.state.liquid") },
    { value: "concentrate", label: t("chemicals.state.concentrate") },
  ];
  const accountingOptions = [
    { value: "volume", label: t("chemicals.accounting.volume") },
    { value: "resource", label: t("chemicals.accounting.resource") },
  ];
  const solutionOptions = [
    { value: "false", label: t("chemicals.solution.concentrate") },
    { value: "true", label: t("chemicals.solution.working") },
  ];
  const expiryOptions = [
    { value: "expired", label: t("chemicals.expiry.expiredPlural") },
    { value: "expiring_soon", label: t("chemicals.expiry.expiringSoonPlural") },
    { value: "not_expired", label: t("chemicals.expiry.notExpiredPlural") },
  ];

  const asArray = (value) =>
    Array.isArray(value) ? value : value ? [value] : [];
  const stateLabel = (value) =>
    value === "powder"
      ? t("chemicals.state.powder")
      : value === "liquid"
        ? t("chemicals.state.liquid")
        : t("chemicals.state.concentrate");
  const accountingLabel = (value) =>
    value === "volume"
      ? t("chemicals.accounting.volume")
      : t("chemicals.accounting.resource");
  const solutionLabel = (value) =>
    value === "true"
      ? t("chemicals.solution.working")
      : t("chemicals.solution.concentrate");
  const expiryLabel = (value) =>
    value === "expired"
      ? t("chemicals.expiry.expired")
      : value === "expiring_soon"
        ? t("chemicals.expiry.expiringSoon")
        : t("chemicals.expiry.notExpired");

  const appliedChips = [];
  if (appliedFilters.searchTerm) {
    appliedChips.push({
      key: "searchTerm",
      value: "",
      label: t("chemicals.filters.badgeSearch", {
        value: appliedFilters.searchTerm,
      }),
      className: "badge-soft-primary",
    });
  }
  asArray(appliedFilters.chemical_type).forEach((value) => {
    appliedChips.push({
      key: "chemical_type",
      value,
      label: t("chemicals.filters.badgeType", {
        value: typeById[String(value)]
          ? getChemicalTypeName(typeById[String(value)], language)
          : value,
      }),
      className: "badge-soft",
    });
  });
  asArray(appliedFilters.state).forEach((value) => {
    appliedChips.push({
      key: "state",
      value,
      label: t("chemicals.filters.badgeState", { value: stateLabel(value) }),
      className: "badge-soft-info",
    });
  });
  asArray(appliedFilters.accounting_type).forEach((value) => {
    appliedChips.push({
      key: "accounting_type",
      value,
      label: t("chemicals.filters.badgeAccounting", {
        value: accountingLabel(value),
      }),
      className: "badge-soft-warning",
    });
  });
  asArray(appliedFilters.is_working_solution).forEach((value) => {
    appliedChips.push({
      key: "is_working_solution",
      value,
      label: t("chemicals.filters.badgeSolution", {
        value: solutionLabel(value),
      }),
      className: "badge-soft-success",
    });
  });
  asArray(appliedFilters.expiry_status).forEach((value) => {
    appliedChips.push({
      key: "expiry_status",
      value,
      label: t("chemicals.filters.badgeExpiry", {
        value: expiryLabel(value),
      }),
      className: "badge-soft-danger",
    });
  });
  const isLoading = listQuery.isLoading;
  const isFetching = listQuery.isFetching && !listQuery.isLoading;
  const loadError = listQuery.isError;

  // Страховка от «сгоревшей» страницы (404 «Invalid page») — на первую.
  useRecoverFromInvalidPage(page, listQuery.error, () =>
    updateParams({ [PAGE_PARAM]: "" })
  );

  // После мутаций обновляем список, сводку и справочник типов.
  const loadData = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.chemicals }),
    [queryClient]
  );

  // Адрес меняется из ссылок и кнопок «Применить»/«Сбросить» — держим черновик
  // формы в соответствии с применёнными фильтрами.
  const urlQuery = searchParams.toString();
  useEffect(() => {
    const applied = filtersFromSearchParams(
      new URLSearchParams(urlQuery),
      CHEMICAL_FILTER_KEYS,
      CHEMICAL_MULTI_KEYS
    );
    setFilters({ ...emptyFilters(), ...applied });
    setSearchTerm(applied.searchTerm || "");
    setIsFiltersExpanded(Object.keys(applied).length > 0);
  }, [urlQuery]);

  // Возврат из формы химиката — в этот же отфильтрованный список.
  const returnTo = { listSearch: urlQuery };

  const applyUrlFilters = useCallback(
    (nextFilters) => {
      setSearchParams(
        withPerPage(
          searchParamsFromFilters(
            nextFilters,
            CHEMICAL_FILTER_KEYS,
            CHEMICAL_MULTI_KEYS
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
    } else if (CHEMICAL_MULTI_KEYS.includes(key)) {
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
      await api.delete(`${CHEMICALS_API}${id}/`);
      setShowDeleteConfirm(null);
      toast.success(t("chemicals.messages.deleted"));
      if (chemicals.length === 1 && page > 1) {
        updateParams({ [PAGE_PARAM]: page - 1 === 1 ? "" : page - 1 });
      } else {
        loadData();
      }
    } catch (error) {
      toast.error(t("chemicals.messages.deleteError"));
    }
  };

  const handleUseChemical = async (chemical) => {
    const isResource = chemical.accounting_type === "resource";

    if (!isResource && (!useAmount || parseFloat(useAmount) <= 0)) {
      toast.error(t("chemicals.messages.invalidAmount"));
      return;
    }

    const payload = isResource
      ? { process_type: useProcess }
      : { amount_used: parseFloat(useAmount), process_type: useProcess };

    try {
      const response = await api.post(
        `${CHEMICALS_API}${chemical.id}/use_chemical/`,
        payload
      );

      if (response.status === 200) {
        const fullyUsed = response.data?.status === "fully_used";
        toast.success(
          fullyUsed
            ? t("chemicals.messages.fullyUsed")
            : t("chemicals.messages.usageSaved")
        );

        if (fullyUsed && chemicals.length === 1 && page > 1) {
          updateParams({ [PAGE_PARAM]: page - 1 === 1 ? "" : page - 1 });
        } else {
          await loadData();
        }

        setShowUseConfirm(null);
        setUseAmount("");
        setUseProcess("");
      }
    } catch (error) {
      if (error.response?.data?.error) {
        toast.error(error.response.data.error);
      } else {
        toast.error(t("chemicals.messages.writeOffError"));
      }
    }
  };

  const handleExportXlsx = () => {
    if (totalCount === 0) {
      toast.info(t("chemicals.messages.noDataToExport"));
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const query = buildFilterParams().toString();
    exportFile(
      (options) =>
        api.get(
          `${CHEMICALS_API}export_xlsx/${query ? `?${query}` : ""}`,
          options
        ),
      `photochem_chemicals_${date}.xlsx`,
      t("chemicals.messages.exported")
    );
  };

  const handleImportSuccess = () => {
    loadData();
  };

  const isExpired = (expiryDate) => {
    if (!expiryDate) return false;
    return new Date(expiryDate) < new Date();
  };

  const isExpiringSoon = (expiryDate) => {
    if (!expiryDate) return false;
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    return new Date(expiryDate) <= thirtyDaysFromNow && new Date(expiryDate) >= new Date();
  };

  const isLowStock = (chemical) => {
    if (chemical.is_low_stock !== undefined) {
      return chemical.is_low_stock;
    }

    if (chemical.accounting_type === 'volume') {
      if (chemical.initial_quantity && chemical.initial_quantity > 0) {
        const percentage = (chemical.quantity / chemical.initial_quantity) * 100;
        return percentage < 15;
      }
    } else {
      if (chemical.max_uses > 0) {
        const percentage = ((chemical.max_uses - chemical.current_uses) / chemical.max_uses) * 100;
        return percentage < 15;
      }
    }
    return false;
  };

  const formatQuantity = (chemical) => {
    return `${chemical.quantity} ${chemical.unit === 'ml' ? t("chemicals.units.ml") : chemical.unit === 'l' ? t("chemicals.units.l") : chemical.unit === 'g' ? t("chemicals.units.g") : t("chemicals.units.kg")}`;
  };

  const calculateRemainingPercentage = (chemical) => {
    if (chemical.remaining_percentage !== undefined && chemical.remaining_percentage !== null) {
      return parseFloat(chemical.remaining_percentage);
    }

    if (chemical.accounting_type === 'volume') {
      if (chemical.initial_quantity && chemical.initial_quantity > 0) {
        const initialQty = parseFloat(chemical.initial_quantity);
        const currentQty = parseFloat(chemical.quantity);
        if (initialQty > 0) {
          return (currentQty / initialQty) * 100;
        }
      }
    } else {
      if (chemical.max_uses > 0) {
        return ((chemical.max_uses - chemical.current_uses) / chemical.max_uses) * 100;
      }
    }
    return 0;
  };

  if (isLoading) {
    return <Loader />;
  }

  if (loadError && !listQuery.data) {
    return (
      <div className="container-fluid mt-4">
        <DataUnavailable
          title={t("chemicals.unavailable.title")}
          message={t("chemicals.unavailable.message")}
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
    remaining_percentage: group.remaining_percentage,
    stats: [
      {
        label: t("chemicals.dashboard.total"),
        value: Number(group.count || 0).toLocaleString(currentLocale()),
        unit: t("units.pcs"),
      },
      ...(group.volume > 0
        ? [{
            label: t("chemicals.dashboard.volume"),
            value: Number(group.volume).toLocaleString(currentLocale()),
            unit: t("units.pcs"),
          }]
        : []),
      ...(group.resource > 0
        ? [{
            label: t("chemicals.dashboard.resource"),
            value: Number(group.resource).toLocaleString(currentLocale()),
            unit: t("units.pcs"),
          }]
        : []),
    ],
    value: group.value,
    action: {
      to: {
        pathname: "/chemicals/new",
        search: `?chemical_type=${encodeURIComponent(group.key)}`,
      },
      state: returnTo,
      label: t("chemicals.dashboard.add"),
    },
  }));
  const displayChemicalsInTable = chemicals;

  // Просроченное или исчерпанное нельзя использовать: помечаем и блокируем.
  const isUnusable = (chemical) =>
    !chemical.can_be_used || isExpired(chemical.expiry_date);

  // Колонки таблицы: заголовки, ширины и рендер ячеек в одном месте.
  const columns = [
    {
      key: "number",
      header: t("chemicals.table.number"),
      cellClassName: "text-center fw-bold",
      render: (chemical, index) => index + 1,
    },
    {
      key: "name",
      header: t("chemicals.table.name"),
      render: (chemical) => (
        <div className="d-flex align-items-center">
          {chemical.name}
          {isUnusable(chemical) && (
            <BiError
              className="ms-1 text-danger"
              size="2em"
              title={t("chemicals.misc.cannotUse")}
            />
          )}
        </div>
      ),
    },
    {
      key: "brand",
      header: t("chemicals.table.brand"),
      render: (chemical) => chemical.brand || "—",
    },
    {
      key: "type",
      header: t("chemicals.table.type"),
      render: (chemical) => chemical.chemical_type_name,
    },
    {
      key: "accounting",
      header: t("chemicals.table.accounting"),
      render: (chemical) => (
        <span
          className={`badge ${
            chemical.accounting_type === "volume"
              ? "badge-soft-info"
              : "badge-soft-warning"
          }`}
        >
          {chemical.accounting_type === "volume"
            ? t("chemicals.accounting.volumeShort")
            : t("chemicals.accounting.resourceShort")}
        </span>
      ),
    },
    {
      key: "state",
      header: t("chemicals.table.state"),
      render: (chemical) =>
        chemical.state === "powder" ? (
          <span className="badge badge-soft">
            {t("chemicals.state.powder")}
          </span>
        ) : chemical.state === "liquid" ? (
          <span className="badge badge-soft-primary">
            {t("chemicals.state.liquid")}
          </span>
        ) : (
          <span className="badge badge-soft-info">
            {t("chemicals.solution.concentrate")}
          </span>
        ),
    },
    {
      key: "quantity",
      header: t("chemicals.table.quantity"),
      render: (chemical) =>
        chemical.accounting_type === "volume" ? (
          <>
            {formatQuantity(chemical)}
            {chemical.initial_quantity > 0 && (
              <div className="small text-muted">
                {t("chemicals.misc.from", {
                  value: chemical.initial_quantity,
                })}{" "}
                {chemical.unit === "ml"
                  ? t("chemicals.units.ml")
                  : chemical.unit === "l"
                  ? t("chemicals.units.l")
                  : chemical.unit === "g"
                  ? t("chemicals.units.g")
                  : t("chemicals.units.kg")}
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              {t("chemicals.misc.usesOf", {
                used: chemical.current_uses,
                total: chemical.max_uses,
              })}
            </div>
            {chemical.manufacturer_recommendation && (
              <div className="small text-muted">
                {t("chemicals.misc.recommended", {
                  value: chemical.manufacturer_recommendation,
                })}
              </div>
            )}
          </>
        ),
    },

    {
      key: "remaining",
      header: t("chemicals.table.remaining"),
      render: (chemical) => {
        const percentage = calculateRemainingPercentage(chemical);
        const percentageNumber =
          typeof percentage === "number" ? percentage : 0;
        const unusable = isUnusable(chemical);
        return (
          <div className="d-flex align-items-center">
            <div className="me-2">{percentageNumber.toFixed(1)}%</div>
            <div
              className="progress flex-grow-1"
              style={{ height: "8px", width: "60px" }}
            >
              <div
                className={`progress-bar ${
                  unusable
                    ? "badge-soft-danger"
                    : isLowStock(chemical)
                    ? "bg-warning"
                    : "badge-soft-success"
                }`}
                role="progressbar"
                style={{ width: `${Math.min(percentageNumber, 100)}%` }}
              ></div>
            </div>
            {isLowStock(chemical) && !unusable && (
              <BiError
                className="ms-1 text-warning"
                title={t("chemicals.misc.lowStock")}
              />
            )}
          </div>
        );
      },
    },
    {
      key: "solution",
      header: t("chemicals.table.solution"),
      render: (chemical) =>
        chemical.is_working_solution ? (
          <>
            <span className="badge badge-soft-success">
              {t("chemicals.solution.workingShort")}
            </span>
            {chemical.dilution_ratio && (
              <span className="badge badge-soft ms-1">
                {formatDilution(
                  chemical.dilution_ratio,
                  chemical.dilution_ratio
                )}
              </span>
            )}
          </>
        ) : (
          <span className="badge badge-soft-warning">
            {t("chemicals.solution.concentrate")}
          </span>
        ),
    },
    {
      key: "expiry",
      header: t("chemicals.table.expiry"),
      cellClassName: (chemical) =>
        isExpired(chemical.expiry_date)
          ? "text-danger fw-bold"
          : isExpiringSoon(chemical.expiry_date)
          ? "text-warning"
          : "",
      render: (chemical) =>
        chemical.expiry_date
          ? new Date(chemical.expiry_date).toLocaleDateString("ru-RU")
          : "—",
    },
    {
      key: "storage",
      header: t("chemicals.table.storage"),
      render: (chemical) => chemical.storage_location || "—",
    },
    actionsColumn({
      header: t("chemicals.table.actions"),
      render: (chemical) => (
        <TableActions>
          <button
            type="button"
            className="btn btn-sm btn-outline-success"
            onClick={() => setShowUseConfirm(chemical)}
            disabled={isUnusable(chemical)}
            title={
              isUnusable(chemical)
                ? t("chemicals.misc.cannotUse")
                : t("chemicals.misc.useChemical")
            }
          >
            <BiMinus />
          </button>
          <EditAction
            to={`/chemicals/edit/${chemical.id}`}
            state={returnTo}
            title={t("films.actions.edit")}
          />
          <DeleteAction
            onClick={() => setShowDeleteConfirm(chemical.id)}
            title={t("films.actions.delete")}
          />
        </TableActions>
      ),
    }),
  ];

  return (
    <div className="container-fluid mt-4">
      {/* === ДЕСКТОП: Полные кнопки === */}
      <div className="d-none d-lg-flex justify-content-between align-items-center mb-4">
        <h1 className="mb-0" style={{ color: "var(--text-primary)" }}>
          <BiSolidFlask className="me-2" />
          {t("chemicals.title")}
          <HelpLink article="chemicals" />
        </h1>
        <div className="d-flex gap-2">
          <button
            onClick={handleExportXlsx}
            className="btn btn-outline-primary"
            disabled={chemicals.length === 0 || isExporting}
            title={t("chemicals.exportXlsxTitle")}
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
            title={t("chemicals.importXlsxTitle")}
          >
            <BiUpload className="me-2" />
            {t("films.importExcel")}
          </button>
          <Link to="/chemicals/new" state={returnTo} className="btn btn-primary">
            <BiPlusCircle className="me-2" />
            {t("actions.add")}
          </Link>
        </div>
      </div>

      {/* === МОБИЛЬНЫЙ === */}
      <div className="d-lg-none d-flex flex-column gap-3 mb-4">
        <h1 className="h4 mb-0" style={{ color: "var(--text-primary)" }}>
          {t("chemicals.title")}
          <HelpLink article="chemicals" />
        </h1>
        <div className="mobile-actions">
          <button
            onClick={handleExportXlsx}
            className="btn btn-outline-primary btn-sm"
            disabled={chemicals.length === 0 || isExporting}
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
          <Link to="/chemicals/new" state={returnTo} className="btn btn-primary btn-sm mobile-actions-primary">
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
          aria-controls="chemicals-filters-panel"
        >
          <BiFilter className="me-2" />
          {t("chemicals.filters.title")}
          {isFiltersExpanded ? (
            <BiChevronUp className="ms-2" />
          ) : (
            <BiChevronDown className="ms-2" />
          )}
        </button>

      </div>

      <div
        id="chemicals-filters-panel"
        className={`card mb-4 ${isFiltersExpanded ? "" : "d-none d-lg-flex"}`}
      >
        <div className="card-body">
          <div className="row g-3">
            <div className="col-12 col-md-6 col-lg-6">
              <label className="form-label">{t("chemicals.filters.search")}</label>
              <div className="input-group">
                <span className="input-group-text">
                  <BiSearch />
                </span>
                <input
                  type="text"
                  className="form-control"
                  placeholder={t("chemicals.filters.searchPlaceholder")}
                  value={searchTerm}
                  onChange={handleSearchChange}
                  onKeyDown={handleKeyDown}
                />
              </div>
            </div>

            <div className="col-12 col-md-6 col-lg-6">
              <MultiSelectDropdown
                id="chemicals-type-filter"
                label={t("chemicals.filters.chemicalType")}
                options={chemicalTypeOptions}
                selected={filters.chemical_type}
                onChange={(values) =>
                  handleMultiFilterChange("chemical_type", values)
                }
                allLabel={t("chemicals.filters.allTypes")}
                searchPlaceholder={t("chemicals.filters.searchOptions")}
                clearLabel={t("chemicals.filters.clear")}
              />
            </div>

            <div className="col-12">
              <div className="filter-sections-inner">
                <div className="filter-condition-block">
                  <MultiSelectPills
                    id="chemicals-state-filter"
                    label={t("chemicals.filters.state")}
                    options={stateOptions}
                    selected={filters.state}
                    onChange={(values) =>
                      handleMultiFilterChange("state", values)
                    }
                    clearLabel={t("chemicals.filters.clear")}
                  />
                </div>

                <div className="filter-divider" aria-hidden="true" />

                <div className="filter-condition-block">
                  <MultiSelectPills
                    id="chemicals-accounting-filter"
                    label={t("chemicals.filters.accounting")}
                    options={accountingOptions}
                    selected={filters.accounting_type}
                    onChange={(values) =>
                      handleMultiFilterChange("accounting_type", values)
                    }
                    clearLabel={t("chemicals.filters.clear")}
                  />
                </div>

                <div className="filter-divider" aria-hidden="true" />

                <div className="filter-condition-block">
                  <MultiSelectPills
                    id="chemicals-solution-filter"
                    label={t("chemicals.filters.solution")}
                    options={solutionOptions}
                    selected={filters.is_working_solution}
                    onChange={(values) =>
                      handleMultiFilterChange("is_working_solution", values)
                    }
                    clearLabel={t("chemicals.filters.clear")}
                  />
                </div>

                <div className="filter-divider" aria-hidden="true" />

                <div className="filter-condition-block">
                  <MultiSelectPills
                    id="chemicals-expiry-filter"
                    label={t("chemicals.filters.expiry")}
                    options={expiryOptions}
                    selected={filters.expiry_status}
                    onChange={(values) =>
                      handleMultiFilterChange("expiry_status", values)
                    }
                    clearLabel={t("chemicals.filters.clear")}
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
            removeLabel={t("chemicals.filters.removeFilter")}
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
          averageRemainingPercentage={
            dashboardStats.average_remaining_percentage ?? null
          }
          hasActiveFilters={hasAppliedFilters}
          onResetFilters={resetFilters}
          groupIcon={BiSolidFlask}
          groupLayout={hasAppliedFilters ? "cards" : "auto"}
          emptyText={
            hasAppliedFilters
              ? t("chemicals.empty.dashboardFiltered")
              : t("chemicals.empty.dashboardEmpty")
          }
        />
      )}

      <ListRefreshStatus
        isFetching={isFetching}
        error={loadError}
        onRetry={loadData}
        label={t("chemicals.refreshing")}
      />

      {/* === ДЕСКТОП: ТАБЛИЦА === */}
        <DataTable
          id="chemicals-table"
          columns={columns}
          rows={displayChemicalsInTable}
          rowKey={(chemical) => chemical.id}
          empty={
            <div className="alert alert-info mb-0">
              {hasAppliedFilters ? (
                t("chemicals.empty.notFound")
              ) : (
                <>
                  {t("chemicals.empty.none")}{" "}
                  <Link
                    to="/chemicals/new"
                    state={returnTo}
                    className="alert-link"
                  >
                    {t("chemicals.empty.addFirst")}
                  </Link>
                </>
              )}
            </div>
          }
        />

      {/* === МОБИЛЬНЫЕ: КАРТОЧКИ === */}
      <div className="d-lg-none">
        {displayChemicalsInTable.length > 0 ? (
          displayChemicalsInTable.map((chemical, index) => {
            const percentage = calculateRemainingPercentage(chemical);
            const isLowStockItem = isLowStock(chemical);
            const percentageNumber = typeof percentage === 'number' ? percentage : 0;
            const isExpiredItem = isExpired(chemical.expiry_date);
            const cannotBeUsed = !chemical.can_be_used || isExpiredItem;

            return (
              <div key={chemical.id} className="card mb-3">
                <div className="card-body">
                  <h6 className="card-title mb-2">
                    <span className="fw-bold me-2">{index + 1}.</span>
                    {chemical.name}
                    {cannotBeUsed && (
                      <BiError className="ms-1 text-danger" size="1.2em" title={t("chemicals.misc.cannotUse")} />
                    )}
                  </h6>

                  <div className="small text-muted mb-1">
                    <strong>{t("chemicals.table.brand")}:</strong> {chemical.brand || "—"}
                  </div>

                  <div className="small text-muted mb-1">
                    <strong>{t("chemicals.table.type")}:</strong> {chemical.chemical_type_name}
                  </div>

                  <div className="small text-muted mb-1 d-flex flex-wrap gap-2">
                    <div>
                      <strong>{t("chemicals.table.accounting")}:</strong>{" "}
                      <span className={`badge ${chemical.accounting_type === 'volume' ? 'badge-soft-info' : 'badge-soft-warning'}`}>
                        {chemical.accounting_type === 'volume' ? t("chemicals.accounting.volumeShort") : t("chemicals.accounting.resourceShort")}
                      </span>
                    </div>
                    <div>
                      <strong>{t("chemicals.table.state")}:</strong>{" "}
                      {chemical.state === "powder" ? (
                        <span className="badge badge-soft">{t("chemicals.state.powder")}</span>
                      ) : chemical.state === "liquid" ? (
                        <span className="badge badge-soft-primary">{t("chemicals.state.liquid")}</span>
                      ) : (
                        <span className="badge badge-soft-info">{t("chemicals.solution.concentrate")}</span>
                      )}
                    </div>
                  </div>

                  <div className="small text-muted mb-1">
                    <strong>{t("chemicals.table.quantity")}:</strong>{" "}
                    {chemical.accounting_type === 'volume' ? (
                      <>
                        {formatQuantity(chemical)}
                        {chemical.initial_quantity > 0 && (
                          <span className="text-muted ms-1">
                            ({t("chemicals.misc.from", { value: chemical.initial_quantity })} {chemical.unit === 'ml' ? t("chemicals.units.ml") : chemical.unit === 'l' ? t("chemicals.units.l") : chemical.unit === 'g' ? t("chemicals.units.g") : t("chemicals.units.kg")})
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        {t("chemicals.misc.usesOf", {
                          used: chemical.current_uses,
                          total: chemical.max_uses,
                        })}
                        {chemical.manufacturer_recommendation && (
                          <span className="text-muted ms-1">
                            ({t("chemicals.misc.recommended", {
                          value: chemical.manufacturer_recommendation,
                        })})
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  <div className="small text-muted mb-1 d-flex align-items-center gap-2">
                    <strong>{t("chemicals.table.remaining")}:</strong>
                    <span>{percentageNumber.toFixed(1)}%</span>
                    <div className="progress flex-grow-1" style={{ height: "6px", width: "80px" }}>
                      <div
                        className={`progress-bar ${cannotBeUsed ? 'badge-soft-danger' : isLowStockItem ? 'bg-warning' : 'badge-soft-success'}`}
                        style={{ width: `${Math.min(percentageNumber, 100)}%` }}
                      ></div>
                    </div>
                    {isLowStockItem && !cannotBeUsed && (
                      <BiError className="text-warning" title={t("chemicals.misc.lowStock")} />
                    )}
                  </div>

                  <div className="small text-muted mb-1">
                    <strong>{t("chemicals.table.solution")}:</strong>{" "}
                    {chemical.is_working_solution ? (
                      <span className="badge badge-soft-success">{t("chemicals.solution.workingShort")}</span>
                    ) : (
                      <span className="badge badge-soft-warning">{t("chemicals.solution.concentrate")}</span>
                    )}
                    {chemical.is_working_solution && chemical.dilution_ratio && (
                      <span className="ms-1">
                        {formatDilution(chemical.dilution_ratio, chemical.dilution_ratio)}
                      </span>
                    )}
                  </div>

                  <div className={`small mb-1 ${isExpiredItem ? 'text-danger fw-bold' : isExpiringSoon(chemical.expiry_date) ? 'text-warning' : ''}`}>
                    <strong>{t("chemicals.table.expiry")}:</strong>{" "}
                    {chemical.expiry_date
                      ? new Date(chemical.expiry_date).toLocaleDateString("ru-RU")
                      : "—"}
                  </div>

                  <div className="small text-muted mb-2">
                    <strong>{t("chemicals.table.storage")}:</strong> {chemical.storage_location || "—"}
                  </div>

                  <div className="mobile-card-actions d-flex gap-2">
                    <button
                      className="btn btn-sm btn-outline-success"
                      onClick={() => setShowUseConfirm(chemical)}
                      disabled={cannotBeUsed}
                      title={cannotBeUsed ? t("chemicals.misc.cannotUse") : t("chemicals.misc.useChemical")}
                    >
                      <BiMinus />
                    </button>
                    <Link
                      to={`/chemicals/edit/${chemical.id}`}
                      state={returnTo}
                      className="btn btn-sm btn-outline-primary"
                      title={t("films.actions.edit")}
                    >
                      <BiEdit />
                    </Link>
                    <button
                      className="btn btn-sm btn-outline-danger"
                      onClick={() => setShowDeleteConfirm(chemical.id)}
                      title={t("films.actions.delete")}
                    >
                      <BiTrash />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="alert alert-info">
            {hasAppliedFilters ? (
              t("chemicals.empty.notFound")
            ) : (
              <>
                {t("chemicals.empty.none")}{" "}
                <Link to="/chemicals/new" state={returnTo} className="alert-link">
                  {t("chemicals.empty.addFirst")}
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
        shownCount={chemicals.length}
        selectId="chemicals-per-page"
      />

      <ScrollToTopButton />

      {/* Модалка списания химиката */}
      {showUseConfirm && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">{t("chemicals.use.title")}</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => {
                    setShowUseConfirm(null);
                    setUseAmount("");
                    setUseProcess("");
                  }}
                ></button>
              </div>
              <div className="modal-body">
                <div className="mb-3">
                  <label className="form-label">
                    {t("chemicals.use.chemical")} <strong>{showUseConfirm.name}</strong>
                  </label>
                </div>

                {showUseConfirm.accounting_type === 'volume' ? (
                  <>
                    <div className="mb-3">
                      <label className="form-label">
                        {t("chemicals.use.available")}{" "}
                        <strong>
                          {showUseConfirm.quantity}{" "}
                          {showUseConfirm.unit === "ml" ? t("chemicals.units.ml") : showUseConfirm.unit === "l" ? t("chemicals.units.l") : showUseConfirm.unit === "g" ? t("chemicals.units.g") : t("chemicals.units.kg")}
                        </strong>
                        {showUseConfirm.initial_quantity > 0 && (
                          <span className="text-muted ms-2">
                            ({calculateRemainingPercentage(showUseConfirm).toFixed(1)}% {t("chemicals.use.percentOfInitial")})
                          </span>
                        )}
                      </label>
                    </div>
                    <div className="mb-3">
                      <label htmlFor="useAmount" className="form-label">
                        {t("chemicals.use.amount")}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        className="form-control"
                        id="useAmount"
                        value={useAmount}
                        onChange={(e) => setUseAmount(e.target.value)}
                        placeholder={t("chemicals.use.amountPlaceholder")}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mb-3">
                      <label className="form-label">
                        {t("chemicals.use.used")}{" "}
                        <strong>
                          {t("chemicals.misc.usesOf", {
                            used: showUseConfirm.current_uses,
                            total: showUseConfirm.max_uses,
                          })}
                        </strong>
                        <span className="text-muted ms-2">
                          ({calculateRemainingPercentage(showUseConfirm).toFixed(1)}% {t("chemicals.use.percentRemaining")})
                        </span>
                      </label>
                    </div>
                    <div className="alert alert-info">
                      <small>
                        {t("chemicals.use.resourceNote1")}{" "}
                        {t("chemicals.use.resourceNote2")}
                      </small>
                    </div>
                  </>
                )}

                <div className="mb-3">
                  <label htmlFor="useProcess" className="form-label">
                    {t("chemicals.use.process")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="useProcess"
                    value={useProcess}
                    onChange={(e) => setUseProcess(e.target.value)}
                    placeholder={t("chemicals.use.processPlaceholder")}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowUseConfirm(null);
                    setUseAmount("");
                    setUseProcess("");
                  }}
                >
                  <BiX className="me-1" /> {t("actions.cancel")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleUseChemical(showUseConfirm)}
                  disabled={
                    showUseConfirm.accounting_type === 'volume'
                      ? !useAmount || parseFloat(useAmount) <= 0
                      : false
                  }
                >
                  <BiCheck className="me-1" /> {t("chemicals.use.submit")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(null)}
        onConfirm={() => handleDelete(showDeleteConfirm)}
        title={t("chemicals.confirmDelete.title")}
        message={t("chemicals.confirmDelete.message")}
        confirmText={t("chemicals.confirmDelete.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      <ImportChemicalsModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={handleImportSuccess}
      />
    </div>
  );
};

export default Chemicals;
