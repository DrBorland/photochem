// frontend/src/pages/Knowledge/KnowledgeForm.js
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
  BiArrowBack,
  BiCamera,
  BiInfoCircle,
  BiNote,
  BiSave,
  BiSolidMagicWand,
  BiTag,
} from "react-icons/bi";
import api from "../../api/api";
import { KNOWLEDGE_API } from "../../constants";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import FormSection from "../../components/FormSection";
import MarkdownNote from "../../components/MarkdownNote";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import TagsInput from "../../components/TagsInput";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useAuth } from "../../hooks/useAuth";
import { useInvalidateQueries } from "../../hooks/useInvalidateQueries";
import {
  useBeforeUnload,
  useFormDirty,
} from "../../hooks/useUnsavedChanges";
import UnsavedChangesGuard from "../../components/UnsavedChangesGuard";
import { queryKeys } from "../../queryClient";
import { urlFromListSearch } from "../../utils/filterUrl";
import {
  fillEmptyFields,
  parseGearName,
} from "../../utils/knowledgeNameParser";

const FORMATS = ["135", "120", "110", "126", "220", "sheet"];
const STATUSES = ["in_use", "borrowed", "wishlist", "sold", "broken"];
const CONDITIONS = ["", "excellent", "good", "fair", "poor", "parts"];

const emptyForm = (name = "") => ({
  name,
  brand: "",
  mount: "",
  serial_number: "",
  status: "in_use",
  condition: "",
  purchase_date: "",
  purchase_price: "",
  notes: "",
  rating: "",
  tags: "",
  format: "",
  years: "",
  lens_type: "",
  focal_min: "",
  focal_max: "",
  aperture_min: "",
  aperture_max: "",
});

// «Дублировать» в списке техники: переносим характеристики карточки в новую.
// Серийный номер не копируем (у каждой единицы он свой), а к названию
// добавляем «(2)»: в справочнике название уникально в пределах пользователя
// (uniq_camera_user_name_key / uniq_lens_user_name_key), и копия с тем же
// названием не сохранилась бы.
const formFromCard = (card) => {
  const name = (card?.name || "").trim();
  return {
    ...emptyForm(name ? `${name} (2)` : ""),
    brand: card?.brand || "",
    mount: card?.mount || "",
    status: card?.status || "in_use",
    condition: card?.condition || "",
    purchase_date: card?.purchase_date || "",
    purchase_price: card?.purchase_price ?? "",
    notes: card?.notes || "",
    rating: card?.rating ?? "",
    tags: (card?.tags || []).join(", "),
    format: card?.format || "",
    years: card?.years ?? "",
    lens_type: card?.lens_type || "",
    focal_min: card?.focal_min ?? "",
    focal_max: card?.focal_max ?? "",
    aperture_min: card?.aperture_min ?? "",
    aperture_max: card?.aperture_max ?? "",
  };
};

const intOrNull = (value) =>
  value === "" || value === null || value === undefined ? null : Number(value);

// Диафрагма живёт в двух полях (aperture_min / aperture_max), но писать можно
// как удобно: одно значение в любом поле, одинаковые в обоих или два разных в
// произвольном порядке. При сохранении приводим к одному виду:
//   пусто-пусто           → нет данных
//   одно значение         → только «до»
//   два одинаковых        → только «до»
//   два разных            → меньшее в «от», большее в «до»
const normalizeAperture = (from, to) => {
  const min = from === "" || from == null ? null : Number(from);
  const max = to === "" || to == null ? null : Number(to);
  if (min === null && max === null) return { min: null, max: null };
  if (min === null) return { min: null, max };
  if (max === null) return { min: null, max: min };
  if (min === max) return { min: null, max };
  return { min: Math.min(min, max), max: Math.max(min, max) };
};

const firstError = (value) => (Array.isArray(value) ? value[0] : value);

const TextField = ({
  label,
  name,
  value,
  onChange,
  type = "text",
  error,
  hint,
  placeholder,
  step,
  min,
  colClassName = "col-md-6",
}) => (
  <div className={colClassName}>
    <label className="form-label" htmlFor={name}>
      {label}
    </label>
    <input
      id={name}
      name={name}
      type={type}
      step={step}
      min={min}
      className={`form-control ${error ? "is-invalid" : ""}`}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
    />
    {error && <div className="invalid-feedback">{error}</div>}
    {hint && <div className="form-text">{hint}</div>}
  </div>
);

const SelectField = ({ label, name, value, onChange, options }) => (
  <div className="col-md-6">
    <label className="form-label" htmlFor={name}>
      {label}
    </label>
    <select
      id={name}
      name={name}
      className="form-select"
      value={value}
      onChange={onChange}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </div>
);

const KnowledgeForm = ({ kind: routeKind = "camera" }) => {
  const { t } = useTranslation();
  const { currency } = useAuth();
  const { id } = useParams();
  const kind = routeKind === "lens" ? "lens" : "camera";
  const listPath = kind === "lens" ? "/knowledge/lenses" : "/knowledge/cameras";
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  // «Дублировать» в списке: карточка приходит в state, форма открывается
  // новой записью с перенесёнными характеристиками.
  const copyFrom = location.state?.copyFrom || null;
  // Возврат — в тот же список (путь и поиск живут в state/адресе).
  const returnUrl = location.state?.listSearch
    ? urlFromListSearch(
        location.state.listPath || listPath,
        location.state.listSearch
      )
    : listPath;
  const detailState = {
    listSearch: location.state?.listSearch || "",
    ...(location.state?.from ? { from: location.state.from } : {}),
  };
  // Справочник техники строится из истории сканов: после сохранения карточки
  // (и тем более переименования в сканах) устаревают оба списка.
  const invalidateLists = useInvalidateQueries();

  const isLens = kind === "lens";
  const endpoint = isLens ? "lenses" : "cameras";

  usePageTitle("knowledge.title");

  // Карточка из истории («Заполнить») открывается с готовым названием —
  // сразу разбираем его в поля. Заполняем только пустые значения.
  const [initial] = useState(() => {
    if (copyFrom) {
      return { form: formFromCard(copyFrom), parsed: false };
    }
    const base = emptyForm(searchParams.get("name") || "");
    if (id || !base.name) {
      return { form: base, parsed: false };
    }
    const { next, changed } = fillEmptyFields(
      base,
      parseGearName(kind, base.name)
    );
    return { form: next, parsed: changed.length > 0 };
  });

  const [form, setForm] = useState(initial.form);
  const [parsedHint, setParsedHint] = useState(initial.parsed);
  // Для новой карточки из истории «старое» название — это то, что пришло
  // из каталога сканов. Если пользователь его поменяет, предложим обновить
  // записи, иначе молча появится карточка с другим написанием (дубль).
  const [initialName, setInitialName] = useState(
    () => (id || copyFrom ? "" : (searchParams.get("name") || "").trim())
  );
  const [affectedCount, setAffectedCount] = useState(0);
  const [applyToScans, setApplyToScans] = useState(true);
  const [isLoading, setIsLoading] = useState(!!id);
  const [loadError, setLoadError] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});

  // Карточку могли начать править и уйти со страницы — предупреждаем.
  const { isDirty, resetDirty, shouldBlock } = useFormDirty(form, {
    enabled: !isLoading,
  });
  useBeforeUnload(isDirty);

  const fetchItem = useCallback(async () => {
    setLoadError(false);
    try {
      const { data } = await api.get(`${KNOWLEDGE_API}${endpoint}/${id}/`);
      setForm({
        ...emptyForm(),
        ...data,
        purchase_date: data.purchase_date || "",
        purchase_price: data.purchase_price ?? "",
        rating: data.rating ?? "",
        tags: (data.tags || []).join(", "),
        years: data.years ?? "",
        focal_min: data.focal_min ?? "",
        focal_max: data.focal_max ?? "",
        aperture_min: data.aperture_min ?? "",
        aperture_max: data.aperture_max ?? "",
      });
      setInitialName(data.name || "");
    } catch (error) {
      if (error.response?.status === 404) {
        toast.error(t("knowledge.form.messages.notFound"));
        navigate(listPath, { replace: true });
      } else {
        setLoadError(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [endpoint, id, listPath, navigate, t]);

  useEffect(() => {
    if (id) {
      fetchItem();
    }
  }, [id, fetchItem]);

  // Переименование: показываем, сколько записей в каталоге сканов носит
  // старое название, чтобы предложить обновить их вместе с карточкой.
  // Работает и для существующей карточки, и для новой из истории.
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
          field: isLens ? "lenses" : "camera",
          from: initialName,
          to: nextName,
          dry_run: true,
        });
        if (!cancelled) {
          setAffectedCount(data?.matched || 0);
        }
      } catch (error) {
        if (!cancelled) {
          setAffectedCount(0);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, initialName, form.name, isLens]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (validationErrors[name]) {
      setValidationErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const handleParseName = () => {
    // Кнопка вызывается осознанно: переписываем и уже заполненные поля,
    // иначе после смены названия в полях остался бы старый разбор.
    const parsed = parseGearName(kind, form.name);
    const { next, changed } = fillEmptyFields(form, parsed, {
      overwrite: true,
    });
    if (changed.length) {
      setForm(next);
      setParsedHint(true);
      return;
    }
    // Разбор сработал, но заполнять нечего: не пугаем «ничего не нашлось».
    toast.info(
      t(
        Object.keys(parsed).length
          ? "knowledge.form.parseAllFilled"
          : "knowledge.form.parseNothing"
      )
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setValidationErrors({});

    const payload = {
      name: form.name,
      brand: form.brand,
      mount: form.mount,
      serial_number: form.serial_number,
      status: form.status,
      condition: form.condition || "",
      purchase_date: form.purchase_date || null,
      purchase_price: form.purchase_price === "" ? null : form.purchase_price,
      // Годы выпуска — свободный текст («1977–2001», «с 1985»), одинаковый
      // для камер и объективов.
      years: (form.years || "").trim(),
      notes: form.notes,
      rating:
        form.rating === "" || form.rating === null
          ? null
          : Number(form.rating),
      tags: String(form.tags || "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    };

    if (isLens) {
      payload.lens_type = form.lens_type || "";
      const focal = intOrNull(form.focal_min);
      payload.focal_min = focal;
      // У фикса фокусное одно: второе поле не показываем, но API ждёт оба
      // значения — иначе в карточке остался бы «зум» из прежних данных.
      payload.focal_max =
        form.lens_type === "prime" ? focal : intOrNull(form.focal_max);
      // Приводим диафрагму к единому виду: одно значение (в любом поле или
      // одинаковые в обоих) — только «до», два разных — от меньшего к большему.
      const aperture = normalizeAperture(form.aperture_min, form.aperture_max);
      payload.aperture_min = aperture.min;
      payload.aperture_max = aperture.max;
    } else {
      payload.format = form.format || "";
    }

    const trimmedName = (form.name || "").trim();
    const nameChanged = Boolean(initialName) && trimmedName !== initialName;
    // Предпросмотр мог не успеть (быстрое сохранение) — ориентируемся на
    // отметку пользователя: она по умолчанию включена.
    const shouldRenameScans = nameChanged && applyToScans;
    const savedMessage = t(
      id ? "knowledge.form.messages.updated" : "knowledge.form.messages.created"
    );

    let savedId = id;
    try {
      const response = id
        ? await api.put(`${KNOWLEDGE_API}${endpoint}/${id}/`, payload)
        : await api.post(`${KNOWLEDGE_API}${endpoint}/`, payload);
      savedId = id || response?.data?.id;

      if (shouldRenameScans) {
        try {
          const { data } = await api.post(`${KNOWLEDGE_API}rename/`, {
            field: isLens ? "lenses" : "camera",
            from: initialName,
            to: trimmedName,
          });
          const updated = data?.updated ?? 0;
          toast.success(
            updated > 0
              ? t("knowledge.form.messages.renamedScans", { count: updated })
              : savedMessage
          );
        } catch (renameError) {
          // Карточка уже сохранена — сообщаем отдельно и остаёмся на
          // странице, чтобы можно было повторить сохранение. У новой
          // карточки повторять нечего: она уже создана.
          toast.error(t("knowledge.form.messages.renameScansError"));
          if (id) {
            return;
          }
        }
      } else {
        toast.success(savedMessage);
      }

      invalidateLists(queryKeys.knowledge, queryKeys.scans);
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
      if (error.response?.status === 400) {
        setValidationErrors(error.response.data || {});
        toast.error(t("knowledge.form.messages.fixErrors"));
      } else {
        toast.error(t("knowledge.form.messages.saveError"));
      }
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
          onRetry={fetchItem}
        />
      </div>
    );
  }

  const statusOptions = STATUSES.map((value) => ({
    value,
    label: t(`knowledge.status.${value}`),
  }));
  const conditionOptions = CONDITIONS.map((value) => ({
    value,
    label: value ? t(`knowledge.condition.${value}`) : t("knowledge.form.notSpecified"),
  }));
  const formatOptions = [
    { value: "", label: t("knowledge.form.notSpecified") },
    ...FORMATS.map((value) => ({
      value,
      label: value === "sheet" ? t("knowledge.form.formatSheet") : value,
    })),
  ];
  // У фикса фокусное одно — второе поле только запутало бы.
  const isPrime = form.lens_type === "prime";

  const yearsField = (
    <TextField
      label={t("knowledge.form.years")}
      name="years"
      value={form.years}
      onChange={handleChange}
      error={firstError(validationErrors.years)}
      placeholder={t("knowledge.form.yearsPlaceholder")}
      hint={t("knowledge.form.yearsHint")}
    />
  );

  const title = id
    ? t(isLens ? "knowledge.form.editLens" : "knowledge.form.editCamera", {
        name: form.name,
      })
    : t(isLens ? "knowledge.form.createLens" : "knowledge.form.createCamera");

  return (
    <div className="container mt-4">
      <div className="d-flex align-items-center gap-2 mb-4">
        <h2 className="mb-0">
          <BiCamera className="me-2" />
          {title}
        </h2>
      </div>

      <form onSubmit={handleSubmit}>
        <FormSection icon={BiInfoCircle} title={t("knowledge.form.sectionMain")}>
          <div className="row g-3">
            <div className="col-md-6">
              <label className="form-label" htmlFor="name">
                {t("knowledge.form.name")}
              </label>
              <div className="input-group">
                <input
                  id="name"
                  name="name"
                  type="text"
                  className={`form-control ${
                    validationErrors.name ? "is-invalid" : ""
                  }`}
                  value={form.name}
                  onChange={handleChange}
                  placeholder={t(
                    isLens
                      ? "knowledge.form.namePlaceholderLens"
                      : "knowledge.form.namePlaceholderCamera"
                  )}
                />
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={handleParseName}
                  title={t("knowledge.form.parseName")}
                  aria-label={t("knowledge.form.parseName")}
                >
                  <BiSolidMagicWand />
                </button>
              </div>
              {validationErrors.name && (
                <div className="invalid-feedback d-block">
                  {firstError(validationErrors.name)}
                </div>
              )}
              {parsedHint && (
                <div className="form-text">{t("knowledge.form.parseHint")}</div>
              )}
            </div>

            {affectedCount > 0 && (
              <div className="col-12">
                <div className="alert alert-info py-2 mb-0" id="knowledge-rename-block">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="applyToScans"
                      checked={applyToScans}
                      onChange={(event) =>
                        setApplyToScans(event.target.checked)
                      }
                    />
                    <label className="form-check-label" htmlFor="applyToScans">
                      {t("knowledge.form.renameScans", { count: affectedCount })}
                    </label>
                  </div>
                  <div className="small text-muted mt-1">
                    {t("knowledge.form.renameHint")}
                  </div>
                </div>
              </div>
            )}
            <TextField
              label={t("knowledge.form.brand")}
              name="brand"
              value={form.brand}
              onChange={handleChange}
              error={firstError(validationErrors.brand)}
              placeholder={t("knowledge.form.brandPlaceholder")}
            />
            <TextField
              label={t("knowledge.form.mount")}
              name="mount"
              value={form.mount}
              onChange={handleChange}
              error={firstError(validationErrors.mount)}
              placeholder={t("knowledge.form.mountPlaceholder")}
            />
            <TextField
              label={t("knowledge.form.serialNumber")}
              name="serial_number"
              value={form.serial_number}
              onChange={handleChange}
              error={firstError(validationErrors.serial_number)}
            />
            <SelectField
              label={t("knowledge.form.status")}
              name="status"
              value={form.status}
              onChange={handleChange}
              options={statusOptions}
            />
            <SelectField
              label={t("knowledge.form.condition")}
              name="condition"
              value={form.condition}
              onChange={handleChange}
              options={conditionOptions}
            />
          </div>
        </FormSection>

        <FormSection icon={BiTag} title={t("knowledge.form.sectionModel")}>
          <div className="row g-3">
            {isLens ? (
              <>
                <div className="col-md-6">
                  <span className="form-label d-block">
                    {t("knowledge.form.lensType")}
                  </span>
                  {/* Два варианта — переключатель, а не выпадающий список;
                      «не указано» физического смысла не имеет, поэтому просто
                      не выбираем ничего (повторный клик снимает выбор). */}
                  <div
                    className="btn-group w-100"
                    role="group"
                    aria-label={t("knowledge.form.lensType")}
                  >
                    {["prime", "zoom"].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={`btn ${
                          form.lens_type === value
                            ? "btn-primary"
                            : "btn-outline-primary"
                        }`}
                        aria-pressed={form.lens_type === value}
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            lens_type: prev.lens_type === value ? "" : value,
                          }))
                        }
                      >
                        {t(
                          `knowledge.form.lensType${
                            value === "prime" ? "Prime" : "Zoom"
                          }`
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                {yearsField}
                <div className="col-12">
                  <div className="row g-3">
                    {isPrime ? (
                      <TextField
                        label={t("knowledge.form.focal")}
                        name="focal_min"
                        type="number"
                        min="1"
                        value={form.focal_min}
                        onChange={handleChange}
                        error={firstError(validationErrors.focal_min)}
                      />
                    ) : (
                      <>
                        {/* Фокусные — парой на одной строке. */}
                        <TextField
                          label={t("knowledge.form.focalMin")}
                          name="focal_min"
                          type="number"
                          min="1"
                          value={form.focal_min}
                          onChange={handleChange}
                          error={firstError(validationErrors.focal_min)}
                        />
                        <TextField
                          label={t("knowledge.form.focalMax")}
                          name="focal_max"
                          type="number"
                          min="1"
                          value={form.focal_max}
                          onChange={handleChange}
                          error={firstError(validationErrors.focal_max)}
                        />
                      </>
                    )}
                  </div>
                </div>
                <div className="col-12">
                  <div className="row g-3">
                    {/* У зума диафрагма «плавает» с фокусным, у фикса она одна:
                        писать можно в любое поле — при сохранении приведём. */}
                    <TextField
                      label={t("knowledge.form.apertureMin")}
                      name="aperture_min"
                      type="number"
                      step="0.1"
                      min="0.5"
                      value={form.aperture_min}
                      onChange={handleChange}
                      error={firstError(validationErrors.aperture_min)}
                    />
                    <TextField
                      label={t("knowledge.form.apertureTo")}
                      name="aperture_max"
                      type="number"
                      step="0.1"
                      min="0.5"
                      value={form.aperture_max}
                      onChange={handleChange}
                      error={firstError(validationErrors.aperture_max)}
                      hint={t("knowledge.form.apertureHint")}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <SelectField
                  label={t("knowledge.form.format")}
                  name="format"
                  value={form.format}
                  onChange={handleChange}
                  options={formatOptions}
                />
                {yearsField}
              </>
            )}
          </div>
        </FormSection>

        {/* Приобретение и заметки */}
        <FormSection icon={BiTag} title={t("knowledge.form.sectionPurchase")}>
          <div className="row g-3">
            <TextField
              label={t("knowledge.form.purchaseDate")}
              name="purchase_date"
              type="date"
              value={form.purchase_date}
              onChange={handleChange}
              error={firstError(validationErrors.purchase_date)}
            />
            <TextField
              label={t("knowledge.form.purchasePrice")}
              name="purchase_price"
              type="number"
              step="0.01"
              min="0"
              value={form.purchase_price}
              onChange={handleChange}
              error={firstError(validationErrors.purchase_price)}
              hint={t("knowledge.form.priceHint", { currency })}
            />
          </div>
        </FormSection>

        <FormSection icon={BiNote} title={t("knowledge.form.sectionNotes")}>
          <div className="row g-3">
            <div className="col-md-4">
              <label className="form-label" htmlFor="rating">
                {t("knowledge.form.rating")}
              </label>
              <select
                id="rating"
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
              <label className="form-label" htmlFor="tags">
                {t("knowledge.form.tags")}
              </label>
              <TagsInput
                id="tags"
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
            <div className="col-12">
              <label className="form-label" htmlFor="notes">
                {t("knowledge.form.notes")}
              </label>
              <textarea
                id="notes"
                name="notes"
                className={`form-control ${
                  validationErrors.notes ? "is-invalid" : ""
                }`}
                rows="3"
                value={form.notes}
                onChange={handleChange}
                placeholder={t("knowledge.form.notesPlaceholder")}
              />
              {validationErrors.notes && (
                <div className="invalid-feedback">
                  {firstError(validationErrors.notes)}
                </div>
              )}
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
              navigate(location.state?.returnToDetail || returnUrl, {
                state: location.state?.returnToDetail ? detailState : undefined,
              })
            }
          >
            <BiArrowBack className="me-1" />
            {t("actions.back")}
          </button>
          <button type="submit" className="btn btn-primary">
            <BiSave className="me-1" />
            {t("knowledge.form.save")}
          </button>
        </div>
      </form>

      <UnsavedChangesGuard shouldBlock={shouldBlock} />
      <ScrollToTopButton />
    </div>
  );
};

export default KnowledgeForm;


