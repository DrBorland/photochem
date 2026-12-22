// frontend/src/pages/Calculators/components/PushPull/PushPull.js
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { DEFAULT_VALUES, FACTOR_PRESETS } from "./constants";
import { formatDuration, parseDuration } from "../../../../utils/timeUtils";
import {
  applyPushToDuration,
  exposureIndexForStops,
  formatPushStops,
  pushTimeRatio,
  stopsFromExposureIndex,
} from "../../../../utils/pushPullUtils";

const PushPull = ({ onCalculate }) => {
  const { t } = useTranslation();
  const [filmIso, setFilmIso] = useState(String(DEFAULT_VALUES.filmIso));
  const [shotEi, setShotEi] = useState(String(DEFAULT_VALUES.shotEi));
  const [baseTime, setBaseTime] = useState(DEFAULT_VALUES.baseTime);
  const [factor, setFactor] = useState(DEFAULT_VALUES.factor);
  // Необязательные поля — только чтобы «Сохранить как рецепт» было осмысленным.
  const [film, setFilm] = useState("");
  const [developer, setDeveloper] = useState("");
  const [dilution, setDilution] = useState("");

  const stops = stopsFromExposureIndex(filmIso, shotEi);

  const handleCalculate = () => {
    const iso = Number(filmIso);
    const ei = Number(shotEi);
    const k = parseFloat(factor);
    const parsed = parseDuration(baseTime);

    if (!(iso > 0)) {
      toast.error(t("calculators.pushPull.errors.iso"));
      return;
    }
    if (!(ei > 0)) {
      toast.error(t("calculators.pushPull.errors.ei"));
      return;
    }
    if (!parsed || parsed.minutes * 60 + parsed.seconds <= 0) {
      toast.error(t("calculators.pushPull.errors.time"));
      return;
    }
    if (!(k > 1)) {
      toast.error(t("calculators.pushPull.errors.factor"));
      return;
    }

    onCalculate({
      kind: "pushPull",
      filmIso: iso,
      shotEi: ei,
      stops,
      factor: k,
      baseTime: formatDuration(baseTime, baseTime),
      newTime: applyPushToDuration(baseTime, stops, k),
      film: film.trim(),
      developer: developer.trim(),
      dilution: dilution.trim(),
    });
  };

  return (
    <div className="container">
      <h2 className="mb-4">{t("calculators.pushPull.title")}</h2>

      <div className="alert alert-info">
        <strong>{t("calculators.pushPull.noteLabel")}</strong>{" "}
        {t("calculators.pushPull.note")}
      </div>

      <div className="row g-3 mb-3">
        <div className="col-md-6">
          <label className="form-label" htmlFor="push-pull-iso">
            {t("calculators.pushPull.filmIsoLabel")}
          </label>
          <input
            id="push-pull-iso"
            type="number"
            className="form-control"
            value={filmIso}
            onChange={(e) => setFilmIso(e.target.value)}
            min="1"
            step="1"
          />
        </div>
        <div className="col-md-6">
          <label className="form-label" htmlFor="push-pull-ei">
            {t("calculators.pushPull.shotEiLabel")}
          </label>
          <input
            id="push-pull-ei"
            type="number"
            className="form-control"
            value={shotEi}
            onChange={(e) => setShotEi(e.target.value)}
            min="1"
            step="1"
          />
          <div className="form-text">
            {stops === null
              ? t("calculators.pushPull.stopsHintUnknown")
              : t("calculators.pushPull.stopsHint", {
                  stops: formatPushStops(stops),
                  ei: exposureIndexForStops(filmIso, stops),
                })}
          </div>
        </div>
      </div>

      <div className="row g-3 mb-3">
        <div className="col-md-6">
          <label className="form-label" htmlFor="push-pull-time">
            {t("calculators.pushPull.baseTimeLabel")}
          </label>
          <input
            id="push-pull-time"
            type="text"
            className="form-control"
            value={baseTime}
            onChange={(e) => setBaseTime(e.target.value)}
            placeholder={t("calculators.pushPull.baseTimePlaceholder")}
          />
        </div>
        <div className="col-md-6">
          <label className="form-label" htmlFor="push-pull-factor">
            {t("calculators.pushPull.factorLabel")}
          </label>
          <div className="btn-group w-100 mb-2" role="group">
            {FACTOR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`btn ${
                  factor === preset.value
                    ? "btn-primary"
                    : "btn-outline-primary"
                }`}
                onClick={() => setFactor(preset.value)}
              >
                {t(`calculators.pushPull.factors.${preset.id}`, {
                  value: preset.value,
                })}
              </button>
            ))}
          </div>
          <input
            id="push-pull-factor"
            type="number"
            className="form-control"
            value={factor}
            onChange={(e) => setFactor(e.target.value)}
            min="1.01"
            step="0.05"
          />
          <div className="form-text">{t("calculators.pushPull.factorHint")}</div>
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-md-4">
          <label className="form-label" htmlFor="push-pull-film">
            {t("calculators.pushPull.filmLabel")}
          </label>
          <input
            id="push-pull-film"
            type="text"
            className="form-control"
            value={film}
            onChange={(e) => setFilm(e.target.value)}
            placeholder={t("calculators.pushPull.filmPlaceholder")}
          />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="push-pull-developer">
            {t("calculators.pushPull.developerLabel")}
          </label>
          <input
            id="push-pull-developer"
            type="text"
            className="form-control"
            value={developer}
            onChange={(e) => setDeveloper(e.target.value)}
            placeholder={t("calculators.pushPull.developerPlaceholder")}
          />
        </div>
        <div className="col-md-4">
          <label className="form-label" htmlFor="push-pull-dilution">
            {t("calculators.pushPull.dilutionLabel")}
          </label>
          <input
            id="push-pull-dilution"
            type="text"
            className="form-control"
            value={dilution}
            onChange={(e) => setDilution(e.target.value)}
            placeholder={t("calculators.pushPull.dilutionPlaceholder")}
          />
        </div>
      </div>

      <button
        id="push-pull-calculate"
        className="btn btn-primary w-100"
        onClick={handleCalculate}
      >
        {t("calculators.pushPull.calculate")}
      </button>
    </div>
  );
};

export const PushPullResult = ({ data }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isPush = data.stops > 0;
  // Считаем из стопов и коэффициента: так результат не зависит от того, что
  // именно положил в данные калькулятор (раньше здесь падало на undefined).
  const ratio = pushTimeRatio(data.stops, data.factor);

  // В рецепт уходит готовое время и пометка, на каком EI снимали: иначе через
  // полгода непонятно, почему время отличается от табличного.
  const handleSaveAsRecipe = () => {
    navigate("/recipes/new", {
      state: {
        prefill: {
          film_name: data.film,
          developer_name: data.developer,
          dilution: data.dilution,
          time_135: data.newTime,
          shot_iso: data.shotEi,
          push_stops: data.stops,
          notes: t("calculators.pushPull.recipeNote", {
            stops: formatPushStops(data.stops),
            ei: data.shotEi,
          }),
        },
      },
    });
  };

  return (
    <div className="text-center py-3">
      <h5 className="mb-3">
        {data.stops
          ? t("calculators.pushPull.resultTitle", {
              stops: formatPushStops(data.stops),
            })
          : t("calculators.pushPull.resultTitleNone")}
      </h5>
      <div className="display-4 fw-bold text-primary mb-3">{data.newTime}</div>
      <div className="text-muted mb-2">
        {t("calculators.pushPull.resultSource", {
          time: data.baseTime,
          iso: data.filmIso,
          ei: data.shotEi,
          ratio: ratio.toFixed(2),
          factor: data.factor,
        })}
      </div>

      {data.stops !== 0 && (
        <div
          className={`alert ${isPush ? "alert-warning" : "alert-secondary"} mt-3 mb-3 text-start`}
        >
          {isPush
            ? t("calculators.pushPull.warnings.push")
            : t("calculators.pushPull.warnings.pull")}
        </div>
      )}

      <button
        type="button"
        className="btn btn-outline-primary"
        onClick={handleSaveAsRecipe}
      >
        {t("calculators.pushPull.saveAsRecipe")}
      </button>
    </div>
  );
};

export default PushPull;

