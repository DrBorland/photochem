// frontend\src\pages\FilmForm.js
import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { BiArrowBack, BiSave, BiFilm, BiInfoCircle, BiNote, BiTime } from "react-icons/bi";
import api from "../../api/api";
import { FILMS_API, KNOWLEDGE_API } from "../../constants";
import { toast } from "react-toastify";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import FormSection from "../../components/FormSection";
import MonthYearInput from "../../components/MonthYearInput";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import { useTranslation } from "react-i18next";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useAuth } from "../../hooks/useAuth";
import { useInvalidateQueries } from "../../hooks/useInvalidateQueries";
import { useBeforeUnload, useFormDirty } from "../../hooks/useUnsavedChanges";
import UnsavedChangesGuard from "../../components/UnsavedChangesGuard";
import { queryKeys } from "../../queryClient";
import { urlFromListSearch } from "../../utils/filterUrl";
import { monthFromDate, monthToDate } from "../../utils/filmExpiry";

const FilmForm = () => {
  const { t } = useTranslation();
  const { currency } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  // Возврат — в тот же отфильтрованный список: фильтры живут в адресе.
  const listUrl = urlFromListSearch("/films", location.state?.listSearch);
  // Список плёнок, его сводка и справочники перечитываются после сохранения.
  const invalidateLists = useInvalidateQueries();

  const urlFormat = searchParams.get("format") || "";

  usePageTitle(id ? "films.form.editTitle" : "films.form.createTitle");

  const [film, setFilm] = useState({
    name: "",
    iso: 100,
    format: urlFormat,
    film_type: "negative",
    color_type: "bw",
    quantity: 1,
    frames: "",
    price_per_roll: "",
    // Срок годности — месяц и год, как на коробке: храним 'YYYY-MM'.
    expiry_date: "",
    notes: "",
  });

  const [filmsList, setFilmsList] = useState([]);
  const [touchedFields, setTouchedFields] = useState({});
  const [prefillHint, setPrefillHint] = useState(false);
  const [isLoading, setIsLoading] = useState(!!id);
  const [loadError, setLoadError] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});

  // Защита от случайного закрытия вкладки: спрашиваем, только если есть что
  // терять (после загрузки карточки пустая форма «грязной» не считается).
  const { isDirty, resetDirty, shouldBlock } = useFormDirty(film, {
    enabled: !isLoading,
  });
  useBeforeUnload(isDirty);

  const fetchFilm = useCallback(async () => {
    try {
      setLoadError(false);
      const response = await api.get(`${FILMS_API}${id}/`);
      setFilm({
        ...response.data,
        // В БД дата (последний день месяца), в форме — только месяц.
        expiry_date: monthFromDate(response.data.expiry_date),
      });
    } catch (error) {
      console.error("Ошибка загрузки плёнки:", error);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  const loadFilmsList = useCallback(async () => {
    try {
      const response = await api.get(`${KNOWLEDGE_API}overview/?kind=film`);
      setFilmsList(response.data?.rows || []);
    } catch (error) {
      console.error("Ошибка загрузки списка плёнок:", error);
    }
  }, []);

  useEffect(() => {
    loadFilmsList();
    if (id) {
      fetchFilm();
    } else {
      setIsLoading(false);
    }
  }, [id, loadFilmsList, fetchFilm]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setTouchedFields((prev) => ({ ...prev, [name]: true }));
    setFilm((prev) => ({ ...prev, [name]: value }));
    if (validationErrors[name]) {
      setValidationErrors((prev) => ({ ...prev, [name]: null }));
    }
    if (name === "name" && !id) {
      const normalize = (raw) =>
        String(raw || "").trim().replace(/\s+/g, " ").toLowerCase();
      const row = filmsList.find(
        (item) => item.name_key === normalize(value)
      );
      const card = row?.card;
      if (card) {
        setPrefillHint(true);
        setFilm((prev) => ({
          ...prev,
          name: value,
          iso: !touchedFields.iso && card.iso != null ? card.iso : prev.iso,
          color_type:
            !touchedFields.color_type && card.color_type
              ? card.color_type
              : prev.color_type,
          film_type:
            !touchedFields.film_type && card.film_type
              ? card.film_type
              : prev.film_type,
        }));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationErrors({});

    // Пустые дата, цена и кадры уходят как null: "" DRF не примет ни за
    // дату, ни за число, и плёнку без срока годности нельзя было сохранить.
    const payload = {
      ...film,
      frames: film.frames === "" || film.frames == null ? null : Number(film.frames),
      price_per_roll: film.price_per_roll === "" ? null : film.price_per_roll,
      // Срок годности указывают месяцем: сохраняем последним днём месяца —
      // «годна до конца месяца».
      expiry_date: monthToDate(film.expiry_date),
    };

    try {
      if (id) {
        await api.put(`${FILMS_API}${id}/`, payload);
        toast.success(t("films.form.messages.updated"));
      } else {
        await api.post(FILMS_API, payload);
        toast.success(t("films.form.messages.created"));
      }
      invalidateLists(queryKeys.films);
      // Сохранено — уходим без вопроса «есть несохранённые изменения».
      resetDirty();
      navigate(listUrl);
    } catch (error) {
      console.error("Ошибка сохранения:", error);
      if (error.response?.status === 400) {
        setValidationErrors(error.response.data);
        toast.error(t("films.form.messages.fixErrors"));
      } else {
        toast.error(t("films.form.messages.saveError"));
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
          title={t("films.form.unavailable.title")}
          message={t("films.form.unavailable.message")}
          onRetry={fetchFilm}
        />
      </div>
    );
  }

  return (
    <div className="container mt-4">
      <div className="d-flex align-items-center gap-2 mb-4">
        <h2 className="mb-0">
          <BiFilm className="me-2" />
          {id
            ? t("films.form.editTitle")
            : t("films.form.createTitle")}
        </h2>
      </div>

      <form onSubmit={handleSubmit}>
        {prefillHint && (
          <div className="alert alert-info py-2 small">
            {t("films.form.prefilledFromKnowledge")}
          </div>
        )}
        <FormSection icon={BiInfoCircle} title={t("films.form.sectionMain")}>
          <div className="row g-3">
          {/* Первая строка: 4 поля */}
          <div className="col-md-3">
            <label className="form-label">{t("films.form.name")}</label>
            <input
              list="films-list"
              className={`form-control ${
                validationErrors.name ? "is-invalid" : ""
              }`}
              name="name"
              value={film.name}
              onChange={handleChange}
              required
            />
            <datalist id="films-list">
              {filmsList.map((row) => (
                <option key={row.name_key} value={row.name} />
              ))}
            </datalist>
            {validationErrors.name && (
              <div className="invalid-feedback">{validationErrors.name}</div>
            )}
            <div className="form-text">
              {t("films.form.nameHint")}
            </div>
          </div>

          <div className="col-md-3">
            <label className="form-label">{t("films.form.iso")}</label>
            <input
              type="number"
              className={`form-control ${
                validationErrors.iso ? "is-invalid" : ""
              }`}
              name="iso"
              value={film.iso}
              onChange={handleChange}
              min="1"
              max="6400"
              step="1"
              required
            />
            {validationErrors.iso && (
              <div className="invalid-feedback">{validationErrors.iso}</div>
            )}
            <div className="form-text">{t("films.form.isoHint")}</div>
          </div>

          <div className="col-md-3">
            <label className="form-label">{t("films.form.format")}</label>
            <select
              className={`form-select ${
                validationErrors.format ? "is-invalid" : ""
              }`}
              name="format"
              value={film.format}
              onChange={handleChange}
              required
            >
              <option disabled value="">{t("films.form.choose")}</option>
              <option value="110">110</option>
              <option value="126">126</option>
              <option value="135">{t("films.format.135full")}</option>
              <option value="120">120</option>
              <option value="220">220</option>
              <option value="sheet">{t("films.format.sheet")}</option>
            </select>
            {validationErrors.format && (
              <div className="invalid-feedback">{validationErrors.format}</div>
            )}
            <div className="form-text">{t("films.form.formatHint")}</div>
          </div>

          <div className="col-md-3">
            <label className="form-label">{t("films.form.quantity")}</label>
            <input
              type="number"
              className={`form-control ${
                validationErrors.quantity ? "is-invalid" : ""
              }`}
              name="quantity"
              value={film.quantity}
              onChange={handleChange}
              min="1"
              required
            />
            {validationErrors.quantity && (
              <div className="invalid-feedback">
                {validationErrors.quantity}
              </div>
            )}
            <div className="form-text">{t("films.form.quantityHint")}</div>
          </div>

          {/* Вторая строка: 4 поля */}
          <div className="col-md-3">
            <label className="form-label">{t("films.form.filmType")}</label>
            <select
              className={`form-select ${
                validationErrors.film_type ? "is-invalid" : ""
              }`}
              name="film_type"
              value={film.film_type}
              onChange={handleChange}
              required
            >
              <option value="negative">{t("films.type.negativeFull")}</option>
              <option value="reversal">{t("films.type.reversal")}</option>
              <option value="slide">{t("films.type.slide")}</option>
            </select>
            {validationErrors.film_type && (
              <div className="invalid-feedback">
                {validationErrors.film_type}
              </div>
            )}
          </div>

          <div className="col-md-3">
            <label className="form-label">{t("films.form.colorType")}</label>
            <div className="btn-group w-100" role="group">
              <button
                type="button"
                className={`btn ${
                  film.color_type === "color" ? "btn-primary" : "btn-outline-primary"
                }`}
                onClick={() => setFilm(prev => ({ ...prev, color_type: "color" }))}
              >
                {t("films.color.color")}
              </button>
              <button
                type="button"
                className={`btn ${
                  film.color_type === "bw" ? "btn-primary" : "btn-outline-primary"
                }`}
                onClick={() => setFilm(prev => ({ ...prev, color_type: "bw" }))}
              >
                {t("films.color.bw")}
              </button>
            </div>
            {validationErrors.color_type && (
              <div className="invalid-feedback d-block">
                {validationErrors.color_type}
              </div>
            )}
          </div>

          <div className="col-md-3">
            <label className="form-label">{t("films.form.frames")}</label>
            <input
              type="number"
              className={`form-control ${
                validationErrors.frames ? "is-invalid" : ""
              }`}
              name="frames"
              value={film.frames ?? ""}
              onChange={handleChange}
              min="1"
              step="1"
              placeholder="36"
            />
            {validationErrors.frames && (
              <div className="invalid-feedback">{validationErrors.frames}</div>
            )}
            <div className="form-text">{t("films.form.framesHint")}</div>
          </div>
          </div>
        </FormSection>

        <FormSection icon={BiTime} title={t("films.form.sectionExpiry")}>
          <div className="row g-3">
            <div className="col-12 col-md-6">
              <label className="form-label">{t("films.form.expiryDate")}</label>
            <MonthYearInput
              name="expiry_date"
              value={film.expiry_date || ""}
              isInvalid={Boolean(validationErrors.expiry_date)}
              onChange={(value) => {
                setFilm((prev) => ({ ...prev, expiry_date: value }));
                if (validationErrors.expiry_date) {
                  setValidationErrors((prev) => ({
                    ...prev,
                    expiry_date: null,
                  }));
                }
              }}
            />
            {validationErrors.expiry_date && (
              <div className="invalid-feedback">
                {validationErrors.expiry_date}
              </div>
            )}
            <div className="form-text">{t("films.form.expiryHint")}</div>
          </div>

          <div className="col-12 col-md-6">
            <label className="form-label">{t("films.form.pricePerRoll")} ({currency})</label>
            <input
              type="number"
              className={`form-control ${
                validationErrors.price_per_roll ? "is-invalid" : ""
              }`}
              name="price_per_roll"
              value={film.price_per_roll || ""}
              onChange={handleChange}
              min="0"
              step="0.01"
              placeholder="0.00"
            />
            {validationErrors.price_per_roll && (
              <div className="invalid-feedback">
                {validationErrors.price_per_roll}
              </div>
            )}
            <div className="form-text">{t("films.form.priceHint")}</div>
          </div>
          </div>
        </FormSection>

        <FormSection icon={BiNote} title={t("films.form.sectionNotes")}>
          <textarea
            className={`form-control ${
              validationErrors.notes ? "is-invalid" : ""
            }`}
            name="notes"
            value={film.notes}
            onChange={handleChange}
            rows="4"
            placeholder={t("films.form.notesPlaceholder")}
          />
            {validationErrors.notes && (
              <div className="invalid-feedback">{validationErrors.notes}</div>
            )}
        </FormSection>

        <div className="d-flex justify-content-between mb-4">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => navigate(listUrl)}
          >
            <BiArrowBack className="me-1" /> {t("actions.back")}
          </button>

          <button type="submit" className="btn btn-primary">
            <BiSave className="me-1" />{" "}
            {id ? t("films.form.save") : t("films.form.add")}
          </button>
        </div>
      </form>
      <UnsavedChangesGuard shouldBlock={shouldBlock} />
      <ScrollToTopButton />
    </div>
  );
};

export default FilmForm;