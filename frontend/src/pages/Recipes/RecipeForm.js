// frontend\src\pages\RecipeForm.js
import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import {
  BiArrowBack,
  BiSave,
  BiInfoCircle,
  BiTime,
  BiNote,
  BiDuplicate,
  BiEdit,
} from "react-icons/bi";
import api from "../../api/api";
import { KNOWLEDGE_API } from "../../constants";
import { toast } from "react-toastify";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import { processPresets, PROCESS_TYPE_LABELS, getProcessTypeLabel, getStageName } from "../../utils/timerConstants";
import { buildStagesFromPreset } from "../../utils/recipeUtils";
import {
  formatDuration,
  formatStageTime,
  normalizeDurationInput,
  parseDuration,
} from "../../utils/timeUtils";
import { normalizeDilution } from "../../utils/dilutionUtils";
import { Trans, useTranslation } from "react-i18next";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useInvalidateQueries } from "../../hooks/useInvalidateQueries";
import { useBeforeUnload, useFormDirty } from "../../hooks/useUnsavedChanges";
import UnsavedChangesGuard from "../../components/UnsavedChangesGuard";
import { queryKeys } from "../../queryClient";

const EMPTY_RECIPE = {
  name: "",
  film_name: "",
  developer_name: "",
  dilution: "",
  iso: "",
  // Push/pull: на каком EI снимали и сколько это стопов от номинала.
  shot_iso: "",
  push_stops: "",
  process_type: "bw",
  time_135: "",
  time_120: "",
  time_sheet: "",
  temp_c: "",
  notes: "",
};

const getTimeForStages = (recipe) => {
  return recipe.time_135 || recipe.time_120 || recipe.time_sheet || "";
};

const syncDeveloperTime = (stages, timeStr) => {
  if (!Array.isArray(stages) || !timeStr) return stages;
  const parsed = parseDuration(timeStr);
  if (!parsed) return stages;
  const { minutes, seconds } = parsed;
  const devKeys = ["developer", "firstDeveloper"];
  return stages.map((stage) =>
    devKeys.includes(stage.key)
      ? { ...stage, minutes, seconds }
      : stage
  );
};

const StagePreview = ({ stages }) => {
  const { t } = useTranslation();

  if (!stages || stages.length === 0) {
    return <div className="text-muted small">{t("recipeForm.noStages")}</div>;
  }
  return (
    <table className="table table-sm table-borderless mb-0 small">
      <tbody>
        {stages
          .filter((s) => s.enabled)
          .map((stage, idx) => {
            const m = stage.minutes || 0;
            const s = stage.seconds || 0;
            const time = formatStageTime(m, s);
            return (
              <tr key={stage.key || idx}>
                <td style={{ width: "30px" }} className="text-muted">
                  {idx + 1}.
                </td>
                <td>{getStageName(stage.key, stage.name)}</td>
                <td className="text-end fw-semibold text-primary">{time}</td>
              </tr>
            );
          })}
      </tbody>
    </table>
  );
};

const RecipeForm = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Список рецептов и его справочники должны перечитаться после сохранения.
  const invalidateLists = useInvalidateQueries();

  usePageTitle("recipes.title");

  const isEditing = Boolean(id);
  const from = location.state?.from;
  const returnUrl = from || (isEditing ? `/recipes/${id}` : "/devchart");
  const copyFrom = location.state?.copyFrom;
  const isDuplicating = Boolean(copyFrom);
  const hasSourcePreset = Boolean(copyFrom?.timer_preset);
  // Готовый расчёт из калькулятора push/pull: поля подставляем, но это новый
  // рецепт, а не копия — имя не помечаем «(копия)».
  const prefill = location.state?.prefill;

  const [recipe, setRecipe] = useState(() => {
    if (copyFrom) {
      return {
        name: copyFrom.name
          ? t("recipeForm.copySuffix", { name: copyFrom.name })
          : "",
        film_name: copyFrom.film_name || "",
        developer_name: copyFrom.developer_name || "",
        dilution: normalizeDilution(copyFrom.dilution) || "",
        iso: copyFrom.iso || "",
        shot_iso: copyFrom.shot_iso ?? "",
        push_stops: copyFrom.push_stops ?? "",
        process_type: copyFrom.process_type || "bw",
        time_135: copyFrom.time_135 ? formatDuration(copyFrom.time_135, copyFrom.time_135) : "",
        time_120: copyFrom.time_120 ? formatDuration(copyFrom.time_120, copyFrom.time_120) : "",
        time_sheet: copyFrom.time_sheet ? formatDuration(copyFrom.time_sheet, copyFrom.time_sheet) : "",
        temp_c: copyFrom.temp_c || "",
        notes: copyFrom.notes || "",
      };
    }
    if (prefill) {
      return {
        ...EMPTY_RECIPE,
        // Имя собираем из плёнки и проявителя — пользователь поправит, если надо.
        name: [prefill.film_name, prefill.developer_name]
          .filter(Boolean)
          .join(" · "),
        film_name: prefill.film_name || "",
        developer_name: prefill.developer_name || "",
        dilution: normalizeDilution(prefill.dilution) || "",
        time_135: prefill.time_135
          ? formatDuration(prefill.time_135, prefill.time_135)
          : "",
        shot_iso: prefill.shot_iso ?? "",
        push_stops: prefill.push_stops ?? "",
        notes: prefill.notes || "",
      };
    }
    return { ...EMPTY_RECIPE };
  });

  const [films, setFilms] = useState([]);
  const [developers, setDevelopers] = useState([]);
  const [isLoading, setIsLoading] = useState(isEditing);
  const [loadError, setLoadError] = useState(false);
  const [referencesError, setReferencesError] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Черновик рецепта не должен теряться при случайном закрытии вкладки или
  // уходе со страницы.
  const { isDirty, resetDirty, shouldBlock } = useFormDirty(recipe, {
    enabled: !isLoading,
  });
  useBeforeUnload(isDirty);

  const loadReferences = useCallback(async () => {
    try {
      setReferencesError(false);
      const [filmsRes, developersRes] = await Promise.all([
        api.get(`${KNOWLEDGE_API}suggestions/?kind=film`),
        api.get(`${KNOWLEDGE_API}suggestions/?kind=developer`),
      ]);
      setFilms(Array.isArray(filmsRes.data) ? filmsRes.data : []);
      setDevelopers(
        Array.isArray(developersRes.data) ? developersRes.data : []
      );
    } catch (error) {
      console.error("Ошибка загрузки справочников:", error);
      setReferencesError(true);
    }
  }, []);

  const loadRecipe = useCallback(async () => {
    try {
      setLoadError(false);
      const response = await api.get(`/recipes/${id}/`);
      setRecipe({
        ...response.data,
        time_135: response.data.time_135
          ? formatDuration(response.data.time_135, response.data.time_135)
          : "",
        time_120: response.data.time_120
          ? formatDuration(response.data.time_120, response.data.time_120)
          : "",
        time_sheet: response.data.time_sheet
          ? formatDuration(response.data.time_sheet, response.data.time_sheet)
          : "",
        dilution: normalizeDilution(response.data.dilution) || "",
        shot_iso: response.data.shot_iso ?? "",
        push_stops: response.data.push_stops ?? "",
      });
    } catch (error) {
      console.error("Ошибка загрузки рецепта:", error);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadReferences();
    if (isEditing) {
      loadRecipe();
    }
  }, [isEditing, loadReferences, loadRecipe]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setRecipe((prev) => ({ ...prev, [name]: value }));
    if (validationErrors[name]) {
      setValidationErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const handleTimeBlur = (e) => {
    const { name, value } = e.target;
    if (!value.trim()) return;
    setRecipe((prev) => ({
      ...prev,
      [name]: normalizeDurationInput(value),
    }));
  };

  const handleDilutionBlur = (e) => {
    setRecipe((prev) => ({
      ...prev,
      dilution: normalizeDilution(e.target.value),
    }));
  };

  const handleProcessTypeChange = (type) => {
    setRecipe((prev) => ({ ...prev, process_type: type }));
  };

  // Менялся ли тип процесса при дублировании?
  const processTypeChanged = useMemo(() => {
    if (!isDuplicating || !copyFrom) return false;
    return copyFrom.process_type !== recipe.process_type;
  }, [isDuplicating, copyFrom, recipe.process_type]);

  const buildStages = useMemo(() => {
    if (isEditing) return [];

    const time = getTimeForStages(recipe);

    // Дублирование с пресетом и без смены типа — берём этапы источника
    if (isDuplicating && hasSourcePreset && !processTypeChanged) {
      return syncDeveloperTime(copyFrom.timer_preset.stages, time);
    }

    // Иначе строим с нуля из типа + времени
    if (!time) return [];
    return buildStagesFromPreset(recipe.process_type, time);
  }, [isEditing, isDuplicating, hasSourcePreset, copyFrom, recipe, processTypeChanged]);

  const buildPresetForSubmit = () => {
    if (isEditing) return null;
    if (!buildStages || buildStages.length === 0) return null;

    // Если копируем из источника без смены типа — сохраняем настройки как было
    if (isDuplicating && hasSourcePreset && !processTypeChanged) {
      return {
        name: recipe.name,
        process_type: copyFrom.timer_preset.process_type,
        stages: buildStages,
        auto_advance: copyFrom.timer_preset.auto_advance,
        advance_delay: copyFrom.timer_preset.advance_delay,
      };
    }

    return {
      name: recipe.name,
      process_type: recipe.process_type,
      stages: buildStages,
      auto_advance: false,
      advance_delay: 5,
    };
  };

  const validate = () => {
    const errs = {};
    if (!recipe.name.trim()) errs.name = t("recipeForm.errors.nameRequired");
    if (!recipe.film_name.trim())
      errs.film_name = t("recipeForm.errors.filmRequired");
    if (!recipe.developer_name.trim())
      errs.developer_name = t("recipeForm.errors.developerRequired");
    setValidationErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error(t("recipeForm.errors.fillRequired"));
      return false;
    }
    return true;
  };

  const preparePayload = () => {
    // Явно перечисляем поля, чтобы не отправить лишнее из GET (id, timer_preset, created_at)
    const dataToSend = {
      name: recipe.name,
      film_name: recipe.film_name,
      developer_name: recipe.developer_name,
      dilution: recipe.dilution,
      iso: recipe.iso,
      shot_iso: recipe.shot_iso ? parseInt(recipe.shot_iso, 10) : null,
      push_stops:
        recipe.push_stops === "" ||
        recipe.push_stops === null ||
        recipe.push_stops === undefined
          ? null
          : parseInt(recipe.push_stops, 10),
      process_type: recipe.process_type,
      time_135: recipe.time_135,
      time_120: recipe.time_120,
      time_sheet: recipe.time_sheet,
      temp_c: recipe.temp_c ? parseInt(recipe.temp_c) : null,
      notes: recipe.notes,
    };

    // При редактировании пресет не трогаем
    if (!isEditing) {
      const presetData = buildPresetForSubmit();
      if (presetData) {
        dataToSend.timer_preset = presetData;
      }
    }

    return dataToSend;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const dataToSend = preparePayload();
      if (isEditing) {
        await api.put(`/recipes/${id}/`, dataToSend);
        toast.success(t("recipeForm.messages.updated"));
        invalidateLists(queryKeys.recipes);
        resetDirty();
        navigate(returnUrl);
      } else {
        const response = await api.post("/recipes/", dataToSend);
        toast.success(
          isDuplicating
            ? t("recipeForm.messages.copyCreated")
            : t("recipeForm.messages.created")
        );
        invalidateLists(queryKeys.recipes);
        resetDirty();
        navigate(`/recipes/${response.data.id}`, { state: { from: returnUrl } });
      }
    } catch (error) {
      console.error("Ошибка сохранения:", error);
      if (error.response?.status === 400) {
        setValidationErrors(error.response.data);
        toast.error(t("recipeForm.errors.fixErrors"));
      } else {
        toast.error(t("recipeForm.errors.saveError"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveAndEditStages = async () => {
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const dataToSend = preparePayload();
      if (isEditing) {
        await api.put(`/recipes/${id}/`, dataToSend);
        invalidateLists(queryKeys.recipes);
        resetDirty();
        const recipeResp = await api.get(`/recipes/${id}/`);
        const preset = recipeResp.data.timer_preset;
        if (preset) {
          navigate("/timer-setup", {
            state: {
              editPresetId: preset.id,
              recipeName: recipeResp.data.name,
              fromRecipeId: recipeResp.data.id,
              stages: preset.stages,
              processType: preset.process_type,
              autoAdvance: preset.auto_advance,
              advanceDelay: preset.advance_delay,
              from: returnUrl,
            },
          });
        } else {
          navigate(`/recipes/${id}`, { state: { from: returnUrl } });
        }
      } else {
        const response = await api.post("/recipes/", dataToSend);
        invalidateLists(queryKeys.recipes);
        resetDirty();
        const newRecipe = response.data;
        const preset = newRecipe.timer_preset;
        if (preset) {
          navigate("/timer-setup", {
            state: {
              editPresetId: preset.id,
              recipeName: newRecipe.name,
              fromRecipeId: newRecipe.id,
              stages: preset.stages,
              processType: preset.process_type,
              autoAdvance: preset.auto_advance,
              advanceDelay: preset.advance_delay,
              from: returnUrl,
            },
          });
        } else {
          navigate(`/recipes/${newRecipe.id}`, { state: { from: returnUrl } });
        }
      }
    } catch (error) {
      console.error("Ошибка сохранения:", error);
      if (error.response?.status === 400) {
        setValidationErrors(error.response.data);
        toast.error(t("recipeForm.errors.fixErrors"));
      } else {
        toast.error(t("recipeForm.errors.saveError"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const getTitle = () => {
    if (isEditing) return t("recipeForm.titles.edit");
    if (isDuplicating) return t("recipeForm.titles.copy");
    return t("recipeForm.titles.create");
  };

  if (isLoading) {
    return <Loader />;
  }

  if (loadError) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("recipeForm.unavailable.recipeTitle")}
          message={t("recipeForm.unavailable.recipeMessage")}
          onRetry={loadRecipe}
        />
      </div>
    );
  }

  const timeForStages = getTimeForStages(recipe);
  const canEditStages = isEditing || buildStages.length > 0;

  return (
    <div className="container mt-4">
      {referencesError && (
        <DataUnavailable
          compact
          className="mb-4"
          title={t("recipeForm.unavailable.refsTitle")}
          message={t("recipeForm.unavailable.refsMessage")}
          onRetry={loadReferences}
        />
      )}

      <div className="d-flex align-items-center gap-2 mb-4">
        {isDuplicating && <BiDuplicate className="text-info" size="1.5em" />}
        <h2 className="mb-0">{getTitle()}</h2>
      </div>

      {isDuplicating && (
        <div className="alert alert-info d-flex align-items-start mb-4">
          <BiInfoCircle className="me-2 mt-1 flex-shrink-0" />
          <div>
            <strong>
              {t("recipeForm.copyBanner.title", { name: copyFrom.name })}
            </strong>
            <div className="small">{t("recipeForm.copyBanner.text")}</div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* === Основная информация === */}
        <div className="card mb-4">
          <div className="card-header">
            <h5 className="mb-0">
              <BiInfoCircle className="me-2" />
              {t("recipeForm.main.title")}
            </h5>
          </div>
          <div className="card-body">
            <div className="row g-3">
              <div className="col-12">
                <label className="form-label">
                  {t("recipeForm.main.name")}{" "}
                  <span className="text-danger">*</span>
                </label>
                <input
                  type="text"
                  className={`form-control ${
                    validationErrors.name ? "is-invalid" : ""
                  }`}
                  name="name"
                  value={recipe.name}
                  onChange={handleChange}
                  placeholder={t("recipeForm.main.namePlaceholder")}
                  required
                />
                {validationErrors.name && (
                  <div className="invalid-feedback">{validationErrors.name}</div>
                )}
                <div className="form-text">
                  {t("recipeForm.main.nameHint")}
                </div>
              </div>

              <div className="col-md-6">
                <label className="form-label">
                  {t("recipeForm.main.film")}{" "}
                  <span className="text-danger">*</span>
                </label>
                <input
                  list="films-list"
                  className={`form-control ${
                    validationErrors.film_name ? "is-invalid" : ""
                  }`}
                  name="film_name"
                  value={recipe.film_name}
                  onChange={handleChange}
                  placeholder={t("recipeForm.main.filmPlaceholder")}
                  required
                />
                <datalist id="films-list">
                  {films.map((film) => (
                    <option key={film} value={film} />
                  ))}
                </datalist>
                {validationErrors.film_name && (
                  <div className="invalid-feedback">
                    {validationErrors.film_name}
                  </div>
                )}
              </div>

              <div className="col-md-6">
                <label className="form-label">
                  {t("recipeForm.main.developer")}{" "}
                  <span className="text-danger">*</span>
                </label>
                <input
                  list="developers-list"
                  className={`form-control ${
                    validationErrors.developer_name ? "is-invalid" : ""
                  }`}
                  name="developer_name"
                  value={recipe.developer_name}
                  onChange={handleChange}
                  placeholder={t("recipeForm.main.filmPlaceholder")}
                  required
                />
                <datalist id="developers-list">
                  {developers.map((developer) => (
                    <option key={developer} value={developer} />
                  ))}
                </datalist>
                {validationErrors.developer_name && (
                  <div className="invalid-feedback">
                    {validationErrors.developer_name}
                  </div>
                )}
              </div>

              <div className="col-md-6">
                <label className="form-label">{t("recipeForm.main.dilution")}</label>
                <input
                  type="text"
                  className="form-control"
                  name="dilution"
                  value={recipe.dilution}
                  onChange={handleChange}
                  onBlur={handleDilutionBlur}
                  placeholder="1+1"
                />
                <div className="form-text">
                  <Trans
                    i18nKey="recipeForm.main.dilutionHint"
                    components={{ code: <code /> }}
                  />
                </div>
              </div>

              <div className="col-md-6">
                <label className="form-label">{t("recipeForm.main.iso")}</label>
                <input
                  type="text"
                  className="form-control"
                  name="iso"
                  value={recipe.iso}
                  onChange={handleChange}
                  placeholder="400"
                />
                <div className="form-text">
                  {t("recipeForm.main.isoHint")}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* === Тип процесса === */}
        <div className="card mb-4">
          <div className="card-header">
            <h5 className="mb-0">{t("recipeForm.process.title")}</h5>
          </div>
          <div className="card-body">
            <div className="d-flex flex-wrap gap-2">
              {Object.entries(processPresets).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  disabled={isEditing}
                  className={`btn ${
                    recipe.process_type === key
                      ? "btn-primary"
                      : "btn-outline-primary"
                  }`}
                  onClick={() => handleProcessTypeChange(key)}
                  title={
                    isEditing ? t("recipeForm.process.lockedTitle") : ""
                  }
                >
                  {PROCESS_TYPE_LABELS[key]
                    ? getProcessTypeLabel(t, key)
                    : preset.name}
                </button>
              ))}
            </div>
            {isEditing ? (
              <div className="form-text mt-2">
                <strong>{t("recipeForm.process.lockedStrong")}</strong>
                {t("recipeForm.process.lockedText")}
              </div>
            ) : (
              <div className="form-text mt-2">
                {t("recipeForm.process.hint")}
              </div>
            )}
          </div>
        </div>

        {/* === Условия проявки === */}
        <div className="card mb-4" id="recipe-conditions">
          <div className="card-header">
            <h5 className="mb-0">
              <BiTime className="me-2" />
              {t("recipeForm.conditions.title")}
            </h5>
          </div>
          <div className="card-body">
            <div className="row g-3">
              <div className="col-12 col-md-3">
                <label className="form-label">{t("recipeForm.conditions.temperature")}</label>
                <input
                  type="number"
                  className="form-control"
                  name="temp_c"
                  value={recipe.temp_c}
                  onChange={handleChange}
                  placeholder="20"
                  min="1"
                  max="60"
                  step="0.5"
                />
                <div className="form-text">
                  {t("recipeForm.conditions.temperatureHint")}
                </div>
              </div>

              <div className="col-12 col-md-3">
                <label className="form-label">{t("recipeForm.conditions.time135")}</label>
                <input
                  type="text"
                  className="form-control"
                  name="time_135"
                  value={recipe.time_135}
                  onChange={handleChange}
                  onBlur={handleTimeBlur}
                  placeholder="6:45"
                />
              </div>

              <div className="col-12 col-md-3">
                <label className="form-label">{t("recipeForm.conditions.time120")}</label>
                <input
                  type="text"
                  className="form-control"
                  name="time_120"
                  value={recipe.time_120}
                  onChange={handleChange}
                  onBlur={handleTimeBlur}
                  placeholder="7:30"
                />
              </div>

              <div className="col-12 col-md-3">
                <label className="form-label">{t("recipeForm.conditions.timeSheet")}</label>
                <input
                  type="text"
                  className="form-control"
                  name="time_sheet"
                  value={recipe.time_sheet}
                  onChange={handleChange}
                  onBlur={handleTimeBlur}
                  placeholder="6:45"
                />
              </div>

              <div className="col-12 col-md-3">
                <label className="form-label">{t("recipeForm.conditions.shotIso")}</label>
                <input
                  type="number"
                  className="form-control"
                  name="shot_iso"
                  value={recipe.shot_iso}
                  onChange={handleChange}
                  placeholder="1600"
                  min="1"
                  step="1"
                />
                <div className="form-text">
                  {t("recipeForm.conditions.shotIsoHint")}
                </div>
              </div>

              <div className="col-12 col-md-3">
                <label className="form-label">{t("recipeForm.conditions.pushStops")}</label>
                <input
                  type="number"
                  className="form-control"
                  name="push_stops"
                  value={recipe.push_stops}
                  onChange={handleChange}
                  placeholder="+2"
                  min="-5"
                  max="5"
                  step="1"
                />
                <div className="form-text">
                  {t("recipeForm.conditions.pushStopsHint")}
                </div>
              </div>

              <div className="col-12">
                <div className="form-text mt-1">
                  <Trans
                    i18nKey="recipeForm.conditions.timeHint"
                    components={{ code: <code /> }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* === Заметки === */}
        <div className="card mb-4">
          <div className="card-header">
            <h5 className="mb-0">
              <BiNote className="me-2" />
              {t("recipeForm.notes.title")}
            </h5>
          </div>
          <div className="card-body">
            <textarea
              className="form-control"
              name="notes"
              value={recipe.notes}
              onChange={handleChange}
              rows="4"
              placeholder={t("recipeForm.notes.placeholder")}
            />
          </div>
        </div>

        {/* === Превью этапов таймера === */}
        {!isEditing && (
          <div className="card mb-4" id="recipe-stages-preview">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h5 className="mb-0">
                <BiTime className="me-2" />
                {t("recipeForm.preview.title")}
              </h5>
              {canEditStages && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary"
                  onClick={handleSaveAndEditStages}
                  disabled={isSubmitting}
                >
                  <BiEdit className="me-1" />
                  {t("recipeForm.preview.configure")}
                </button>
              )}
            </div>
            <div className="card-body">
              {buildStages.length > 0 ? (
                <>
                  <div className="small text-muted mb-2">
                    {isDuplicating && hasSourcePreset && !processTypeChanged ? (
                      <>
                        {t("recipeForm.preview.copied", {
                          name: copyFrom.name,
                        })}
                        {timeForStages !==
                          formatDuration(
                            copyFrom.time_135 || copyFrom.time_120 || copyFrom.time_sheet,
                            ""
                          ) && t("recipeForm.preview.timeSynced")}
                      </>
                    ) : processTypeChanged ? (
                      <>
                        {t("recipeForm.preview.rebuilt", {
                          type: getProcessTypeLabel(t, recipe.process_type),
                        })}
                      </>
                    ) : (
                      <>
                        {t("recipeForm.preview.generated", {
                          type: getProcessTypeLabel(t, recipe.process_type),
                          format: recipe.time_135
                            ? t("recipeForm.conditions.time135")
                            : recipe.time_120
                            ? "120"
                            : t("recipeForm.preview.formatSheet"),
                        })}
                      </>
                    )}
                  </div>
                  <StagePreview stages={buildStages} />
                  <div className="form-text mt-2">
                    {t("recipeForm.preview.editHint")}
                  </div>
                </>
              ) : (
                <div className="alert alert-warning mb-0">
                  <strong>{t("recipeForm.preview.emptyStrong")}</strong>
                  {t("recipeForm.preview.emptyText")}
                </div>
              )}
            </div>
          </div>
        )}

        {isEditing && (
          <div className="alert alert-secondary mb-4 small">
            {t("recipeForm.preview.editingNote")}
          </div>
        )}

        <div className="d-flex justify-content-between mb-4">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => navigate(returnUrl)}
          >
            <BiArrowBack className="me-1" /> {t("recipeForm.buttons.back")}
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            <BiSave className="me-1" />
            {isSubmitting
              ? t("recipeForm.buttons.saving")
              : isEditing
              ? t("recipeForm.buttons.save")
              : isDuplicating
              ? t("recipeForm.buttons.createCopy")
              : t("recipeForm.buttons.create")}
          </button>
        </div>
      </form>

      <UnsavedChangesGuard shouldBlock={shouldBlock} />
      <ScrollToTopButton />
    </div>
  );
};

export default RecipeForm;