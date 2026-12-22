// frontend\src\pages\DevTimerSetup\StageCard.js
import React from "react";
import PropTypes from "prop-types";
import { useTranslation } from "react-i18next";
import { AGITATION_TYPES, getStageDescription, getStageName } from "../../../utils/timerConstants";

const StageCard = ({
  stageKey,
  params,
  toggleStage,
  handleChange,
  handleAgitationChange,
  handleAgitationTypeChange,
  errors,
}) => {
  const { t } = useTranslation();
  const stageErrors = errors[stageKey] || [];
  const totalSeconds = params.minutes * 60 + params.seconds;
  const showFirstLastMinute = totalSeconds >= 180;

  const onMinutesChange = (e) => {
    const value = Math.max(0, Math.min(120, parseInt(e.target.value) || 0));
    handleChange(stageKey, "minutes", value);
  };

  const onSecondsChange = (e) => {
    const value = Math.max(0, Math.min(59, parseInt(e.target.value) || 0));
    handleChange(stageKey, "seconds", value);
  };

  const onIntervalChange = (e) => {
    const value = parseInt(e.target.value) || 0;
    handleAgitationChange(stageKey, "interval", value);
  };

  const onDurationChange = (e) => {
    const value = parseInt(e.target.value) || 0;
    handleAgitationChange(stageKey, "duration", value);
  };

  const onFirstMinuteChange = (e) => {
    const value = parseInt(e.target.value) || 0;
    handleAgitationChange(stageKey, "firstMinute", value);
  };

  const onLastMinuteChange = (e) => {
    const value = parseInt(e.target.value) || 0;
    handleAgitationChange(stageKey, "lastMinute", value);
  };

  const onAgitationTypeChange = (e) => {
    handleAgitationTypeChange(stageKey, e.target.value);
  };

  return (
    <div
      id={`stage-${stageKey}`}
      className={`card mb-3 ${stageErrors.length ? "border-danger" : ""}`}
    >
      <div className="card-header d-flex justify-content-between align-items-center">
        <div className="form-check form-switch">
          <input
            className="form-check-input"
            type="checkbox"
            checked={params.enabled}
            onChange={() => toggleStage(stageKey)}
          />
          <label className="form-check-label h5 mb-0 ms-2 text-primary">
            {getStageName(stageKey, params.name)}
          </label>
        </div>
      </div>

      {params.enabled && (
        <div className="card-body">
          {stageErrors.length > 0 && (
            <div className="alert alert-danger">
              <ul className="mb-0">
                {stageErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-muted">
            {getStageDescription(stageKey, params.description)}
          </p>

          <div className="row g-3">
            <div className="col-md-6">
              <label className="form-label">{t("timer.stageCard.minutes")}</label>
              <input
                type="number"
                className="form-control"
                value={params.minutes}
                onChange={onMinutesChange}
                min="0"
                max="120"
                inputMode="numeric"
              />
            </div>
            <div className="col-md-6">
              <label className="form-label">{t("timer.stageCard.seconds")}</label>
              <input
                type="number"
                className="form-control"
                value={params.seconds}
                onChange={onSecondsChange}
                min="0"
                max="59"
                inputMode="numeric"
              />
            </div>
          </div>

          <div className="mt-4">
            <h6 className="border-bottom pb-2">
              {t("timer.stageCard.agitationSettings")}
            </h6>

            <div className="row g-3 align-items-center">
              <div className="col-12">
                <label className="form-label">{t("timer.stageCard.agitationType")}</label>
                <select
                  className="form-select"
                  value={params.agitationType}
                  onChange={onAgitationTypeChange}
                >
                  <option value={AGITATION_TYPES.STANDARD}>
                    {t("timer.stageCard.standard")}
                  </option>
                  <option value={AGITATION_TYPES.ROTARY}>
                    {t("timer.stageCard.rotary")}
                  </option>
                  <option value={AGITATION_TYPES.STAND}>
                    {t("timer.stageCard.none")}
                  </option>
                </select>
              </div>

              {/* STANDARD */}
              {params.agitationType === AGITATION_TYPES.STANDARD && (
                <>
                  <div className="col-md-6">
                    <label className="form-label">{t("timer.stageCard.interval")}</label>
                    <input
                      type="number"
                      className="form-control"
                      value={params.agitation?.interval ?? ""}
                      onChange={onIntervalChange}
                      min="5"
                      max="300"
                      placeholder="60"
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label">{t("timer.stageCard.duration")}</label>
                    <input
                      type="number"
                      className="form-control"
                      value={params.agitation?.duration ?? ""}
                      onChange={onDurationChange}
                      min="3"
                      max="60"
                      placeholder="10"
                    />
                  </div>

                  {showFirstLastMinute && (
                    <>
                      <div className="col-md-6">
                        <label className="form-label">{t("timer.stageCard.firstMinute")}</label>
                        <input
                          type="number"
                          className="form-control"
                          value={params.agitation?.firstMinute ?? ""}
                          onChange={onFirstMinuteChange}
                          min="5"
                          max="60"
                          placeholder="30"
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label">{t("timer.stageCard.lastMinute")}</label>
                        <input
                          type="number"
                          className="form-control"
                          value={params.agitation?.lastMinute ?? ""}
                          onChange={onLastMinuteChange}
                          min="5"
                          max="60"
                          placeholder="15"
                        />
                      </div>
                    </>
                  )}
                </>
              )}

              {/* ROTARY */}
              {params.agitationType === AGITATION_TYPES.ROTARY && (
                <div className="col-12">
                  <div className="alert alert-info mb-0 py-2">
                    {t("timer.stageCard.noneHint")}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

StageCard.propTypes = {
  stageKey: PropTypes.string.isRequired,
  params: PropTypes.shape({
    name: PropTypes.string,
    description: PropTypes.string,
    enabled: PropTypes.bool,
    minutes: PropTypes.number,
    seconds: PropTypes.number,
    agitationType: PropTypes.string,
    agitation: PropTypes.object,
  }).isRequired,
  toggleStage: PropTypes.func.isRequired,
  handleChange: PropTypes.func.isRequired,
  handleAgitationChange: PropTypes.func.isRequired,
  handleAgitationTypeChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
};

export default React.memo(StageCard);