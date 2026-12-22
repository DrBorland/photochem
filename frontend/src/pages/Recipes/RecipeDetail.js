// frontend\src\pages\RecipeDetail.js
import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import {
  BiArrowBack,
  BiEdit,
  BiTrash,
  BiPlay,
  BiTime,
  BiNote,
  BiInfoCircle,
  BiCamera,
  BiPlus,
  BiCopy,
} from "react-icons/bi";
import api from "../../api/api";
import { toast } from "react-toastify";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import ConfirmModal from "../../components/ConfirmModal";
import KnowledgeLink from "../../components/KnowledgeLink";
import { KnowledgeIndexProvider } from "../../components/KnowledgeIndex";
import TimerStagesView from "../../components/TimerStagesView";
import { getFormatOptions, openTimerWithFormat } from "../../utils/recipeUtils";
import { formatDuration } from "../../utils/timeUtils";
import { formatDilution } from "../../utils/dilutionUtils";
import { formatPushStops } from "../../utils/pushPullUtils";
import { getProcessTypeLabel } from "../../utils/timerConstants";
import { useTranslation } from "react-i18next";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useInvalidateQueries } from "../../hooks/useInvalidateQueries";
import { queryKeys } from "../../queryClient";

const RecipeDetail = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Откуда пришли — туда и возвращаемся: список может быть отфильтрован.
  const backTo = location.state?.from || "/devchart";
  // Удаление рецепта или пресета делает список рецептов устаревшим.
  const invalidateLists = useInvalidateQueries();

  usePageTitle("recipes.title");

  const [recipe, setRecipe] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showDeletePresetConfirm, setShowDeletePresetConfirm] = useState(false);
  const [formatModal, setFormatModal] = useState(null);

  const loadRecipe = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(false);
      const response = await api.get(`/recipes/${id}/`);
      setRecipe(response.data);
    } catch (error) {
      console.error("Ошибка загрузки рецепта:", error);
      if (error.response?.status === 401) {
        navigate("/login");
      } else if (error.response?.status === 404) {
        toast.error(t("recipeDetail.notFound"));
        navigate(backTo);
      } else {
        setLoadError(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [backTo, id, navigate, t]);

  useEffect(() => {
    loadRecipe();
  }, [loadRecipe]);

  const handleDelete = async () => {
    try {
      await api.delete(`/recipes/${id}/`);
      toast.success(t("recipeDetail.deleted"));
      invalidateLists(queryKeys.recipes);
      navigate(backTo);
    } catch (error) {
      console.error("Ошибка удаления:", error);
      toast.error(t("recipeDetail.deleteError"));
    }
  };

  const handleDeletePreset = async () => {
    if (!recipe.timer_preset) return;
    try {
      await api.delete(`/timer-presets/${recipe.timer_preset.id}/`);
      setRecipe((prev) => ({ ...prev, timer_preset: null }));
      // В списке у рецепта пропадёт отметка «настроен таймер».
      invalidateLists(queryKeys.recipes);
      setShowDeletePresetConfirm(false);
      toast.success(t("recipeDetail.presetDeleted"));
    } catch (error) {
      console.error("Ошибка удаления пресета:", error);
      toast.error(t("recipeDetail.presetDeleteError"));
    }
  };

  const handleCopy = () => {
    if (!recipe) return;
    const text = [
      recipe.name,
      t("recipeDetail.copyLines.film", { value: recipe.film_name }),
      t("recipeDetail.copyLines.developer", {
        value: `${recipe.developer_name}${
          recipe.dilution
            ? ` (${formatDilution(recipe.dilution, recipe.dilution)})`
            : ""
        }`,
      }),
      recipe.iso ? `ISO: ${recipe.iso}` : null,
      recipe.time_135
        ? t("recipeDetail.copyLines.time135", {
            value: formatDuration(recipe.time_135, recipe.time_135),
          })
        : null,
      recipe.time_120
        ? t("recipeDetail.copyLines.time120", {
            value: formatDuration(recipe.time_120, recipe.time_120),
          })
        : null,
      recipe.time_sheet
        ? t("recipeDetail.copyLines.timeSheet", {
            value: formatDuration(recipe.time_sheet, recipe.time_sheet),
          })
        : null,
      recipe.temp_c
        ? t("recipeDetail.copyLines.temperature", { value: recipe.temp_c })
        : null,
      recipe.notes ? `\n${recipe.notes}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    navigator.clipboard.writeText(text);
    toast.success(t("recipeDetail.copied"));
  };

  const handleRunTimer = () => {
    if (!recipe.timer_preset) {
      toast.error(t("recipeDetail.noTimerSettings"));
      return;
    }

    const { formats, isUniversal, hasAnyTime } = getFormatOptions(recipe);

    if (!hasAnyTime) {
      toast.error(t("recipeDetail.noDevTime"));
      return;
    }

    if (isUniversal || formats.length === 1) {
      openTimerWithFormat(navigate, recipe, formats[0]);
    } else {
      setFormatModal({ formats });
    }
  };

  const handleEditPreset = () => {
    if (recipe.timer_preset) {
      navigate("/timer-setup", {
        state: {
          editPresetId: recipe.timer_preset.id,
          recipeName: recipe.name,
          fromRecipeId: recipe.id,
          stages: recipe.timer_preset.stages,
          processType: recipe.timer_preset.process_type,
          autoAdvance: recipe.timer_preset.auto_advance,
          advanceDelay: recipe.timer_preset.advance_delay,
        },
      });
    } else {
      navigate("/timer-setup", {
        state: {
          createForRecipeId: recipe.id,
          recipeName: recipe.name,
          processType: recipe.process_type,
        },
      });
    }
  };

  if (isLoading) return <Loader />;

  if (loadError) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("recipeDetail.unavailableTitle")}
          message={t("recipeDetail.unavailableMessage")}
          onRetry={loadRecipe}
        />
      </div>
    );
  }

  if (!recipe) return null;

  const { formats, isUniversal, hasAnyTime } = getFormatOptions(recipe);
  const preset = recipe.timer_preset;
  const hasPreset = Boolean(preset);

  return (
    <KnowledgeIndexProvider kinds={["film", "developer"]}>
    <div className="container mt-4">
      {/* Шапка */}
      <div className="mb-4">
        <button
          className="btn btn-sm btn-outline-secondary mb-3"
          onClick={() => navigate(backTo)}
        >
          <BiArrowBack className="me-1" /> {t("recipeDetail.backToList")}
        </button>

        <h2 className="mb-3">
          {recipe.name}
          {recipe.push_stops ? (
            <span
              className={`badge ms-2 ${
                recipe.push_stops > 0 ? "badge-soft-warning" : "badge-soft-info"
              }`}
              title={t("recipeDetail.pushTitle", {
                stops: formatPushStops(recipe.push_stops),
                ei: recipe.shot_iso || "—",
              })}
            >
              {t(
                recipe.push_stops > 0 ? "recipes.pushBadge" : "recipes.pullBadge",
                { stops: formatPushStops(recipe.push_stops) }
              )}
            </span>
          ) : null}
        </h2>

        <div className="recipe-actions">
          <button
            className="btn btn-success"
            onClick={handleRunTimer}
            disabled={!hasPreset || !hasAnyTime}
            title={
              !hasPreset
                ? t("recipeDetail.noTimerStages")
                : !hasAnyTime
                ? t("recipeDetail.specifyDevTime")
                : t("recipeDetail.openInTimer")
            }
          >
            <BiPlay className="me-1" /> {t("recipeDetail.toTimer")}
          </button>
          <Link
            to={`/recipes/edit/${recipe.id}`}
            state={{ from: `/recipes/${recipe.id}` }}
            className="btn btn-outline-primary"
          >
            <BiEdit className="me-1" /> {t("recipeDetail.edit")}
          </Link>
          <button
            className="btn btn-outline-info"
            onClick={handleCopy}
            title={t("recipeDetail.copyTitle")}
          >
            <BiCopy className="me-1" />
            <span className="d-none d-sm-inline">{t("recipeDetail.toClipboard")}</span>
            <span className="d-sm-none">{t("recipeDetail.copyShort")}</span>
          </button>
          <button
            className="btn btn-outline-danger"
            onClick={() => setShowDeleteConfirm(true)}
            title={t("recipeDetail.deleteTitle")}
          >
            <BiTrash />
          </button>
        </div>
      </div>

      {/* Метаданные */}
      <div className="card mb-4">
        <div className="card-header">
          <h5 className="mb-0">
            <BiInfoCircle className="me-2" />
            {t("recipeDetail.metadata")}
          </h5>
        </div>
        <div className="card-body">
          <div className="row g-3">
            <div className="col-6 col-md-4">
              <div className="text-muted small">{t("recipeDetail.film")}</div>
              <div className="fw-semibold">
                {recipe.film_name ? (
                  <KnowledgeLink kind="film" name={recipe.film_name} />
                ) : (
                  "—"
                )}
              </div>
            </div>
            <div className="col-6 col-md-4">
              <div className="text-muted small">{t("recipeDetail.developer")}</div>
              <div className="fw-semibold">
                {recipe.developer_name ? (
                  <KnowledgeLink
                    kind="developer"
                    name={recipe.developer_name}
                  />
                ) : (
                  "—"
                )}
                {recipe.dilution && (
                  <span className="text-muted"> ({formatDilution(recipe.dilution, recipe.dilution)})</span>
                )}
              </div>
            </div>
            <div className="col-6 col-md-2">
              <div className="text-muted small">ISO</div>
              <div className="fw-semibold">{recipe.iso || "—"}</div>
            </div>
            <div className="col-6 col-md-2">
              <div className="text-muted small">{t("recipeDetail.temperature")}</div>
              <div className="fw-semibold">
                {recipe.temp_c || 20}°C
                {!recipe.temp_c && (
                  <span className="text-muted small"> {t("recipeDetail.default")}</span>
                )}
              </div>
            </div>
            <div className="col-12 col-md-4">
              <div className="text-muted small">{t("recipeDetail.processType")}</div>
              <div>
                <span className="badge badge-soft-primary">
                  {getProcessTypeLabel(t, recipe.process_type)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Времена проявки */}
      <div className="card mb-4">
        <div className="card-header">
          <h5 className="mb-0">
            <BiTime className="me-2" />
            {t("recipeDetail.devTimes")}
          </h5>
        </div>
        <div className="card-body">
          {!hasAnyTime ? (
            <div className="alert alert-warning mb-0">
              {t("recipeDetail.noDevTimes")}
            </div>
          ) : isUniversal ? (
            <div>
              <div className="fs-4 fw-bold text-primary">
                {formatDuration(formats[0].time, formats[0].time)}
              </div>
              <div className="text-muted small">
                {t("recipeDetail.universal")}
              </div>
            </div>
          ) : (
            <table className="table table-sm mb-0">
              <tbody>
                {formats.map((f) => (
                  <tr key={f.key}>
                    <td className="text-muted">{t(f.labelKey)}</td>
                    <td className="fw-semibold">{formatDuration(f.time, f.time)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Этапы таймера */}
      <div className="card mb-4">
        <div className="card-header">
          <div className="d-flex align-items-center justify-content-between mb-2 flex-wrap gap-2">
            <h5 className="mb-0">
              <BiTime className="me-2" />
              {t("recipeDetail.timerStages")}
            </h5>
            {hasPreset && (
              <span className="badge badge-soft-success">{t("recipeDetail.configured")}</span>
            )}
          </div>
          <div className="d-flex flex-wrap gap-2">
            {hasPreset ? (
              <>
                <button
                  className="btn btn-sm btn-outline-primary flex-fill flex-sm-grow-0"
                  onClick={handleEditPreset}
                >
                  <BiEdit className="me-1" />
                  {t("recipeDetail.edit")}
                </button>
                <button
                  className="btn btn-sm btn-outline-danger"
                  onClick={() => setShowDeletePresetConfirm(true)}
                  title={t("recipeDetail.deletePresetTitle")}
                >
                  <BiTrash />
                </button>
              </>
            ) : (
              <button
                className="btn btn-sm btn-primary w-100 w-sm-auto"
                onClick={handleEditPreset}
              >
                <BiPlus className="me-1" /> {t("recipeDetail.createStages")}
              </button>
            )}
          </div>
        </div>
        <div className="card-body">
          {!hasPreset ? (
            <div className="alert alert-secondary mb-0">
              {t("recipeDetail.noStagesText")}
            </div>
          ) : (
            <TimerStagesView
              stages={preset.stages}
              autoAdvance={preset.auto_advance}
              advanceDelay={preset.advance_delay}
            />
          )}
        </div>
      </div>

      {/* Заметки */}
      {recipe.notes && (
        <div className="card mb-4">
          <div className="card-header">
            <h5 className="mb-0">
              <BiNote className="me-2" />
              {t("recipeDetail.notes")}
            </h5>
          </div>
          <div className="card-body">
            <p className="mb-0" style={{ whiteSpace: "pre-wrap" }}>
              {recipe.notes}
            </p>
          </div>
        </div>
      )}

      <ScrollToTopButton />

      {/* Модалка выбора формата */}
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
                  {t("recipes.formatModal.text", { name: recipe.name })}
                </p>
                <div className="d-grid gap-2">
                {formatModal.formats.map((f) => (
                  <button
                    key={f.key}
                    className="btn btn-outline-primary w-100 text-start py-3"
                    onClick={() => {
                      setFormatModal(null);
                      openTimerWithFormat(navigate, recipe, f);
                    }}
                  >
                    <div className="d-flex align-items-center justify-content-between gap-3">
                      <span className="d-flex align-items-center">
                        <BiCamera className="me-2 flex-shrink-0" size="1.2em" />
                        <span className="fw-semibold">{t(f.labelKey)}</span>
                      </span>
                      <span className="badge badge-soft-primary fs-6 flex-shrink-0">{formatDuration(f.time, f.time)}</span>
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
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        title={t("recipeDetail.confirmDelete.title")}
        message={t("recipeDetail.confirmDelete.message")}
        confirmText={t("recipeDetail.confirmDelete.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />

      <ConfirmModal
        isOpen={showDeletePresetConfirm}
        onClose={() => setShowDeletePresetConfirm(false)}
        onConfirm={handleDeletePreset}
        title={t("recipeDetail.confirmDeletePreset.title")}
        message={t("recipeDetail.confirmDeletePreset.message")}
        confirmText={t("recipeDetail.confirmDeletePreset.confirm")}
        cancelText={t("actions.cancel")}
        type="delete"
      />
    </div>
    </KnowledgeIndexProvider>
  );
};

export default RecipeDetail;