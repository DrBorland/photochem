// frontend\src\pages\ScanRecord.js
import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import api from "../../api/api";
import { KNOWLEDGE_API, SCANS_API } from "../../constants";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { BiArrowBack, BiCamera, BiInfoCircle, BiNote, BiSave, BiTime } from "react-icons/bi";
import LensesInput from "../../components/LensesInput";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import FormSection from "../../components/FormSection";
import {
  durationToMinutes,
  formatDuration,
  normalizeDurationInput,
} from "../../utils/timeUtils";
import { normalizeDilution } from "../../utils/dilutionUtils";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import { Trans, useTranslation } from "react-i18next";
import { usePageTitle } from "../../hooks/usePageTitle";
import { currentLocale } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../queryClient";
import { useInvalidateQueries } from "../../hooks/useInvalidateQueries";
import { useBeforeUnload, useFormDirty } from "../../hooks/useUnsavedChanges";
import UnsavedChangesGuard from "../../components/UnsavedChangesGuard";
import { scanOptionsQuery } from "../../api/scanOptions";

// Ключ карточки техники — как `name_key` на бэкенде: регистр и лишние
// пробелы не важны.
const gearKey = (value) =>
  (value || "").trim().replace(/\s+/g, " ").toLowerCase();

// Пустое поле кадров уходит как null: "" DRF не примет за число.
const framesToSend = (value) =>
  value === "" || value === null || value === undefined ? null : Number(value);

const parseEi = (value) =>
  value === "" || value === null || value === undefined
    ? null
    : parseInt(value, 10);

const emptyScan = () => ({
  scan_date: "",
  location: "",
  camera: "",
  lenses: "",
  film: "",
  film_format: "",
  frames: "",
  ei: "",
  development_type: "home",
  developer: "",
  dilution: "",
  development_time: "",
  lab_name: "",
  comments: "",
  link: "",
});

// Общий payload для сохранения записи и черновика: черновик несёт все те же
// поля, что и запись, поэтому данные не теряются при сохранении/открытии.
const buildScanPayload = (scan) => {
  let developmentTime = null;
  if (scan.development_type === "home" && scan.development_time) {
    developmentTime = durationToMinutes(scan.development_time);
    if (developmentTime === null) {
      return { error: "development_time" };
    }
  }

  return {
    payload: {
      scan_date: scan.scan_date,
      location: scan.location || "",
      camera: scan.camera || "",
      lenses: scan.lenses || "",
      film: (scan.film || "").trim(),
      film_format: scan.film_format || "",
      frames: framesToSend(scan.frames),
      ei: parseEi(scan.ei),
      development_type: scan.development_type || "home",
      developer: scan.development_type === "home" ? scan.developer || "" : "",
      dilution: scan.development_type === "home" ? scan.dilution || "" : "",
      development_time: developmentTime,
      lab_name: scan.development_type === "lab" ? scan.lab_name || "" : "",
      comments: scan.comments || "",
      link: scan.link || "",
    },
  };
};

// {name_key: notes} — только карточки, у которых заметка заполнена.
// Одна и та же карта годится и для камер, и для объективов.
const buildGearNotes = (cards) => {
  const notes = {};
  (Array.isArray(cards) ? cards : []).forEach((card) => {
    const note = (card?.notes || "").trim();
    if (note) notes[gearKey(card.name)] = note;
  });
  return notes;
};

const ScanRecord = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // После сохранения каталог, черновики и справочники должны перечитаться.
  const invalidateLists = useInvalidateQueries();

  // Оформление черновика: катушка была списана, карточка создаётся сейчас.
  const draftId = location.state?.draftId || null;

  // Возврат — в тот же отфильтрованный список каталога: фильтры живут в адресе,
  // каталог передаёт их в state (`listSearch`).
  const catalogUrl = location.state?.listSearch
    ? `/catalog?${location.state.listSearch}`
    : "/catalog";

  // Заголовок вкладки: у редактирования записи и черновика свои тексты.
  usePageTitle(
    id
      ? "scans.record.editTitle"
      : draftId
        ? "scans.record.editDraftTitle"
        : "scans.record.createTitle"
  );

  const [scan, setScan] = useState(emptyScan);
  const [meta, setMeta] = useState({
    created_at: null,
    updated_at: null,
  });
  const [isLoading, setIsLoading] = useState(!!id);
  const [loadError, setLoadError] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  // Несохранённые изменения в карточке скана — предупреждаем при закрытии
  // вкладки и при уходе со страницы.
  const { isDirty, resetDirty, shouldBlock } = useFormDirty(scan, {
    enabled: !isLoading,
  });
  useBeforeUnload(isDirty);

  const fetchScan = useCallback(async () => {
    try {
      setLoadError(false);
      const response = await api.get(`${SCANS_API}${id}/`);
      setScan({
        ...response.data,
        development_time:
          response.data.development_time != null
            ? formatDuration(response.data.development_time, "")
            : "",
        dilution: normalizeDilution(response.data.dilution) || "",
      });
      setMeta({
        created_at: response.data.created_at,
        updated_at: response.data.updated_at,
      });
    } catch (error) {
      console.error("Ошибка загрузки записи:", error);
      if (error.response?.status === 401) {
        navigate("/login");
      } else if (error.response?.status === 404) {
        toast.error(t("scans.record.notFound"), { position: "top-right" });
        navigate(catalogUrl);
      } else {
        setLoadError(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [catalogUrl, id, navigate, t]);

  // Справочники в кэше: ключ общий с каталогом сканов, поэтому открытие формы
  // не дёргает сервер повторно (камеры/объективы/плёнки — staleTime 5 минут).
  const optionsQuery = useQuery(scanOptionsQuery);
  const filmsQuery = useQuery({
    queryKey: [...queryKeys.scans, "film-suggestions"],
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) =>
      (await api.get(`${KNOWLEDGE_API}suggestions/?kind=film`, { signal }))
        .data ?? [],
  });
  const developersQuery = useQuery({
    queryKey: [...queryKeys.scans, "developer-suggestions"],
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) =>
      (await api.get(`${KNOWLEDGE_API}suggestions/?kind=developer`, { signal }))
        .data ?? [],
  });
  const labsQuery = useQuery({
    queryKey: [...queryKeys.scans, "lab-suggestions"],
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) =>
      (await api.get(`${KNOWLEDGE_API}suggestions/?kind=lab`, { signal }))
        .data ?? [],
  });
  // Заметки из справочника техники: ошибка справочника не должна мешать
  // заполнять скан, поэтому запросы без повторов. Камеры и объективы — разными
  // запросами: объективов в скане может быть несколько.
  const gearCamerasQuery = useQuery({
    queryKey: [...queryKeys.knowledge, "cameras"],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) =>
      (await api.get(`${KNOWLEDGE_API}cameras/`, { signal })).data ?? [],
  });
  const gearLensesQuery = useQuery({
    queryKey: [...queryKeys.knowledge, "lenses"],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) =>
      (await api.get(`${KNOWLEDGE_API}lenses/`, { signal })).data ?? [],
  });

  const films = filmsQuery.data ?? [];
  const developers = developersQuery.data ?? [];
  const labs = labsQuery.data ?? [];
  const cameras = optionsQuery.data?.cameras ?? [];
  const lensesOptions = optionsQuery.data?.lenses ?? [];
  const cameraNotes = useMemo(
    () => buildGearNotes(gearCamerasQuery.data),
    [gearCamerasQuery.data]
  );
  const lensNotes = useMemo(
    () => buildGearNotes(gearLensesQuery.data),
    [gearLensesQuery.data]
  );
  // По заметке на каждый объектив из поля «Объективы» — с названием, иначе
  // непонятно, к какому стеклу относится комментарий.
  const lensNotesList = useMemo(
    () =>
      (scan.lenses || "")
        .split(",")
        .map((lens) => lens.trim())
        .filter(Boolean)
        .map((lens) => ({ lens, note: lensNotes[gearKey(lens)] }))
        .filter((item) => Boolean(item.note)),
    [scan.lenses, lensNotes]
  );
  const isDataLoading =
    optionsQuery.isLoading ||
    filmsQuery.isLoading ||
    developersQuery.isLoading ||
    labsQuery.isLoading;
  const queryError =
    optionsQuery.isError ||
    filmsQuery.isError ||
    developersQuery.isError ||
    labsQuery.isError;
  const pageError = loadError || queryError;

  const refetchDictionaries = () => {
    optionsQuery.refetch();
    filmsQuery.refetch();
    developersQuery.refetch();
    labsQuery.refetch();
    gearCamerasQuery.refetch();
    gearLensesQuery.refetch();
  };

  useEffect(() => {
    if (id) {
      fetchScan();
    } else {
      // Редактирование черновика или копирование записи/черновика.
      if (location.state?.copyFrom) {
        const { copyFrom } = location.state;
        // Системные поля и признак строки в каталог не переносим.
        const {
          id: _id,
          user: _user,
          created_at: _createdAt,
          updated_at: _updatedAt,
          catalog_number: _catalogNumber,
          kind: _kind,
          ...copyData
        } = copyFrom;
        const normalized = emptyScan();
        Object.keys(normalized).forEach((key) => {
          if (copyData[key] !== undefined && copyData[key] !== null) {
            normalized[key] = copyData[key];
          }
        });
        normalized.development_time =
          copyData.development_time != null
            ? formatDuration(copyData.development_time, "")
            : "";
        normalized.dilution = normalizeDilution(copyData.dilution) || "";
        // Редактируем черновик — его дата сохраняется; копия начинается с сегодня.
        normalized.scan_date = draftId
          ? copyData.scan_date || new Date().toISOString().split("T")[0]
          : new Date().toISOString().split("T")[0];
        setScan(normalized);
      }
      setIsLoading(false);
    }
  }, [draftId, id, fetchScan, location.state]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setScan((prev) => ({ ...prev, [name]: value }));
    if (validationErrors[name]) {
      setValidationErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  // «Сохранить черновик»: карточку каталога оформим позже (номер листа
  // черновик не занимает). Из черновика правим его же через PATCH.
  const handleSaveDraft = async () => {
    const film = (scan.film || "").trim();
    if (!film || !scan.scan_date) {
      toast.error(t("scans.record.draftNeedsFilm"), { position: "top-right" });
      return;
    }

    const { payload, error: timeError } = buildScanPayload({ ...scan, film });
    if (timeError) {
      setValidationErrors({
        development_time: t("scans.record.timeFormatHint"),
      });
      toast.error(t("scans.record.timeFormatError"), {
        position: "top-right",
      });
      return;
    }

    setIsSavingDraft(true);
    try {
      if (draftId) {
        await api.patch(`${SCANS_API}drafts/${draftId}/`, payload);
      } else {
        await api.post(`${SCANS_API}drafts/`, payload);
      }
      toast.success(t("scans.record.draftSaved"), { position: "top-right" });
      invalidateLists(queryKeys.scans);
      resetDirty();
      navigate(catalogUrl);
    } catch (error) {
      console.error("Ошибка сохранения черновика:", error);
      if (error.response?.status === 400 && error.response.data) {
        setValidationErrors(error.response.data);
        toast.error(t("scans.record.fixErrors"), {
          position: "top-right",
        });
      } else {
        toast.error(t("scans.record.draftSaveError"), {
          position: "top-right",
        });
      }
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationErrors({});

    const { payload: dataToSend, error: timeError } = buildScanPayload(scan);
    if (timeError) {
      setValidationErrors({
        development_time: t("scans.record.timeFormatHint"),
      });
      toast.error(t("scans.record.timeFormatError"), {
        position: "top-right",
      });
      return;
    }

    try {
      let response;
      if (id) {
        response = await api.put(`${SCANS_API}${id}/`, dataToSend);
        toast.success(t("scans.record.updated"), { position: "top-right" });
      } else {
        response = await api.post(SCANS_API, dataToSend);
        toast.success(t("scans.record.created"), { position: "top-right" });
        // Карточка оформлена — черновик больше не нужен.
        if (draftId) {
          api.delete(`${SCANS_API}drafts/${draftId}/`).catch((error) => {
            console.error("Ошибка удаления черновика:", error);
          });
        }
      }

      // Смена даты/вставка могла сдвинуть номера следующих сливеров.
      const renumbered = response?.data?.renumbered ?? null;
      if (renumbered) {
        toast.info(
          t("scans.record.renumbered", {
            from: renumbered.from,
            to: renumbered.to,
          }),
          { position: "top-right", autoClose: 8000 }
        );
      }
      // Каталог, черновики, справочники сканов и история техники зависят от
      // этой записи — возвращаемся уже на свежие данные.
      invalidateLists(queryKeys.scans, queryKeys.knowledge);
      resetDirty();
      navigate(catalogUrl, { state: { renumbered } });
    } catch (error) {
      console.error("Ошибка сохранения:", error);

      if (error.response?.status === 400) {
        if (error.response.data) {
          setValidationErrors(error.response.data);
          toast.error(t("scans.record.fixErrors"), {
            position: "top-right",
          });
        } else {
          toast.error(t("scans.record.invalidData"), {
            position: "top-right",
          });
        }
      } else {
        toast.error(t("scans.record.saveError"), { position: "top-right" });
      }
    }
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return "—";
    const date = new Date(dateString);
    return date.toLocaleString(currentLocale());
  };

  if (isLoading || isDataLoading) {
    return <Loader />;
  }

  if (pageError) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("scans.record.unavailableTitle")}
          message={t("scans.record.unavailableMessage")}
          onRetry={() => {
            setLoadError(false);
            refetchDictionaries();
            if (id) fetchScan();
          }}
        />
      </div>
    );
  }

  return (
    <div className="container mt-4">
      <div className="d-flex align-items-center gap-2 mb-4">
        <h2 className="mb-0">
          <BiCamera className="me-2" />
          {id
            ? t("scans.record.editTitle")
            : draftId
              ? t("scans.record.editDraftTitle")
              : t("scans.record.createTitle")}
        </h2>
      </div>

      <form onSubmit={handleSubmit}>
        <FormSection icon={BiInfoCircle} title={t("scans.record.sections.main")}>
          <div className="row g-3">
          <div className="col-md-6">
            <label className="form-label">{t("scans.record.date")}</label>
            <input
              type="date"
              className={`form-control ${
                validationErrors.scan_date ? "is-invalid" : ""
              }`}
              name="scan_date"
              value={scan.scan_date}
              onChange={handleChange}
              required
            />
            {validationErrors.scan_date && (
              <div className="invalid-feedback">
                {validationErrors.scan_date}
              </div>
            )}
            <div className="form-text">{t("scans.record.dateHint")}</div>
          </div>

          <div className="col-md-6">
            <label className="form-label">{t("scans.record.location")}</label>
            <input
              type="text"
              className={`form-control ${
                validationErrors.location ? "is-invalid" : ""
              }`}
              name="location"
              value={scan.location}
              onChange={handleChange}
              required
            />
            {validationErrors.location && (
              <div className="invalid-feedback">
                {validationErrors.location}
              </div>
            )}
            <div className="form-text">{t("scans.record.locationHint")}</div>
          </div>

          <div className="col-md-6">
            <label className="form-label">{t("scans.record.camera")}</label>
            <input
              list="cameras-list"
              className={`form-control ${
                validationErrors.camera ? "is-invalid" : ""
              }`}
              name="camera"
              value={scan.camera}
              onChange={handleChange}
              placeholder={t("scans.record.chooseOrType")}
            />
            <datalist id="cameras-list">
              {cameras.map((camera) => (
                <option key={camera} value={camera} />
              ))}
            </datalist>
            {validationErrors.camera && (
              <div className="invalid-feedback">{validationErrors.camera}</div>
            )}
            {cameraNotes[gearKey(scan.camera)] && (
              <div className="alert alert-info py-1 px-2 small mt-2 mb-0">
                <BiInfoCircle className="me-1" />
                {t("scans.record.cameraNote", {
                  note: cameraNotes[gearKey(scan.camera)],
                })}
              </div>
            )}
          </div>

          <div className="col-md-6">
            <label className="form-label">{t("scans.record.film")}</label>
            <input
              list="films-list"
              className={`form-control ${
                validationErrors.film ? "is-invalid" : ""
              }`}
              name="film"
              value={scan.film}
              onChange={handleChange}
              placeholder={t("scans.record.chooseOrType")}
              required
            />
            <datalist id="films-list">
              {films.map((film) => (
                <option key={film} value={film} />
              ))}
            </datalist>
            {validationErrors.film && (
              <div className="invalid-feedback">{validationErrors.film}</div>
            )}
          </div>

          <div className="col-md-6">
            <label className="form-label">{t("scans.record.filmFormat")}</label>
            <select
              className={`form-select ${
                validationErrors.film_format ? "is-invalid" : ""
              }`}
              name="film_format"
              value={scan.film_format || ""}
              onChange={handleChange}
            >
              <option value="">{t("scans.record.filmFormatNone")}</option>
              <option value="110">110</option>
              <option value="126">126</option>
              <option value="135">{t("films.format.135full")}</option>
              <option value="120">120</option>
              <option value="220">220</option>
              <option value="sheet">{t("films.format.sheet")}</option>
            </select>
            {validationErrors.film_format && (
              <div className="invalid-feedback">
                {validationErrors.film_format}
              </div>
            )}
            <div className="form-text">{t("scans.record.filmFormatHint")}</div>
          </div>

          <div className="col-md-6">
            <label className="form-label">{t("scans.record.frames")}</label>
            <input
              type="number"
              className={`form-control ${
                validationErrors.frames ? "is-invalid" : ""
              }`}
              name="frames"
              value={scan.frames ?? ""}
              onChange={handleChange}
              min="1"
              step="1"
              placeholder="36"
            />
            {validationErrors.frames && (
              <div className="invalid-feedback">{validationErrors.frames}</div>
            )}
            <div className="form-text">{t("scans.record.framesHint")}</div>
          </div>

          <div className="col-md-6" id="scan-ei-field">
            <label className="form-label">{t("scans.record.ei")}</label>
            <input
              type="number"
              className={`form-control ${
                validationErrors.ei ? "is-invalid" : ""
              }`}
              name="ei"
              value={scan.ei ?? ""}
              onChange={handleChange}
              min="1"
              step="1"
              placeholder="1600"
            />
            {validationErrors.ei && (
              <div className="invalid-feedback">{validationErrors.ei}</div>
            )}
            <div className="form-text">{t("scans.record.eiHint")}</div>
          </div>

          <div className="col-12">
            <label className="form-label">{t("scans.record.lenses")}</label>
            <div
              className="lenses-input-container"
              style={{ position: "relative" }}
            >
              <LensesInput
                value={scan.lenses || ""}
                options={lensesOptions}
                onChange={(value) => {
                  setScan((prev) => ({ ...prev, lenses: value }));
                  if (validationErrors.lenses) {
                    setValidationErrors((prev) => ({ ...prev, lenses: null }));
                  }
                }}
                placeholder={t("scans.record.lensesPlaceholder")}
              />
            </div>
            {validationErrors.lenses && (
              <div className="invalid-feedback d-block">
                {validationErrors.lenses}
              </div>
            )}
            <div className="form-text">
              {t("scans.record.lensesHint")}
            </div>
            {lensNotesList.length > 0 && (
              <div className="mt-2 d-flex flex-column gap-1">
                {lensNotesList.map(({ lens, note }) => (
                  <div
                    key={lens}
                    className="alert alert-info py-1 px-2 small mb-0"
                  >
                    <BiInfoCircle className="me-1" />
                    {t("scans.record.lensNote", { lens, note })}
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </FormSection>

        <FormSection icon={BiTime} title={t("scans.record.sections.development")}>
          <div className="row g-3">
          <div className="col-12">
            <div className="form-check form-check-inline">
              <input
                className="form-check-input"
                type="radio"
                name="development_type"
                id="development_home"
                value="home"
                checked={scan.development_type === "home"}
                onChange={handleChange}
              />
              <label className="form-check-label" htmlFor="development_home">
                {t("scans.record.home")}
              </label>
            </div>
            <div className="form-check form-check-inline">
              <input
                className="form-check-input"
                type="radio"
                name="development_type"
                id="development_lab"
                value="lab"
                checked={scan.development_type === "lab"}
                onChange={handleChange}
              />
              <label className="form-check-label" htmlFor="development_lab">
                {t("scans.record.lab")}
              </label>
            </div>
            {validationErrors.development_type && (
              <div className="text-danger small">
                {validationErrors.development_type}
              </div>
            )}
          </div>

          {scan.development_type === "home" ? (
            <>
              <div className="col-md-4">
                <label className="form-label">{t("scans.record.developer")}</label>
                <input
                  list="developers-list"
                  className={`form-control ${
                    validationErrors.developer ? "is-invalid" : ""
                  }`}
                  name="developer"
                  value={scan.developer || ""}
                  onChange={handleChange}
                  placeholder={t("scans.record.developerPlaceholder")}
                />
                <datalist id="developers-list">
                  {developers.map((developer) => (
                    <option key={developer} value={developer} />
                  ))}
                </datalist>
                {validationErrors.developer && (
                  <div className="invalid-feedback">
                    {validationErrors.developer}
                  </div>
                )}
              </div>

              <div className="col-md-4">
                <label className="form-label">{t("scans.record.ratio")}</label>
                <input
                  type="text"
                  className={`form-control ${
                    validationErrors.dilution ? "is-invalid" : ""
                  }`}
                  name="dilution"
                  value={scan.dilution || ""}
                  onChange={handleChange}
                  onBlur={(e) =>
                    setScan((prev) => ({
                      ...prev,
                      dilution: normalizeDilution(e.target.value),
                    }))
                  }
                  placeholder={t("scans.record.ratioPlaceholder")}
                />
                <div className="form-text">
                  <Trans
                    i18nKey="scans.record.ratioHint"
                    components={{ code: <code /> }}
                  />
                </div>
                {validationErrors.dilution && (
                  <div className="invalid-feedback">
                    {validationErrors.dilution}
                  </div>
                )}
              </div>

              <div className="col-md-4">
                <label className="form-label">{t("scans.record.time")}</label>
                <input
                  type="text"
                  className={`form-control ${
                    validationErrors.development_time ? "is-invalid" : ""
                  }`}
                  name="development_time"
                  value={scan.development_time || ""}
                  onChange={handleChange}
                  onBlur={(e) =>
                    setScan((prev) => ({
                      ...prev,
                      development_time: normalizeDurationInput(e.target.value),
                    }))
                  }
                  placeholder="8:15"
                />
                {validationErrors.development_time && (
                  <div className="invalid-feedback">
                    {validationErrors.development_time}
                  </div>
                )}
                <div className="form-text">{t("scans.record.timeHint")}</div>
              </div>
            </>
          ) : (
            <div className="col-md-6">
              <label className="form-label">{t("scans.record.labName")}</label>
              <input
                type="text"
                list="labs-list"
                className={`form-control ${
                  validationErrors.lab_name ? "is-invalid" : ""
                }`}
                name="lab_name"
                value={scan.lab_name}
                onChange={handleChange}
                placeholder={t("scans.record.labNamePlaceholder")}
              />
              <datalist id="labs-list">
                {labs.map((lab) => (
                  <option key={lab} value={lab} />
                ))}
              </datalist>
              {validationErrors.lab_name && (
                <div className="invalid-feedback">
                  {validationErrors.lab_name}
                </div>
              )}
            </div>
          )}
          </div>
        </FormSection>

        <FormSection icon={BiNote} title={t("scans.record.sections.linksNotes")}>
          <div className="row g-3">
          <div className="col-12">
            <label className="form-label">{t("scans.record.link")}</label>
            <input
              type="url"
              className={`form-control ${
                validationErrors.link ? "is-invalid" : ""
              }`}
              name="link"
              value={scan.link}
              onChange={handleChange}
              placeholder="https://example.com"
            />
            {validationErrors.link && (
              <div className="invalid-feedback">{validationErrors.link}</div>
            )}
            <div className="form-text">
              {t("scans.record.linkHint")}
            </div>
          </div>

          <div className="col-12">
            <label className="form-label">{t("scans.record.comments")}</label>
            <textarea
              className={`form-control ${
                validationErrors.comments ? "is-invalid" : ""
              }`}
              name="comments"
              value={scan.comments}
              onChange={handleChange}
              rows="3"
              placeholder={t("scans.record.commentsPlaceholder")}
            />
            {validationErrors.comments && (
              <div className="invalid-feedback">
                {validationErrors.comments}
              </div>
            )}
          </div>
          </div>
        </FormSection>

        {id && (
          <div className="mb-3 text-muted small">
            <div>
              {t("scans.record.metaCreated", {
                value: formatDateTime(meta.created_at),
              })}
            </div>
            <div>
              {t("scans.record.metaUpdated", {
                value: formatDateTime(meta.updated_at),
              })}
            </div>
          </div>
        )}

        <div className="d-flex justify-content-between mb-4">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => navigate(catalogUrl)}
          >
            <BiArrowBack className="me-1" /> {t("actions.back")}
          </button>

          <div className="d-flex gap-2">
            {!id && (
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={handleSaveDraft}
                disabled={isSavingDraft}
              >
                {isSavingDraft ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" />
                    {t("scans.record.savingDraft")}
                  </>
                ) : (
                  <>
                    <BiNote className="me-1" />
                    {t("scans.record.saveDraft")}
                  </>
                )}
              </button>
            )}
            <button type="submit" className="btn btn-primary">
              <BiSave className="me-1" />
              {id
                ? t("scans.record.saveChanges")
                : t("scans.record.create")}
            </button>
          </div>
        </div>
      </form>
      <UnsavedChangesGuard shouldBlock={shouldBlock} />
      <ScrollToTopButton/>
    </div>
  );
};

export default ScanRecord;
