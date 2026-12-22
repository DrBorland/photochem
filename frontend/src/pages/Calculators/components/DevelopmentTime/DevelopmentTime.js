// frontend\src\pages\Calculators\components\DevelopmentTime\DevelopmentTime.js
import { useState } from "react";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";
import { DEV_TIME_MULTIPLIER, INSTRUCTIONS } from "./constants";

const DevelopmentTime = ({ onCalculate }) => {
  const { t } = useTranslation();
  const [inputTime, setInputTime] = useState("");

  const handleCalculate = () => {
    const timeInSeconds = parseFloat(inputTime);

    if (isNaN(timeInSeconds)) {
      toast.error(t("calculators.development.errors.notNumber"));
      return;
    }

    if (timeInSeconds <= 0) {
      toast.error(t("calculators.development.errors.positive"));
      return;
    }

    // Мгновенный расчет
    const developmentTimeInMinutes = timeInSeconds * DEV_TIME_MULTIPLIER;
    const minutes = Math.floor(developmentTimeInMinutes);
    const seconds = Math.round((developmentTimeInMinutes - minutes) * 60);

    const formattedTime = `${minutes.toString().padStart(2, "0")}:${seconds
      .toString()
      .padStart(2, "0")}`;

    onCalculate({ kind: "development", formattedTime });
  };

  return (
    <div className="container">
      <h2 className="mb-4">{t("calculators.development.title")}</h2>

      <div className="alert alert-info">
        <h6 className="alert-heading mb-2">
                  {t("calculators.development.instruction")}
                </h6>
        <ul className="mb-0">
          {INSTRUCTIONS.map((stepKey, index) => (
            <li key={index}>{t(stepKey)}</li>
          ))}
        </ul>
        <br/>
        <strong>{t("calculators.development.tipLabel")}</strong>{" "}
                {t("calculators.development.tip")}
      </div>
      
      <div className="mb-3">
        <label className="form-label">{t("calculators.development.label")}</label>
        <input
          type="number"
          className="form-control"
          value={inputTime}
          onChange={(e) => setInputTime(e.target.value)}
          placeholder={t("calculators.development.placeholder")}
          min="0.1"
          step="0.1"
        />
      </div>

      <button
        className="btn btn-primary w-100 mb-3"
        onClick={handleCalculate}
        disabled={!inputTime}
      >
        {t("calculators.development.calculate")}
      </button>
    </div>
  );
};

export const DevelopmentTimeResult = ({ data }) => {
  const { t } = useTranslation();

  return (
    <div className="text-center py-3">
      <h5 className="mb-3">{t("calculators.development.resultTitle")}</h5>
      <div className="display-4 fw-bold text-primary mb-3">
        {data.formattedTime}
      </div>
      <div className="text-muted">{t("calculators.development.forTemp")}</div>
    </div>
  );
};

export default DevelopmentTime;