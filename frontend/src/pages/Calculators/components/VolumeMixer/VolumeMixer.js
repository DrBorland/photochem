// frontend\src\pages\Calculators\components\VolumeMixer\VolumeMixer.js
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { DEFAULT_VALUES, PART_LABELS } from "./constants";

const VolumeMixer = ({ onCalculate }) => {
  const { t } = useTranslation();
  const [parts, setParts] = useState({
    part1: DEFAULT_VALUES.part1,
    part2: DEFAULT_VALUES.part2,
    part3: DEFAULT_VALUES.part3,
  });
  const [finalVolume, setFinalVolume] = useState(DEFAULT_VALUES.finalVolume);

  const handlePartChange = (partId, value) => {
    setParts((prev) => ({ ...prev, [partId]: value }));
  };

  const handleCalculate = () => {
    const p1 = parseFloat(parts.part1) || 0;
    const p2 = parseFloat(parts.part2) || 0;
    const p3 = parseFloat(parts.part3) || 0;
    const fVolume = parseFloat(finalVolume);

    if (isNaN(fVolume) || fVolume <= 0) {
      toast.error(t("calculators.volume.errors.positive"));
      return;
    }

    if (p1 === 0 && p2 === 0 && p3 === 0) {
      toast.error(t("calculators.volume.errors.onePart"));
      return;
    }

    const totalParts = p1 + p2 + p3;
    
    const exactVolumes = {
      part1: (p1 / totalParts) * fVolume,
      part2: (p2 / totalParts) * fVolume,
      part3: (p3 / totalParts) * fVolume,
    };
    
    const roundedVolumes = {
      part1: Math.round(exactVolumes.part1 * 10) / 10,
      part2: Math.round(exactVolumes.part2 * 10) / 10,
      part3: exactVolumes.part3, 
    };
    
    const sumFirstTwo = roundedVolumes.part1 + roundedVolumes.part2;
    let thirdVolume = fVolume - sumFirstTwo;
    
    if (p3 === 0) {
      if (Math.abs(thirdVolume) > 0.01) {
        const correction = thirdVolume / 2;
        roundedVolumes.part1 = Math.round((roundedVolumes.part1 + correction) * 10) / 10;
        roundedVolumes.part2 = Math.round((roundedVolumes.part2 + correction) * 10) / 10;
        thirdVolume = fVolume - (roundedVolumes.part1 + roundedVolumes.part2);
      }
    }
    
    roundedVolumes.part3 = Math.round(thirdVolume * 10) / 10;
    
    const finalSum = roundedVolumes.part1 + roundedVolumes.part2 + roundedVolumes.part3;
    if (Math.abs(finalSum - fVolume) > 0.1) {
      roundedVolumes.part3 = Math.round((roundedVolumes.part3 + fVolume - finalSum) * 10) / 10;
    }
    
    const proportionParts = [p1, p2, p3].filter(v => v > 0);
    const proportionString = proportionParts.join(':');
    
    const componentsToShow = PART_LABELS.filter(part => parts[part.id] > 0);
    
    onCalculate({
      kind: "volume",
      fVolume,
      proportionString,
      finalSum,
      components: componentsToShow.map((part) => ({
        id: part.id,
        label: part.label,
        value: roundedVolumes[part.id],
      })),
    });
  };

  return (
    <div className="container">
      <h2 className="mb-4">{t("calculators.volume.title")}</h2>

      <div className="alert alert-info">
        {t("calculators.volume.subtitle")}
        <br/><br/>
        <strong>{t("calculators.volume.tipLabel")}</strong>{" "}
          {t("calculators.volume.tip")}
      </div>

      <div className="row g-3 mb-4">
        {PART_LABELS.map((part) => (
          <div key={part.id} className="col-md-4">
            <label className="form-label">{t(part.label)}</label>
            <input
              type="number"
              className="form-control"
              value={parts[part.id]}
              onChange={(e) => handlePartChange(part.id, e.target.value)}
              min="0"
              step="0.1"
              placeholder="0"
            />
          </div>
        ))}
      </div>

      <div className="mb-4">
        <label className="form-label">{t("calculators.volume.finalVolumeLabel")}</label>
        <input
          type="number"
          className="form-control"
          value={finalVolume}
          onChange={(e) => setFinalVolume(e.target.value)}
          min="1"
          step="1"
        />
      </div>

      <button className="btn btn-primary w-100" onClick={handleCalculate}>
        {t("calculators.volume.calculate")}
      </button>
    </div>
  );
};

export const VolumeMixerResult = ({ data }) => {
  const { t } = useTranslation();

  return (
    <div className="text-center py-3">
      <h5 className="mb-3">{t("calculators.volume.resultTitle")}</h5>
      <div className="mb-3 fs-6">
        <Trans
          i18nKey="calculators.volume.result"
          values={{
            volume: data.fVolume,
            proportion: data.proportionString,
          }}
          components={{ strong: <strong /> }}
        />
      </div>
      <div className="d-flex flex-column gap-2 mb-3">
        {data.components.map((part) => (
          <div
            key={part.id}
            className="d-flex justify-content-between align-items-center p-3 bg-light rounded"
          >
            <span className="fw-medium">{t(part.label)}:</span>
            <span className="fw-bold text-primary fs-5">
              {t("calculators.volume.ml", { value: part.value })}
            </span>
          </div>
        ))}
      </div>
      {Math.abs(data.finalSum - data.fVolume) > 0.01 && (
        <div className="text-muted small mt-2">
          {t("calculators.volume.sum", {
            sum: data.finalSum,
            error:
              Math.round(Math.abs(data.finalSum - data.fVolume) * 10) / 10,
          })}
        </div>
      )}
    </div>
  );
};

export default VolumeMixer;