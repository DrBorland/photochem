// frontend/src/pages/Knowledge/ReferenceForm.js
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
  BiArrowBack,
  BiBuilding,
  BiFilm,
  BiInfoCircle,
  BiNote,
  BiSave,
  BiSolidFlask,
} from "react-icons/bi";

import api from "../../api/api";
import { KNOWLEDGE_API } from "../../constants";
import { useInvalidateQueries } from "../../hooks/useInvalidateQueries";
import { useBeforeUnload, useFormDirty } from "../../hooks/useUnsavedChanges";
import { queryKeys } from "../../queryClient";
import UnsavedChangesGuard from "../../components/UnsavedChangesGuard";
import { usePageTitle } from "../../hooks/usePageTitle";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import FormSection from "../../components/FormSection";
import MarkdownNote from "../../components/MarkdownNote";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import TagsInput from "../../components/TagsInput";

const normalize = (value) =>
  String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

const emptyForm = (kind) => ({
  name: "",
  notes: "",
  rating: "",
  tags: "",
  ...(kind === "film" ? { iso: "", color_type: "", film_type: "" } : {}),
  ...(kind === "lab" ? { address: "", url: "" } : {}),
});

const splitTags = (value) =>
  String(value || "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

const ReferenceForm = ({ kind = "developer" }) => {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const invalidateLists = useInvalidateQueries();
  const plural =
    kind === "film" ? "films" : kind === "lab" ? "labs" : "developers";
  const listPath = `/knowledge/${plural}`;
  const listSearch = location.state?.listSearch || "";
  const returnUrl = listSearch ? `${listPath}?${listSearch}` : listPath;
  const backTo = location.state?.returnToDetail || returnUrl;
  const detailState = {
    listSearch,
    ...(location.state?.from ? { from: location.state.from } : {}),
  };

  usePageTitle(`knowledge.tabs.${kind}`);

  const initialNameFromQuery = (searchParams.get("name") || "").trim();
  const [form, setForm] = useState(() => ({
    ...emptyForm(kind),
    name: id ? "" : initialNameFromQuery,
  }));
  const [initialName, setInitialName] = useState(id ? "" : initialNameFromQuery);
  const [isLoading, setIsLoading] = useState(Boolean(id));
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [affectedCount, setAffectedCount] = useState(0);
  const [applyToRename, setApplyToRename] = useState(true);
  const [prefillHint, setPrefillHint] = useState(false);

  const { isDirty, resetDirty, shouldBlock } = useFormDirty(form, {
    enabled: !isLoading,
  });
  useBeforeUnload(isDirty);

  const loadCard = useCallback(async () => {
    try {
      setIsLoading(true);
      const { data } = await api.get(`${KNOWLEDGE_API}${plural}/${id}/`);
      setForm({
        ...emptyForm(kind),
        ...data,
        rating: data.rating ?? "",
        tags: (data.tags || []).join(", "),
      });
      setInitialName(data.name || "");
    } catch (error) {
      console.error("Ошибка загрузки карточки:", error);
      if (error.response?.status === 404) {
        toast.error(t("knowledge.form.messages.notFound"));
        navigate(listPath, { replace: true });
      } else {
        setLoadError(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [id, kind, listPath, navigate, plural, t]);

  useEffect(() => {
    if (id) loadCard();
  }, [id, loadCard]);

  useEffect(() => {
    if (id || kind !== "film" || !initialNameFromQuery) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get(`${KNOWLEDGE_API}overview/?kind=film`);
        const row = (data?.rows || []).find(
          (item) => item.name_key === normalize(initialNameFromQuery)
        );
        const stock = row?.stock;
        if (!cancelled && stock) {
          setForm((prev) => ({
            ...prev,
            iso: stock.iso ?? prev.iso,
            color_type: stock.color_type || prev.color_type,
            film_type: stock.film_type || prev.film_type,
          }));
          if (stock.iso || stock.color_type || stock.film_type) {
            setPrefillHint(true);
          }
        }
      } catch (error) {
        console.warn("Не удалось загрузить предзаполнение:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, kind, initialNameFromQuery]);

  useEffect(() => {
    const nextName = (form.name || "").trim();
    if (!initialName || !nextName || nextName === initialName) {
      setAffectedCount(0);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.post(`${KNOWLEDGE_API}rename/`, {
          field: kind,
          from: initialName,
          to: nextName,
          dry_run: true,
        });
        if (!cancelled) setAffectedCount(data?.matched || 0);
      } catch (error) {
        if (!cancelled) setAffectedCount(0);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.name, initialName, kind]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (validationErrors[name]) {
      setValidationErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmedName = (form.name || "").trim();
    if (!trimmedName) {
      setValidationErrors({ name: t("knowledge.form.nameRequired") });
      return;
    }

    const payload = {
      name: trimmedName,
      notes: form.notes || "",
      rating:
        form.rating === "" || form.rating === null
          ? null
          : Number(form.rating),
      tags: splitTags(form.tags),
    };
    if (kind === "lab") {
      payload.address = (form.address || "").trim();
      payload.url = (form.url || "").trim();
    }
    if (kind === "film") {
      payload.iso =
        form.iso === "" || form.iso === null ? null : Number(form.iso);
      payload.color_type = form.color_type || "";
      payload.film_type = form.film_type || "";
    }

    setIsSaving(true);
    let savedId = id;
    try {
      const response = id
        ? await api.put(`${KNOWLEDGE_API}${plural}/${id}/`, payload)
        : await api.post(`${KNOWLEDGE_API}${plural}/`, payload);
      savedId = id || response?.data?.id;

      // Карточка уже сохранена — список должен перечитаться при возврате,
      // иначе из-за staleTime покажется старая версия из кэша.
      invalidateLists(queryKeys.knowledge);

      if (initialName && trimmedName !== initialName && applyToRename) {
        try {
          const { data } = await api.post(`${KNOWLEDGE_API}rename/`, {
            field: kind,
            from: initialName,
            to: trimmedName,
          });
          // Переименование могло затронуть сканы, рецепты, запасы или химию.
          if (kind === "film") {
            invalidateLists(
              queryKeys.films,
              queryKeys.scans,
              queryKeys.recipes
            );
          } else {
            invalidateLists(
              queryKeys.scans,
              queryKeys.recipes,
              queryKeys.chemicals
            );
          }
          if (data?.updated > 0) {
            toast.success(
              t("knowledge.form.messages.renamedRelated", {
                count: data.updated,
              })
            );
          } else {
            toast.success(t("knowledge.form.messages.updated"));
          }
        } catch (renameError) {
          console.error("Ошибка переименования связанных записей:", renameError);
          toast.error(t("knowledge.form.messages.renameRelatedError"));
          if (!id) {
            resetDirty();
            navigate(savedId ? `${listPath}/${savedId}` : backTo, {
              replace: true,
              state: detailState,
            });
            return;
          }
        }
      } else {
        toast.success(
          t(
            id
              ? "knowledge.form.messages.updated"
              : "knowledge.form.messages.created"
          )
        );
      }

      resetDirty();
      if (!id && savedId) {
        navigate(`${listPath}/${savedId}`, {
          replace: true,
          state: detailState,
        });
      } else if (location.state?.returnToDetail) {
        navigate(location.state.returnToDetail, {
          state: detailState,
        });
      } else {
        navigate(returnUrl);
      }
    } catch (error) {
      console.error("Ошибка сохранения карточки:", error);
      if (error.response?.status === 400) {
        setValidationErrors(error.response.data || {});
        toast.error(t("knowledge.form.messages.fixErrors"));
      } else {
        toast.error(t("knowledge.form.messages.saveError"));
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <Loader />;
  if (loadError) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("knowledge.messages.unavailableTitle")}
          message={t("knowledge.messages.unavailableMessage")}
          onRetry={loadCard}
        />
      </div>
    );
  }

  const title = id
    ? t("knowledge.form.editReference", { name: form.name })
    : t(
        kind === "film"
          ? "knowledge.form.createFilm"
          : kind === "lab"
            ? "knowledge.form.createLab"
            : "knowledge.form.createDeveloper"
      );

  return (
    <div className="container mt-4">
      <div className="d-flex align-items-center gap-2 mb-4">
        <h2 className="mb-0">
          {kind === "film" ? (
            <BiFilm className="me-2" />
          ) : kind === "lab" ? (
            <BiBuilding className="me-2" />
          ) : (
            <BiSolidFlask className="me-2" />
          )}
          {title}
        </h2>
      </div>

      <form onSubmit={handleSubmit}>
        {prefillHint && (
          <div className="alert alert-info py-2 small">
            {t("knowledge.reference.prefilledFromStock")}
          </div>
        )}

        <FormSection icon={BiInfoCircle} title={t("knowledge.form.sectionMain")}>
          <div className="row g-3">
            <div className="col-12">
              <label className="form-label" htmlFor="reference-name">
                {t("knowledge.form.name")}
              </label>
              <input
                id="reference-name"
                name="name"
                className={`form-control ${
                  validationErrors.name ? "is-invalid" : ""
                }`}
                value={form.name}
                onChange={handleChange}
                placeholder={t(
                  kind === "film"
                    ? "knowledge.form.namePlaceholderFilm"
                    : kind === "lab"
                      ? "knowledge.form.namePlaceholderLab"
                      : "knowledge.form.namePlaceholderDeveloper"
                )}
              />
              {validationErrors.name && (
                <div className="invalid-feedback d-block">
                  {validationErrors.name}
                </div>
              )}
            </div>

            {kind === "lab" && (
              <>
                <div className="col-md-7">
                  <label className="form-label" htmlFor="reference-address">
                    {t("knowledge.form.address")}
                  </label>
                  <input
                    id="reference-address"
                    name="address"
                    className={`form-control ${
                      validationErrors.address ? "is-invalid" : ""
                    }`}
                    value={form.address || ""}
                    onChange={handleChange}
                    placeholder={t("knowledge.form.addressPlaceholder")}
                  />
                  {validationErrors.address && (
                    <div className="invalid-feedback">
                      {validationErrors.address}
                    </div>
                  )}
                </div>
                <div className="col-md-5">
                  <label className="form-label" htmlFor="reference-url">
                    {t("knowledge.form.url")}
                  </label>
                  <input
                    id="reference-url"
                    name="url"
                    type="url"
                    className={`form-control ${
                      validationErrors.url ? "is-invalid" : ""
                    }`}
                    value={form.url || ""}
                    onChange={handleChange}
                    placeholder={t("knowledge.form.urlPlaceholder")}
                  />
                  {validationErrors.url && (
                    <div className="invalid-feedback">{validationErrors.url}</div>
                  )}
                </div>
              </>
            )}

            {kind === "film" && (
              <>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="reference-iso">
                    {t("knowledge.form.iso")}
                  </label>
                  <input
                    id="reference-iso"
                    name="iso"
                    type="number"
                    min="1"
                    className="form-control"
                    value={form.iso ?? ""}
                    onChange={handleChange}
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="reference-color-type">
                    {t("knowledge.form.colorType")}
                  </label>
                  <select
                    id="reference-color-type"
                    name="color_type"
                    className="form-select"
                    value={form.color_type || ""}
                    onChange={handleChange}
                  >
                    <option value="">{t("knowledge.form.notSpecified")}</option>
                    <option value="bw">{t("knowledge.form.colorBw")}</option>
                    <option value="color">
                      {t("knowledge.form.colorColor")}
                    </option>
                  </select>
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="reference-film-type">
                    {t("knowledge.form.filmType")}
                  </label>
                  <select
                    id="reference-film-type"
                    name="film_type"
                    className="form-select"
                    value={form.film_type || ""}
                    onChange={handleChange}
                  >
                    <option value="">{t("knowledge.form.notSpecified")}</option>
                    <option value="negative">
                      {t("knowledge.form.filmTypeNegative")}
                    </option>
                    <option value="reversal">
                      {t("knowledge.form.filmTypeReversal")}
                    </option>
                    <option value="slide">
                      {t("knowledge.form.filmTypeSlide")}
                    </option>
                  </select>
                </div>
              </>
            )}
          </div>
        </FormSection>

        <FormSection
          icon={BiNote}
          title={t(
            kind === "lab"
              ? "knowledge.form.sectionRatingNotes"
              : "knowledge.form.sectionNotes"
          )}
        >
          <div className="row g-3">
            <div className="col-md-4">
              <label className="form-label" htmlFor="reference-rating">
                {t("knowledge.form.rating")}
              </label>
              <select
                id="reference-rating"
                name="rating"
                className="form-select"
                value={form.rating ?? ""}
                onChange={handleChange}
              >
                <option value="">{t("knowledge.form.ratingNone")}</option>
                {[1, 2, 3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    {"★".repeat(value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-8">
              <label className="form-label" htmlFor="reference-tags">
                {t("knowledge.form.tags")}
              </label>
              <TagsInput
                id="reference-tags"
                value={form.tags}
                onChange={(value) => {
                  setForm((prev) => ({ ...prev, tags: value }));
                  if (validationErrors.tags) {
                    setValidationErrors((prev) => ({ ...prev, tags: null }));
                  }
                }}
                placeholder={t("knowledge.form.tagsPlaceholder")}
              />
            </div>

            {affectedCount > 0 && (
              <div className="col-12">
                <div
                  className="alert alert-info py-2 mb-0"
                  id="knowledge-rename-block"
                >
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="applyToRelated"
                      checked={applyToRename}
                      onChange={(event) =>
                        setApplyToRename(event.target.checked)
                      }
                    />
                    <label className="form-check-label" htmlFor="applyToRelated">
                      {t("knowledge.form.renameRelated", {
                        count: affectedCount,
                      })}
                    </label>
                  </div>
                  <div className="small text-muted mt-1">
                    {t("knowledge.form.renameHint")}
                  </div>
                </div>
              </div>
            )}

            <div className="col-12">
              <label className="form-label" htmlFor="reference-notes">
                {t("knowledge.form.notes")}
              </label>
              <textarea
                id="reference-notes"
                name="notes"
                className="form-control"
                rows="4"
                value={form.notes}
                onChange={handleChange}
                placeholder={t("knowledge.form.notesPlaceholder")}
              />
              <div className="form-text">{t("knowledge.form.notesHint")}</div>
              {form.notes?.trim() && (
                <div className="mt-2">
                  <div className="text-muted small mb-1">
                    {t("knowledge.form.preview")}
                  </div>
                  <MarkdownNote
                    source={form.notes}
                    className="markdown-note-preview"
                  />
                </div>
              )}
            </div>
          </div>
        </FormSection>

        <div className="d-flex justify-content-between mb-4">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() =>
              navigate(backTo, {
                state: location.state?.returnToDetail ? detailState : undefined,
              })
            }
          >
            <BiArrowBack className="me-1" />
            {t("actions.back")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={isSaving}>
            <BiSave className="me-1" />
            {isSaving ? t("actions.saving") : t("actions.save")}
          </button>
        </div>
      </form>

      <UnsavedChangesGuard shouldBlock={shouldBlock} />
      <ScrollToTopButton />
    </div>
  );
};

export default ReferenceForm;

