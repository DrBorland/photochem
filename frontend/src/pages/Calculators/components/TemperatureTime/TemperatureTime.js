// frontend\src\pages\Calculators\components\TemperatureTime\TemperatureTime.js
import { useState, useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { FILM_TYPES, DEFAULT_VALUES } from "./constants";
import { Q10, timeRatio } from "../../../../utils/temperatureUtils";

const TemperatureTime = ({ 
  onCalculate, 
  initialBaseTime, 
  initialBaseTemp, 
  initialFilmType 
}) => {
  const { t } = useTranslation();
  const [baseTime, setBaseTime] = useState(DEFAULT_VALUES.baseTime.toString());
  const [baseTemp, setBaseTemp] = useState(DEFAULT_VALUES.baseTemp.toString());
  const [targetTemp, setTargetTemp] = useState(DEFAULT_VALUES.targetTemp.toString());
  const [filmType, setFilmType] = useState(FILM_TYPES.BW.value);

  useEffect(() => {
    if (initialBaseTime !== undefined) setBaseTime(initialBaseTime.toString());
    if (initialBaseTemp !== undefined) setBaseTemp(initialBaseTemp.toString());
    if (initialFilmType) setFilmType(initialFilmType);
  }, [initialBaseTime, initialBaseTemp, initialFilmType]);

  const handleCalculate = () => {
    const time = parseFloat(baseTime);
    const base = parseFloat(baseTemp);
    const target = parseFloat(targetTemp);

    if (isNaN(time) || time <= 0) {
      toast.error(t("calculators.temperature.errors.notNumber"));
      return;
    }
    if (isNaN(base) || isNaN(target)) {
      toast.error(t("calculators.temperature.errors.tempsNotNumber"));
      return;
    }

    const q10 = filmType === FILM_TYPES.BW.value ? Q10.bw : Q10.color;
    const ratio = timeRatio(base, target, q10);
    const newTime = time * ratio;

    onCalculate({
      kind: "temperature",
      time,
      base,
      target,
      newTime,
      filmType,
    });
  };

  return (
    <div className="container">
      <h2 className="mb-4">{t("calculators.temperature.title")}</h2>
      
      <div className="alert alert-info">
        <strong>{t("calculators.temperature.noteLabel")}</strong>{" "}
            {t("calculators.temperature.note")}
      </div>
      
      <div className="row g-3 mb-3">
        <div className="col-md-6">
          <label className="form-label">
                {t("calculators.temperature.baseTimeLabel")}
              </label>
          <input
            type="number"
            className="form-control"
            value={baseTime}
            onChange={(e) => setBaseTime(e.target.value)}
            placeholder={t("calculators.temperature.baseTimePlaceholder", {
                value: DEFAULT_VALUES.baseTime,
              })}
            step="0.1"
            min="0.1"
          />
        </div>
        
        <div className="col-md-6">
          <label className="form-label">
                {t("calculators.temperature.filmTypeLabel")}
              </label>
          <div className="btn-group w-100" role="group">
            {Object.values(FILM_TYPES).map((type) => (
              <button
                key={type.value}
                type="button"
                className={`btn ${filmType === type.value ? "btn-primary" : "btn-outline-primary"}`}
                onClick={() => setFilmType(type.value)}
              >
                {t(type.label)}
              </button>
            ))}
          </div>
        </div>
      </div>
      
      <div className="row g-3 mb-4">
        <div className="col-md-6">
          <label className="form-label">
                {t("calculators.temperature.baseTempLabel")}
              </label>
          <input
            type="number"
            className="form-control"
            value={baseTemp}
            onChange={(e) => setBaseTemp(e.target.value)}
            placeholder={t("calculators.temperature.baseTempPlaceholder", {
                value: DEFAULT_VALUES.baseTemp,
              })}
            step="0.1"
          />
        </div>

        <div className="col-md-6">
          <label className="form-label">
                {t("calculators.temperature.targetTempLabel")}
              </label>
          <input
            type="number"
            className="form-control"
            value={targetTemp}
            onChange={(e) => setTargetTemp(e.target.value)}
            placeholder={t("calculators.temperature.targetTempPlaceholder", {
                value: DEFAULT_VALUES.targetTemp,
              })}
            step="0.1"
          />
        </div>
      </div>

      <button className="btn btn-primary w-100" onClick={handleCalculate}>
        {t("calculators.temperature.calculate")}
      </button>
    </div>
  );
};

export const TemperatureTimeResult = ({ data }) => {
  const { t } = useTranslation();

  const formatTime = (minutes) => {
    const mins = Math.floor(minutes);
    const secs = Math.round((minutes - mins) * 60);
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  return (
    <div className="text-center py-3">
      <h5 className="mb-3">
        {t("calculators.temperature.resultTitle", {
          temperature: data.target,
        })}
      </h5>
      <div className="d-flex justify-content-center align-items-baseline mb-3">
        <span className="display-4 fw-bold text-primary me-2">
          {formatTime(data.newTime)}
        </span>
      </div>
      <div className="text-muted mb-2">
        <Trans
          i18nKey="calculators.temperature.source"
          values={{ time: formatTime(data.time), base: data.base }}
          components={{ strong: <strong /> }}
        />
      </div>
      <div className="text-muted fst-italic">
        {t("calculators.temperature.filmType", {
          value:
            data.filmType === FILM_TYPES.BW.value
              ? t("calculators.filmTypes.bw")
              : t("calculators.filmTypes.color"),
        })}
      </div>
    </div>
  );
};

export default TemperatureTime;