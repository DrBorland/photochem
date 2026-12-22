// frontend\src\pages\DevChart.js
import { useState, useEffect, useCallback, useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../../api/api";
import { toast } from "react-toastify";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ListRefreshStatus from "../../components/ListRefreshStatus";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import ConfirmModal from "../../components/ConfirmModal";
import KnowledgeLink from "../../components/KnowledgeLink";
import { KnowledgeIndexProvider } from "../../components/KnowledgeIndex";
import ImportRecipesModal from "../../components/ImportRecipesModal";
import ListPagination from "../../components/ListPagination";
import MultiSelectDropdown from "../../components/MultiSelectDropdown";
import MultiSelectPills from "../../components/MultiSelectPills";
import AppliedFilterChips from "../../components/AppliedFilterChips";
import { useFileExport } from "../../hooks/useFileExport";
import {
  BiPlusCircle,
  BiEdit,
  BiTrash,
  BiDuplicate,
  BiPlay,
  BiBook,
  BiTime,
  BiSearch,
  BiFilter,
  BiChevronDown,
  BiChevronUp,
  BiReset,
  BiCamera,
  BiDownload,
  BiUpload,
} from "react-icons/bi";
import { getFormatOptions, openTimerWithFormat } from "../../utils/recipeUtils";
import {
  DEFAULT_PER_PAGE,
  filtersFromSearchParams,
  searchParamsFromFilters,
  readPage,
  readPerPage,
  listUrl,
  withPerPage,
} from "../../utils/filterUrl";
import { useRecoverFromInvalidPage } from "../../hooks/useRecoverFromInvalidPage";
import { formatDuration } from "../../utils/timeUtils";
import { formatDilution } from "../../utils/dilutionUtils";
import { formatPushStops } from "../../utils/pushPullUtils";
import { getProcessTypeLabel } from "../../utils/timerConstants";
import { useTranslation } from "react-i18next";
import HelpLink from "../../components/HelpLink";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../queryClient";
import DataTable, { actionsColumn, CopyAction, DeleteAction, EditAction, TableActions } from "../../components/DataTable";

const PROCESS_TYPES_ORDER = ["bw", "bw_reversal", "e6", "c41"];
const RECIPE_FILTER_KEYS = ["type", "film", "dev", "iso", "push"];
const RECIPE_MULTI_KEYS = RECIPE_FILTER_KEYS;
const EMPTY_VALUES = [];

const DevChart = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  usePageTitle("recipes.title");
  const [searchParams, setSearchParams] = useSearchParams();
  const { isExporting, exportProgress, exportFile } = useFileExport();

  // Применённые фильтры и пагинация — из URL
  const page = readPage(searchParams);
  const appliedFilters = filtersFromSearchParams(
    searchParams,
    RECIPE_FILTER_KEYS,
    RECIPE_MULTI_KEYS
  );
  const search = appliedFilters.searchTerm || "";
  const typeFilters = appliedFilters.type || EMPTY_VALUES;
  const filmFilters = appliedFilters.film || EMPTY_VALUES;
  const developerFilters = appliedFilters.dev || EMPTY_VALUES;
  const isoFilters = appliedFilters.iso || EMPTY_VALUES;
  // push — «только push», «только pull» или «без пометки».
  const pushFilters = appliedFilters.push || EMPTY_VALUES;
  // per_page=all — «показать всё»: бэкенд отдаёт плоский список.
  const perPage = readPerPage(searchParams);

  // Возврат из формы рецепта — в этот же отфильтрованный список.
  const listPath = listUrl("/devchart", searchParams);
  const returnTo = { from: listPath };

  const queryClient = useQueryClient();

  // UI
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);
  const [formatModal, setFormatModal] = useState(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);

  // Черновик формы фильтров: применяется кнопкой «Применить» и попадает в URL.
  const urlQuery = searchParams.toString();
  const [searchInput, setSearchInput] = useState(search);
  const [draftTypes, setDraftTypes] = useState(typeFilters);
  const [draftFilms, setDraftFilms] = useState(filmFilters);
  const [draftDevelopers, setDraftDevelopers] = useState(developerFilters);
  const [draftIso, setDraftIso] = useState(isoFilters);
  const [draftPush, setDraftPush] = useState(pushFilters);

  // Адрес меняется извне (назад, сброс, чипы) — синхронизируем черновик.
  useEffect(() => {
    const applied = filtersFromSearchParams(
      new URLSearchParams(urlQuery),
      RECIPE_FILTER_KEYS,
      RECIPE_MULTI_KEYS
    );
    setSearchInput(applied.searchTerm || "");
    setDraftTypes(applied.type || []);
    setDraftFilms(applied.film || []);
    setDraftDevelopers(applied.dev || []);
    setDraftIso(applied.iso || []);
    setDraftPush(applied.push || []);
  }, [urlQuery]);

  const updateParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(patch).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          next.delete(key);
          value
            .filter(Boolean)
            .forEach((item) => next.append(key, String(item)));
        } else if (value === "" || value === null || value === undefined) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      });
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  // Опции для селектов зависят от типов процесса в черновике: кэшируем на 5 минут.
  const optionsQuery = useQuery({
    queryKey: [...queryKeys.recipes, "options", draftTypes],
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      draftTypes.forEach((value) => params.append("process_type", value));
      const query = params.toString();
      const { data } = await api.get(
        `/recipes/filter_options/${query ? `?${query}` : ""}`,
        { signal }
      );
      return {
        films: data.films || [],
        developers: data.developers || [],
        isos: data.isos || [],
      };
    },
  });

  // Список рецептов: ключ включает фильтры и пагинацию.
  const listQuery = useQuery({
    queryKey: [
      ...queryKeys.recipes,
      "list",
      page,
      perPage,
      search,
      typeFilters,
      filmFilters,
      developerFilters,
      isoFilters,
      pushFilters,
    ],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (perPage === "all") {
        params.set("per_page", "all");
      } else {
        params.set("page", String(page));
        params.set("per_page", String(perPage));
      }
      if (search) params.set("search", search);
      typeFilters.forEach((value) =>
        params.append("process_type", value)
      );
      filmFilters.forEach((value) => params.append("film_name", value));
      developerFilters.forEach((value) =>
        params.append("developer_name", value)
      );
      isoFilters.forEach((value) => params.append("iso", value));
      pushFilters.forEach((value) => params.append("push", value));

      const query = params.toString();
      const { data } = await api.get(
        `/recipes/${query ? `?${query}` : ""}`,
        { signal }
      );
      // per_page=all бэкенд отдаёт плоским списком, без count/results.
      const recipes = Array.isArray(data) ? data : data.results || [];
      return {
        recipes,
        totalCount: Array.isArray(data) ? recipes.length : data.count || 0,
      };
    },
  });

  const recipes = listQuery.data?.recipes ?? [];
  const totalCount = listQuery.data?.totalCount ?? 0;
  const filterOptions = optionsQuery.data ?? {
    films: [],
    developers: [],
    isos: [],
  };
  const isLoading = listQuery.isLoading;
  const isFetchingPage = listQuery.isFetching && !listQuery.isLoading;
  const loadError = listQuery.isError;

  // Страховка от «сгоревшей» страницы в адресе (404 «Invalid page»).
  useRecoverFromInvalidPage(page, listQuery.error, () =>
    updateParams({ page: "" })
  );

  const fetchRecipes = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.recipes }),
    [queryClient]
  );

  const totalPages =
    perPage === "all" ? 1 : Math.max(1, Math.ceil(totalCount / perPage));

  const hasActiveFilters = Boolean(
    search ||
      typeFilters.length ||
      filmFilters.length ||
      developerFilters.length ||
      isoFilters.length ||
      pushFilters.length
  );

  const applyUrlFilters = useCallback(
    (nextFilters) => {
      setSearchParams(
        withPerPage(
          searchParamsFromFilters(
            nextFilters,
            RECIPE_FILTER_KEYS,
            RECIPE_MULTI_KEYS
          ),
          perPage
        ),
        { replace: true }
      );
    },
    [perPage, setSearchParams]
  );

  const applyFilters = () => {
    const trimmedSearch = searchInput.trim();
    setSearchInput(trimmedSearch);
    applyUrlFilters({
      searchTerm: trimmedSearch,
      type: draftTypes,
      film: draftFilms,
      dev: draftDevelopers,
      iso: draftIso,
      push: draftPush,
    });
  };

  const resetFilters = () => {
    setSearchInput("");
    setDraftTypes([]);
    setDraftFilms([]);
    setDraftDevelopers([]);
    setDraftIso([]);
    setDraftPush([]);
    applyUrlFilters({});
  };

  const handleDraftTypeChange = (values) => {
    setDraftTypes(values);
    // Списки плёнок и проявителей зависят от типов процесса — старый выбор
    // может к ним не относиться, поэтому очищаем черновик этих полей.
    setDraftFilms([]);
    setDraftDevelopers([]);
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyFilters();
    }
  };

  // Действия
  const handleDelete = async (id) => {
    try {
      await api.delete(`/recipes/${id}/`);
      toast.success(t("recipes.messages.deleted"));
      setShowDeleteConfirm(null);
      // Если удалили последний на странице и это не первая — на предыдущую
      if (recipes.length === 1 && page > 1) {
        updateParams({ page: page - 1 });
      } else {
        fetchRecipes();
      }
    } catch (error) {
      console.error("Ошибка удаления:", error);
      toast.error(t("recipes.messages.deleteError"));
    }
  };

  const handleDuplicate = async (recipeSummary) => {
    try {
      const { data: fullRecipe } = await api.get(`/recipes/${recipeSummary.id}/`);
      navigate("/recipes/new", { state: { copyFrom: fullRecipe, ...returnTo } });
    } catch (error) {
      console.error("Ошибка загрузки рецепта:", error);
      toast.error(t("recipes.messages.loadError"));
    }
  };

  const handleRunTimer = async (recipeSummary) => {
    if (!recipeSummary.has_timer_preset) {
      toast.error(t("recipes.messages.noTimerPreset"));
      return;
    }
    try {
      const { data: fullRecipe } = await api.get(`/recipes/${recipeSummary.id}/`);
      const { formats, isUniversal, hasAnyTime } = getFormatOptions(fullRecipe);

      if (!hasAnyTime) {
        toast.error(t("recipes.messages.noDevTime"));
        return;
      }

      if (isUniversal || formats.length === 1) {
        openTimerWithFormat(navigate, fullRecipe, formats[0]);
      } else {
        setFormatModal({ recipe: fullRecipe, formats });
      }
    } catch (error) {
      console.error("Ошибка загрузки рецепта:", error);
      toast.error(t("recipes.messages.loadError"));
    }
  };

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages) return;
    updateParams({ page: newPage === 1 ? "" : newPage });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePerPageChange = (event) => {
    const value = event.target.value;
    // Значение по умолчанию в адрес не пишем — ссылка короче.
    updateParams({
      per_page: value === String(DEFAULT_PER_PAGE) ? "" : value,
      page: "",
    });
  };

  // Экспорт всех рецептов в XLSX — тот же паттерн, что PDF в других аппах
  const handleExportXlsx = () => {
    if (totalCount === 0) {
      toast.info(t("recipes.messages.noRecipesToExport"));
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    exportFile(
      (options) => api.get("/recipes/export_xlsx/", options),
      `photochem_recipes_${date}.xlsx`,
      t("recipes.messages.exported")
    );
  };

  const handleImportSuccess = () => {
    // После импорта перезагружаем список — новые рецепты появятся
    fetchRecipes();
  };

  const appliedChips = useMemo(() => {
    const list = [];
    if (search) {
      list.push({
        key: "search",
        value: "",
        label: t("recipes.filters.chipSearch", { value: search }),
        className: "badge-soft-primary",
      });
    }
    typeFilters.forEach((value) => {
      list.push({
        key: "type",
        value,
        label: t("recipes.filters.chipType", {
          value: getProcessTypeLabel(t, value),
        }),
        className: "badge-soft-info",
      });
    });
    filmFilters.forEach((value) => {
      list.push({
        key: "film",
        value,
        label: t("recipes.filters.chipFilm", { value }),
        className: "badge-soft",
      });
    });
    developerFilters.forEach((value) => {
      list.push({
        key: "dev",
        value,
        label: t("recipes.filters.chipDeveloper", { value }),
        className: "badge-soft-warning",
      });
    });
    isoFilters.forEach((value) => {
      list.push({
        key: "iso",
        value,
        label: t("recipes.filters.chipIso", { value }),
        className: "badge-soft-primary",
      });
    });
    pushFilters.forEach((value) => {
      list.push({
        key: "push",
        value,
        label: t("recipes.filters.chipPush", {
          value: t(`recipes.filters.pushValues.${value}`),
        }),
        className: "badge-soft-success",
      });
    });
    return list;
  }, [
    search,
    typeFilters,
    filmFilters,
    developerFilters,
    isoFilters,
    pushFilters,
    t,
  ]);

  const removeAppliedFilter = (key, value) => {
    const next = { ...appliedFilters };
    if (key === "search") {
      delete next.searchTerm;
    } else if (RECIPE_MULTI_KEYS.includes(key)) {
      const remaining = (next[key] || []).filter((item) => item !== value);
      if (remaining.length) next[key] = remaining;
      else delete next[key];
    }
    applyUrlFilters(next);
  };

  if (isLoading) {
    return <Loader />;
  }

  if (loadError && !listQuery.data) {
    return (
      <div className="container-fluid my-4">
        <DataUnavailable
          title={t("recipes.unavailableTitle")}
          message={t("recipes.unavailableMessage")}
          onRetry={fetchRecipes}
        />
      </div>
    );
  }

  // Колонки таблицы: заголовки, ширины и рендер ячеек в одном месте.
  const columns = [
    {
      key: "recipe",
      header: t("recipes.table.recipe"),
      style: { minWidth: "180px" },
      render: (recipe) => (
        <>
          <Link to={`/recipes/${recipe.id}`} className="fw-semibold">
            {recipe.name}
          </Link>
          {recipe.push_stops ? (
            <span
              className={`badge ms-2 ${
                recipe.push_stops > 0 ? "badge-soft-warning" : "badge-soft-info"
              }`}
            >
              {t(
                recipe.push_stops > 0 ? "recipes.pushBadge" : "recipes.pullBadge",
                { stops: formatPushStops(recipe.push_stops) }
              )}
            </span>
          ) : null}
        </>
      ),
    },
    {
      key: "composition",
      header: t("recipes.table.composition"),
      render: (recipe) => (
        <>
          <div>
            {recipe.film_name ? (
              <KnowledgeLink kind="film" name={recipe.film_name} />
            ) : (
              "—"
            )}
          </div>
          <div className="small text-muted">
            <KnowledgeLink
              kind="developer"
              name={recipe.developer_name}
            />
            {recipe.dilution &&
              ` (${formatDilution(recipe.dilution, recipe.dilution)})`}
          </div>
        </>
      ),
    },
    {
      key: "type",
      header: t("recipes.table.type"),
      render: (recipe) => (
        <span className="badge badge-soft">
          {getProcessTypeLabel(t, recipe.process_type)}
        </span>
      ),
    },
    {
      key: "iso",
      header: "ISO",
      render: (recipe) => recipe.iso || "—",
    },
    {
      key: "time135",
      header: "135",
      render: (recipe) => formatDuration(recipe.time_135, "—"),
    },
    {
      key: "time120",
      header: "120",
      render: (recipe) => formatDuration(recipe.time_120, "—"),
    },
    {
      key: "timeSheet",
      header: t("recipes.table.sheet"),
      render: (recipe) => formatDuration(recipe.time_sheet, "—"),
    },
    {
      key: "temp",
      header: "t°",
      render: (recipe) => (recipe.temp_c ? `${recipe.temp_c}°` : "20°"),
    },
    actionsColumn({
      header: t("recipes.table.actions"),
      render: (recipe) => {
        const timerOff = !recipe.has_timer_preset;
        return (
          <TableActions>
            <button
              type="button"
              className="btn btn-sm btn-outline-success"
              onClick={() => handleRunTimer(recipe)}
              disabled={timerOff}
              title={
                timerOff
                  ? t("recipes.actions.noTimerStages")
                  : t("recipes.actions.openInTimer")
              }
            >
              <BiPlay />
            </button>
            <CopyAction
              onClick={() => handleDuplicate(recipe)}
              title={t("recipes.actions.duplicate")}
            />
            <EditAction
              to={`/recipes/edit/${recipe.id}`}
              state={{ from: listPath }}
              title={t("recipes.actions.edit")}
            />
            <DeleteAction
              onClick={() => setShowDeleteConfirm(recipe.id)}
              title={t("recipes.actions.delete")}
            />
          </TableActions>
        );
      },
    }),
  ];

  return (
    <KnowledgeIndexProvider kinds={["film", "developer"]}>
    <div className="container-fluid my-4">
      {/* Заголовок (десктоп) */}
      <div className="d-none d-lg-flex justify-content-between align-items-center mb-4">
        <h1 className="mb-0">
          <BiBook className="me-2" />
          {t("recipes.title")}
          <HelpLink article="devchart" />
        </h1>
        <div className="d-flex gap-2">
          <button
            className="btn btn-outline-primary"
            onClick={handleExportXlsx}
            disabled={isExporting || totalCount === 0}
            title={t("recipes.exportXlsxTitle")}
          >
            {isExporting ? (
              <>
                <span
                  className="spinner-border spinner-border-sm me-2"
                  role="status"
                />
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
            className="btn btn-outline-primary"
            onClick={() => setShowImportModal(true)}
            title={t("recipes.importXlsxTitle")}
          >
            <BiUpload className="me-2" />
            {t("recipes.importFromExcel")}
          </button>
          <Link to="/recipes/new" state={returnTo} className="btn btn-primary">
            <BiPlusCircle className="me-2" />
            {t("recipes.new")}
          </Link>
        </div>
      </div>

      {/* Заголовок (мобильные) */}
      <div className="d-lg-none d-flex flex-column gap-3 mb-4">
        <h1 className="h4 mb-0">
          <BiBook className="me-2" />
          {t("recipes.title")}
          <HelpLink article="devchart" />
        </h1>
        <div className="mobile-actions">
          <button
            className="btn btn-outline-primary btn-sm"
            onClick={handleExportXlsx}
            disabled={isExporting || totalCount === 0}
          >
            {isExporting ? (
              <span className="spinner-border spinner-border-sm" />
            ) : (
              <>
                <BiDownload className="me-1" />
                Excel
              </>
            )}
          </button>
          <button
            className="btn btn-outline-primary btn-sm"
            onClick={() => setShowImportModal(true)}
          >
            <BiUpload className="me-1" />
            {t("recipes.import")}
          </button>
          <Link to="/recipes/new" state={returnTo} className="btn btn-primary btn-sm mobile-actions-primary">
            <BiPlusCircle className="me-1" />
            {t("recipes.newShort")}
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

      {totalCount === 0 && !hasActiveFilters ? (
        <div className="alert alert-info">
          <h5>{t("recipes.emptyTitle")}</h5>
          <p className="mb-3">
            {t("recipes.emptyText")}
          </p>
          <div className="d-flex flex-wrap gap-2">
            <Link to="/recipes/new" state={returnTo} className="btn btn-primary">
              <BiPlusCircle className="me-2" />
              {t("recipes.createFirst")}
            </Link>
            <button
              className="btn btn-outline-secondary"
              onClick={() => setShowImportModal(true)}
            >
              <BiUpload className="me-2" />
              {t("recipes.importFromExcel")}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Мобильный переключатель фильтров */}
          <div className="d-lg-none mobile-filter-toolbar mb-3">
            <button
              className="btn btn-outline-primary d-flex align-items-center"
              onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
              type="button"
              aria-expanded={isFiltersExpanded}
              aria-controls="recipes-filters-panel"
            >
              <BiFilter className="me-2" />
              {t("recipes.filters.title")}
              {isFiltersExpanded ? (
                <BiChevronUp className="ms-2" />
              ) : (
                <BiChevronDown className="ms-2" />
              )}
            </button>

          </div>

          {/* Фильтры */}
          <div
            id="recipes-filters-panel"
            className={`card mb-4 ${isFiltersExpanded ? "" : "d-none d-lg-flex"}`}
          >
            <div className="card-body">
              <div className="row g-3">
                <div className="col-12 col-md-6 col-lg-3">
                  <label className="form-label">
                    {t("recipes.filters.search")}
                  </label>
                  <div className="input-group">
                    <span className="input-group-text">
                      <BiSearch />
                    </span>
                    <input
                      type="text"
                      className="form-control"
                      placeholder={t("recipes.filters.searchPlaceholder")}
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      onKeyDown={handleSearchKeyDown}
                    />
                  </div>
                </div>
                <div className="col-12 col-md-6 col-lg-3">
                  <MultiSelectDropdown
                    id="recipes-film-filter"
                    label={t("recipes.filters.film")}
                    options={filterOptions.films}
                    selected={draftFilms}
                    onChange={setDraftFilms}
                    allLabel={t("recipes.filters.allFilms", {
                      count: filterOptions.films.length,
                    })}
                    searchPlaceholder={t("recipes.filters.searchOptions")}
                    clearLabel={t("recipes.filters.clear")}
                  />
                </div>
                <div className="col-12 col-md-6 col-lg-3">
                  <MultiSelectDropdown
                    id="recipes-developer-filter"
                    label={t("recipes.filters.developer")}
                    options={filterOptions.developers}
                    selected={draftDevelopers}
                    onChange={setDraftDevelopers}
                    allLabel={t("recipes.filters.allDevelopers", {
                      count: filterOptions.developers.length,
                    })}
                    searchPlaceholder={t("recipes.filters.searchOptions")}
                    clearLabel={t("recipes.filters.clear")}
                  />
                </div>
                <div className="col-12 col-md-6 col-lg-3">
                  <MultiSelectDropdown
                    id="recipes-iso-filter"
                    label={t("recipes.filters.iso")}
                    options={filterOptions.isos}
                    selected={draftIso}
                    onChange={setDraftIso}
                    allLabel={t("recipes.filters.allIso", {
                      count: filterOptions.isos.length,
                    })}
                    searchPlaceholder={t("recipes.filters.searchOptions")}
                    clearLabel={t("recipes.filters.clear")}
                  />
                </div>
                <div className="col-12 col-lg-6">
                  <MultiSelectPills
                    id="recipes-type-filter"
                    label={t("recipes.filters.processType")}
                    options={PROCESS_TYPES_ORDER.map((type) => ({
                      value: type,
                      label: getProcessTypeLabel(t, type),
                    }))}
                    selected={draftTypes}
                    onChange={handleDraftTypeChange}
                    clearLabel={t("recipes.filters.clear")}
                  />
                </div>
                {/* Push/pull: недодержка / передержка / без пометки */}
                <div
                  className="col-12 col-lg-6 filter-section-start"
                  id="recipes-filter-push"
                >
                  <MultiSelectPills
                    id="recipes-push-filter"
                    label={t("recipes.filters.push")}
                    options={["push", "pull", "none"].map((value) => ({
                      value,
                      label: t(`recipes.filters.pushValues.${value}`),
                    }))}
                    selected={draftPush}
                    onChange={setDraftPush}
                    clearLabel={t("recipes.filters.clear")}
                  />
                </div>
              </div>

              <div className="d-flex justify-content-end gap-2 mt-3">
                <button
                  className="btn btn-outline-secondary"
                  onClick={resetFilters}
                  title={t("recipes.filters.resetTitle")}
                >
                  <BiReset className="me-2" />
                  {t("recipes.filters.reset")}
                </button>
                <button
                  className="btn btn-primary"
                  onClick={applyFilters}
                  title={t("recipes.filters.applyTitle")}
                >
                  <BiSearch className="me-2" />
                  {t("recipes.filters.apply")}
                </button>
              </div>
            </div>
          </div>

          {appliedChips.length > 0 && (
            <div className="mb-3">
              <AppliedFilterChips
                chips={appliedChips}
                onRemove={removeAppliedFilter}
                removeLabel={t("recipes.filters.removeFilter")}
              />
            </div>
          )}

          <ListRefreshStatus
            isFetching={isFetchingPage}
            error={loadError}
            onRetry={fetchRecipes}
            label={t("recipes.refreshing")}
          />

          {totalCount === 0 && hasActiveFilters ? (
            <div className="alert alert-info">
              <p className="mb-2">
                {t("recipes.filters.nothingFound")}
              </p>
              <button
                className="btn btn-sm btn-outline-primary"
                onClick={resetFilters}
              >
                <BiReset className="me-1" />
                {t("recipes.filters.resetFilters")}
              </button>
            </div>
          ) : (
            <>
              {/* Десктоп: таблица */}
              <DataTable
                id="recipes-table"
                className="table table-striped table-hover align-middle"
                columns={columns}
                rows={recipes}
                rowKey={(recipe) => recipe.id}
              />

              {/* Мобильные: карточки */}
              <div className="d-lg-none">
                {recipes.map((recipe) => {
                  const timerOff = !recipe.has_timer_preset;
                  return (
                    <div key={recipe.id} className="card mb-3">
                      <div className="card-body">
                        <h6 className="card-title mb-2 d-flex align-items-center flex-wrap gap-2">
                          <Link
                            to={`/recipes/${recipe.id}`}
                            className="fw-semibold"
                          >
                            {recipe.name}
                          </Link>
                          {recipe.has_timer_preset && (
                            <span
                              className="badge badge-soft-success"
                              title={t("recipes.actions.hasTimer")}
                            >
                              <BiTime />
                            </span>
                          )}
                        </h6>

                        <div className="small mb-1">
                          <span className="fw-semibold">
                            {recipe.film_name ? (
                              <KnowledgeLink kind="film" name={recipe.film_name} />
                            ) : (
                              "—"
                            )}
                          </span>
                          <span className="text-muted">
                            {" · "}
                            <KnowledgeLink
                              kind="developer"
                              name={recipe.developer_name}
                            />
                            {recipe.dilution && ` (${formatDilution(recipe.dilution, recipe.dilution)})`}
                          </span>
                        </div>

                        <div className="small mb-2">
                          <span className="badge badge-soft me-2">
                            {getProcessTypeLabel(t, recipe.process_type)}
                          </span>
                          <span className="text-muted">
                            ISO: {recipe.iso || "—"} · 135:{" "}
                            {formatDuration(recipe.time_135, "—")} · 120:{" "}
                            {formatDuration(recipe.time_120, "—")} ·{" "}
                            {recipe.temp_c ? `${recipe.temp_c}°C` : "20°C"}
                          </span>
                        </div>

                        {recipe.notes && (
                          <p className="small text-muted fst-italic mb-2">
                            {recipe.notes}
                          </p>
                        )}

                        <div className="mobile-card-actions d-flex gap-2">
                          <button
                            className="btn btn-sm btn-outline-success"
                            onClick={() => handleRunTimer(recipe)}
                            disabled={timerOff}
                            title={t("recipes.actions.openInTimer")}
                          >
                            <BiPlay />
                          </button>
                          <button
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => handleDuplicate(recipe)}
                            title={t("recipes.actions.duplicateShort")}
                          >
                            <BiDuplicate />
                          </button>
                          <Link
                            to={`/recipes/edit/${recipe.id}`}
                            state={{ from: listPath }}
                            className="btn btn-sm btn-outline-primary"
                            title={t("recipes.actions.edit")}
                          >
                            <BiEdit />
                          </Link>
                          <button
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => setShowDeleteConfirm(recipe.id)}
                            title={t("recipes.actions.delete")}
                          >
                            <BiTrash />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Пагинация */}
              <ListPagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={handlePageChange}
                perPage={perPage}
                onPerPageChange={handlePerPageChange}
                totalCount={totalCount}
                shownCount={recipes.length}
                selectId="recipes-per-page"
              />
            </>
          )}
        </>
      )}

      <ScrollToTopButton />

      {formatModal && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">
                  <BiTime className="me-2" />
                  {t("recipes.formatModal.title")}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setFormatModal(null)}
                ></button>
              </div>
              <div className="modal-body">
                <p className="text-muted small">
                  {t("recipes.formatModal.text", {
                    name: formatModal.recipe.name,
                  })}
                </p>
                <div className="d-grid gap-2">
                  {formatModal.formats.map((f) => (
                    <button
                      key={f.key}
                      className="btn btn-outline-primary w-100 text-start py-3"
                      onClick={() => {
                        setFormatModal(null);
                        openTimerWithFormat(navigate, formatModal.recipe, f);
                      }}
                    >
                      <div className="d-flex align-items-center justify-content-between gap-3">
                        <span className="d-flex align-items-center">
                          <BiCamera className="me-2 flex-shrink-0" size="1.2em" />
                          <span className="fw-semibold">{t(f.labelKey)}</span>
                        </span>
                        <span className="badge badge-soft-primary fs-6 flex-shrink-0">
                          {formatDuration(f.time, f.time)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="modal-footer">
                <button
                  className="btn btn-secondary"
                  onClick={() => setFormatModal(null)}
                >
                  {t("actions.cancel")}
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
        title={t("recipes.confirmDelete.title")}
        message={t("recipes.confirmDelete.message")}
        confirmText={t("recipes.confirmDelete.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      <ImportRecipesModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={handleImportSuccess}
      />
    </div>
    </KnowledgeIndexProvider>
  );
};

export default DevChart;
