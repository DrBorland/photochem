// frontend/src/components/TimerStagesView/TimerStagesView.js
import { useTranslation } from "react-i18next";
import { formatStageTime } from "../../utils/timeUtils";
import { getStageName } from "../../utils/timerConstants";

const formatAgitation = (stage, t) => {
  if (stage.agitationType === "stand")
    return t("recipeDetail.agitationModes.none");
  if (stage.agitationType === "rotary")
    return t("recipeDetail.agitationModes.rotary");
  if (stage.agitationType === "standard" && stage.agitation) {
    const a = stage.agitation;
    const parts = [];
    if (a.firstMinute)
      parts.push(
        t("recipeDetail.agitationModes.firstMinute", {
          seconds: a.firstMinute,
        })
      );
    if (a.interval)
      parts.push(
        t("recipeDetail.agitationModes.interval", { seconds: a.interval })
      );
    if (a.duration)
      parts.push(
        t("recipeDetail.agitationModes.duration", { seconds: a.duration })
      );
    if (a.lastMinute)
      parts.push(
        t("recipeDetail.agitationModes.lastMinute", {
          seconds: a.lastMinute,
        })
      );
    return t("recipeDetail.agitationModes.standard", {
      parts: parts.join(", "),
    });
  }
  return "—";
};

// Визуализация этапов таймера: мобильные карточки + десктопная таблица.
// Используется в карточке рецепта и в модалке «Мои пресеты» таймера.
const TimerStagesView = ({
  stages = [],
  autoAdvance = false,
  advanceDelay = 5,
}) => {
  const { t } = useTranslation();
  const enabledStages = (stages || []).filter(
    (stage) => stage.enabled !== false
  );

  if (enabledStages.length === 0) return null;

  return (
    <>
      {/* Мобильные: карточки */}
      <div className="d-lg-none">
        {enabledStages.map((stage, idx) => (
          <div
            key={stage.key || idx}
            className="py-3 stage-card-mobile"
            style={{
              borderBottom:
                idx < enabledStages.length - 1
                  ? "1px solid var(--border-color)"
                  : "none",
            }}
          >
            <div className="d-flex justify-content-between align-items-start mb-1">
              <div className="me-2">
                <span className="text-muted me-2">{idx + 1}.</span>
                <span className="fw-semibold">
                  {getStageName(stage.key, stage.name)}
                </span>
              </div>
              <span className="fw-bold text-primary text-nowrap">
                {formatStageTime(stage.minutes, stage.seconds)}
              </span>
            </div>
            <div className="small text-muted">
              {formatAgitation(stage, t)}
            </div>
          </div>
        ))}
      </div>

      {/* Десктоп: таблица */}
      <div className="d-none d-lg-block">
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead>
              <tr>
                <th style={{ width: "30px" }}>
                  {t("recipeDetail.number")}
                </th>
                <th>{t("recipeDetail.stage")}</th>
                <th style={{ width: "100px" }}>{t("recipeDetail.time")}</th>
                <th>{t("recipeDetail.agitation")}</th>
              </tr>
            </thead>
            <tbody>
              {enabledStages.map((stage, idx) => (
                <tr key={stage.key || idx}>
                  <td className="text-muted">{idx + 1}</td>
                  <td className="fw-semibold">
                    {getStageName(stage.key, stage.name)}
                  </td>
                  <td>
                    <span className="fw-bold text-primary">
                      {formatStageTime(stage.minutes, stage.seconds)}
                    </span>
                  </td>
                  <td className="small text-muted">
                    {formatAgitation(stage, t)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {autoAdvance && (
        <div className="mt-3">
          <span className="badge badge-soft-info">
            {t("recipeDetail.autoAdvance", {
              delay: advanceDelay,
            })}
          </span>
        </div>
      )}
    </>
  );
};

export default TimerStagesView;
