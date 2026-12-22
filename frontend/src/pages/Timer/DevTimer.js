// frontend\src\pages\DevTimer.js
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { getProcessTypeLabel, getStageDescription, getStageName } from "../../utils/timerConstants";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import HelpLink from "../../components/HelpLink";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useBeforeUnload } from "../../hooks/useUnsavedChanges";
import UnsavedChangesGuard from "../../components/UnsavedChangesGuard";
import {
  clearTimerRun,
  loadTimerRun,
  remainingSecondsFromRun,
  saveTimerRun,
} from "../../utils/timerRunStorage";
import {
  BiArrowBack,
  BiPlay,
  BiPause,
  BiSkipNext,
  BiCheckCircle,
  BiInfoCircle,
} from "react-icons/bi";

const AGITATION_TYPES = {
  STANDARD: "standard",
  ROTARY: "rotary",
  STAND: "stand",
};

// Названия процессов берём из общего словаря типов (`recipes.processTypes.*`
// через getProcessTypeLabel), чтобы таймер и карточки рецептов показывали
// одинаковые ярлыки. Здесь — только описания для кнопки «i» в таймере.
const PROCESS_TYPE_DESCRIPTIONS = {
  bw: "timer.processDescriptions.bw",
  bw_reversal: "timer.processDescriptions.bw_reversal",
  e6: "timer.processDescriptions.e6",
  c41: "timer.processDescriptions.c41",
};

const getEnabledStages = (stages) =>
  (stages || []).filter((stage) => stage.enabled);

const DevTimer = () => {
  const { t } = useTranslation();
  usePageTitle("timer.run.title");
  const { state } = useLocation();
  const navigate = useNavigate();

  // После reload или падения вкладки location.state может не содержать
  // этапов — тогда поднимаем сохранённый процесс из sessionStorage.
  const savedRun = useMemo(() => {
    const saved = loadTimerRun();
    if (!saved) return null;
    const enabled = getEnabledStages(saved.stages);
    if (!enabled.length) return null;
    const index = Number(saved.activeStageIndex) || 0;
    if (index < 0 || index >= enabled.length) return null;
    return saved;
  }, []);

  const initialStages = savedRun?.stages?.length
    ? savedRun.stages
    : state?.stages;
  const initialActiveStages = getEnabledStages(initialStages);
  const initialActiveStageIndex = savedRun?.activeStageIndex ?? 0;
  const initialStage = initialActiveStages[initialActiveStageIndex];

  const [timeLeft, setTimeLeft] = useState(() =>
    remainingSecondsFromRun(initialStage, savedRun)
  );
  const [activeStageIndex, setActiveStageIndex] = useState(
    initialActiveStageIndex
  );
  // Пока открыт вопрос «Продолжить процесс?», таймер стоит; если до reload
  // процесс шёл, после подтверждения он догонит время по startTimestamp.
  const [isRunning, setIsRunning] = useState(false);
  const [startTimestamp, setStartTimestamp] = useState(() =>
    savedRun ? savedRun.startTimestamp ?? null : null
  );
  const [pauseTimestamp, setPauseTimestamp] = useState(() =>
    savedRun ? savedRun.pauseTimestamp ?? null : null
  );
  const [totalPausedTime, setTotalPausedTime] = useState(() =>
    savedRun ? savedRun.totalPausedTime || 0 : 0
  );
  const [autoAdvanceEnabled] = useState(() =>
    savedRun ? Boolean(savedRun.autoAdvance) : Boolean(state?.autoAdvance)
  );
  const [autoAdvanceDelay] = useState(() =>
    Number(savedRun?.advanceDelay ?? state?.advanceDelay) || 5
  );
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState(0);
  const [autoAdvancePaused, setAutoAdvancePaused] = useState(() =>
    savedRun ? Boolean(savedRun.autoAdvancePaused) : false
  );
  const [agitationActive, setAgitationActive] = useState(false);
  const [showProcessInfo, setShowProcessInfo] = useState(false);
  const [resumePrompt, setResumePrompt] = useState(() => Boolean(savedRun));

  const timerRef = useRef(null);
  const agitationTimerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);
  const skipInitialResetRef = useRef(true);
  const agitStartAudioRef = useRef(null);
  const timerStopAudioRef = useRef(null);
  const agitStopAudioRef = useRef(null);

  const lastAgitationStart = useRef(0);
  const firstMinuteAgitationDone = useRef(false);
  const lastMinuteAgitationDone = useRef(false);
  const agitationRunning = useRef(false);
  const firedAgitationPoints = useRef(new Set());
  const audioUnlocked = useRef(false);

  // ===== Аудио =====
  useEffect(() => {
    const initAudio = (ref) => {
      if (ref.current) {
        ref.current.preload = "auto";
        ref.current.load();
      }
    };
    initAudio(agitStartAudioRef);
    initAudio(timerStopAudioRef);
    initAudio(agitStopAudioRef);
    return () => {
      [agitStartAudioRef, timerStopAudioRef, agitStopAudioRef].forEach((ref) => {
        if (ref.current) {
          ref.current.pause();
          ref.current = null;
        }
      });
    };
  }, []);

  const safePlayAudio = useCallback((ref) => {
    if (!ref.current) return;
    try {
      ref.current.currentTime = 0;
      ref.current.play().catch((e) => {
        console.log("Audio play interrupted:", e);
        setTimeout(() => {
          ref.current?.play().catch((e2) => console.log("Retry failed:", e2));
        }, 300);
      });
    } catch (e) {
      console.error("Audio play error:", e);
    }
  }, []);

  const unlockAudio = useCallback(async () => {
    if (audioUnlocked.current) return;
    const refs = [agitStartAudioRef, timerStopAudioRef, agitStopAudioRef];
    await Promise.all(
      refs.map((ref) => {
        if (!ref.current) return Promise.resolve();
        const el = ref.current;
        el.volume = 0;
        return el
          .play()
          .then(() => {
            el.pause();
            el.currentTime = 0;
            el.volume = 1;
          })
          .catch(() => {
            el.volume = 1;
          });
      })
    );
    audioUnlocked.current = true;
    console.log("[audio] unlocked");
  }, []);

  useEffect(() => {
    const handler = () => {
      unlockAudio();
    };
    document.addEventListener("click", handler, { once: true });
    document.addEventListener("touchstart", handler, { once: true });
    return () => {
      document.removeEventListener("click", handler);
      document.removeEventListener("touchstart", handler);
    };
  }, [unlockAudio]);

  // ===== Wake Lock =====
  useEffect(() => {
    let wakeLock = null;

    const acquire = async () => {
      if (!isRunning) return;
      if (!("wakeLock" in navigator)) {
        console.warn("[wakeLock] not supported");
        return;
      }
      try {
        wakeLock = await navigator.wakeLock.request("screen");
        console.log("[wakeLock] acquired");
        wakeLock.addEventListener("release", () => {
          console.log("[wakeLock] released");
        });
      } catch (e) {
        console.warn("[wakeLock] failed:", e);
      }
    };

    if (isRunning) acquire();

    const onVisibility = () => {
      if (document.visibilityState === "visible" && isRunning) {
        acquire();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
        wakeLock = null;
      }
    };
  }, [isRunning]);

  // ===== Stage data =====
  const activeStages = useMemo(() => {
    return getEnabledStages(initialStages).map((stage) => ({
      ...stage,
      agitationType: stage.agitationType || AGITATION_TYPES.STANDARD,
      agitation:
        stage.agitationType !== AGITATION_TYPES.STAND
          ? stage.agitation
          : null,
    }));
  }, [initialStages]);

  const currentStage = activeStages[activeStageIndex];
  const isLastStage = activeStageIndex === activeStages.length - 1;
  const processType = savedRun?.processType || state?.processType || "bw";

  const totalStageTime = useMemo(() => {
    return (currentStage?.minutes * 60 || 0) + (currentStage?.seconds || 0);
  }, [currentStage]);

  // Процесс считается идущим, пока таймер запущен, стоит на паузе или уже
  // продвинулся по этапам и ждёт перехода на следующий. До первого старта
  // защита молчит: терять ещё нечего.
  const timerRunning =
    Boolean(currentStage) &&
    (isRunning || startTimestamp !== null || activeStageIndex > 0);

  // Намеренное завершение процесса спрашивать не должно. Признак живёт в ref:
  // он выставляется в том же обработчике, который вызывает navigate, — состояние
  // к этому моменту ещё не перерисовано, и блокировщик увидел бы старое значение.
  const processCompletedRef = useRef(false);

  useBeforeUnload(timerRunning && !resumePrompt);

  // Сохраняем прогресс в sessionStorage, пока процесс идёт. Пока открыт вопрос
  // о продолжении, снимок не перезаписываем — иначе потеряли бы isRunning.
  useEffect(() => {
    if (
      !currentStage ||
      !timerRunning ||
      resumePrompt ||
      processCompletedRef.current
    ) {
      return;
    }

    saveTimerRun({
      stages: getEnabledStages(initialStages),
      processType,
      autoAdvance: autoAdvanceEnabled,
      advanceDelay: autoAdvanceDelay,
      activeStageIndex,
      startTimestamp,
      pauseTimestamp,
      totalPausedTime,
      isRunning,
      autoAdvancePaused,
    });
  }, [
    currentStage,
    timerRunning,
    resumePrompt,
    initialStages,
    processType,
    autoAdvanceEnabled,
    autoAdvanceDelay,
    activeStageIndex,
    startTimestamp,
    pauseTimestamp,
    totalPausedTime,
    isRunning,
    autoAdvancePaused,
  ]);

  const calculateElapsedTime = useCallback(() => {
    if (!startTimestamp) return 0;
    const now = Date.now();
    const pausedTime = pauseTimestamp
      ? totalPausedTime + (now - pauseTimestamp)
      : totalPausedTime;
    return Math.floor((now - startTimestamp - pausedTime) / 1000);
  }, [startTimestamp, pauseTimestamp, totalPausedTime]);

  // ===== Agitation =====
  const playTimerStopSound = useCallback(() => {
    safePlayAudio(timerStopAudioRef);
  }, [safePlayAudio]);

  const stopAgitation = useCallback(() => {
    if (!agitationRunning.current) return;
    console.log(`Агитация закончилась в ${new Date().toLocaleTimeString()}`);
    agitationRunning.current = false;
    setAgitationActive(false);
    clearTimeout(agitationTimerRef.current);
    safePlayAudio(agitStopAudioRef);
  }, [safePlayAudio]);

  const startAgitation = useCallback(
    (duration) => {
      if (
        agitationRunning.current ||
        !currentStage ||
        currentStage.agitationType === AGITATION_TYPES.STAND
      ) {
        return;
      }
      const dur = Math.max(1, Math.floor(duration));
      console.log(
        `Агитация началась в ${new Date().toLocaleTimeString()}, duration: ${dur}s`
      );
      agitationRunning.current = true;
      setAgitationActive(true);
      lastAgitationStart.current = Date.now();
      safePlayAudio(agitStartAudioRef);
      agitationTimerRef.current = setTimeout(() => {
        stopAgitation();
      }, dur * 1000);
    },
    [stopAgitation, currentStage, safePlayAudio]
  );

  // ===== Reset =====
  const resetTimer = useCallback(() => {
    clearInterval(timerRef.current);
    clearTimeout(agitationTimerRef.current);
    clearInterval(autoAdvanceTimerRef.current);
    setIsRunning(false);
    setStartTimestamp(null);
    setPauseTimestamp(null);
    setTotalPausedTime(0);
    setTimeLeft(totalStageTime);
    setAgitationActive(false);
    setAutoAdvanceCountdown(0);
    setAutoAdvancePaused(false); // NEW
    lastAgitationStart.current = 0;
    firstMinuteAgitationDone.current = false;
    lastMinuteAgitationDone.current = false;
    agitationRunning.current = false;
    firedAgitationPoints.current.clear();
  }, [totalStageTime]);

  useEffect(() => {
    if (!currentStage) {
      navigate("/timer-setup");
      return;
    }
    // При первом рендере не сбрасываем восстановленный из sessionStorage
    // прогресс; resetTimer нужен только при переходе на следующий этап.
    if (skipInitialResetRef.current) {
      skipInitialResetRef.current = false;
      return;
    }
    resetTimer();
  }, [currentStage, navigate, resetTimer]);

  // ===== Timer control =====
  const startTimer = useCallback(() => {
    if (isRunning || !currentStage) return;

    setAutoAdvancePaused(false); // NEW: ручной старт снимает паузу автоперехода

    const now = Date.now();
    setIsRunning(true);

    console.log(`Таймер запущен: ${new Date(now).toLocaleTimeString()}`);
    console.log(`  Длительность этапа: ${totalStageTime} сек`);
    console.log(`  Тип агитации: ${currentStage.agitationType}`);

    let elapsedAfterStart = 0;
    if (pauseTimestamp) {
      setTotalPausedTime((prev) => prev + (now - pauseTimestamp));
      setPauseTimestamp(null);
      elapsedAfterStart = Math.floor(
        (now - startTimestamp - totalPausedTime - (now - pauseTimestamp)) / 1000
      );
    } else {
      setStartTimestamp(now);
      firstMinuteAgitationDone.current = false;
      lastMinuteAgitationDone.current = false;
      firedAgitationPoints.current.clear();
    }

    setAutoAdvanceCountdown(0);
    clearInterval(autoAdvanceTimerRef.current);

    if (currentStage.agitationType === AGITATION_TYPES.ROTARY) {
      const remaining = totalStageTime - elapsedAfterStart;
      if (remaining > 0) startAgitation(remaining);
    } else if (
      currentStage.agitationType === AGITATION_TYPES.STANDARD &&
      currentStage.agitation?.firstMinute
    ) {
      startAgitation(currentStage.agitation.firstMinute);
      firstMinuteAgitationDone.current = true;
    }
  }, [
    currentStage,
    isRunning,
    pauseTimestamp,
    startTimestamp,
    totalPausedTime,
    totalStageTime,
    startAgitation,
  ]);

  const pauseTimer = useCallback(() => {
    console.log(`Таймер на паузе: ${new Date().toLocaleTimeString()}`);
    clearInterval(timerRef.current);
    clearTimeout(agitationTimerRef.current);
    setIsRunning(false);
    setPauseTimestamp(Date.now());
    if (agitationRunning.current) {
      stopAgitation();
    }
    setAutoAdvanceCountdown(0);
    clearInterval(autoAdvanceTimerRef.current);
  }, [stopAgitation]);

  const handleNext = useCallback(() => {
    setAutoAdvancePaused(false); // NEW: смена этапа снимает паузу автоперехода
    if (isLastStage) {
      console.log("Процесс проявки завершен!");
      // Процесс закончен — это намеренный выход, спрашивать не нужно.
      processCompletedRef.current = true;
      clearTimerRun();
      navigate("/timer-setup");
      toast.success(t("timer.run.completed"));
    } else {
      setActiveStageIndex((prev) => prev + 1);
    }
  }, [isLastStage, navigate, t]);

  // ===== Auto-advance =====
  useEffect(() => {
    if (!autoAdvanceEnabled) return;
    if (autoAdvancePaused) return; // NEW: пауза — ничего не делаем
    if (resumePrompt) return;

    if (
      (activeStageIndex === 0 && !startTimestamp) ||
      (activeStageIndex > 0 && !isRunning && !startTimestamp)
    ) {
      setAutoAdvanceCountdown(autoAdvanceDelay);
      autoAdvanceTimerRef.current = setInterval(() => {
        setAutoAdvanceCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(autoAdvanceTimerRef.current);
            startTimer();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (timeLeft === 0 && !isRunning) {
      setAutoAdvanceCountdown(autoAdvanceDelay);
      autoAdvanceTimerRef.current = setInterval(() => {
        setAutoAdvanceCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(autoAdvanceTimerRef.current);
            handleNext();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => clearInterval(autoAdvanceTimerRef.current);
  }, [
    autoAdvanceEnabled,
    autoAdvancePaused, // NEW
    resumePrompt,
    autoAdvanceDelay,
    activeStageIndex,
    isRunning,
    startTimestamp,
    timeLeft,
    startTimer,
    handleNext,
  ]);

  // ===== Main timer effect =====
    // ===== Main timer effect =====
  // requestAnimationFrame вместо setInterval: не залипает при
  // троттлинге фоновой вкладки и при возврате сразу догоняет время.
  // Throttle до ~4 раз в секунду, чтобы не грузить React 60 fps.
  useEffect(() => {
    if (!isRunning || !currentStage) return;

    let rafId;
    let lastTick = 0;
    const TICK_INTERVAL_MS = 250;

    const tick = () => {
      const now = Date.now();
      if (now - lastTick >= TICK_INTERVAL_MS) {
        lastTick = now;

        const elapsed = calculateElapsedTime();
        const newTimeLeft = Math.max(0, totalStageTime - elapsed);

        if (newTimeLeft <= 0) {
          console.log(`Этап завершён в ${new Date().toLocaleTimeString()}`);
          setTimeLeft(0);
          setIsRunning(false);
          setAgitationActive(false);
          agitationRunning.current = false;
          clearTimeout(agitationTimerRef.current);
          playTimerStopSound();
          return; // rAF больше не запрашиваем — этап завершён
        }

        setTimeLeft(newTimeLeft);

        if (currentStage.agitationType !== AGITATION_TYPES.STAND) {
          if (currentStage.agitationType === AGITATION_TYPES.ROTARY) {
            if (!agitationRunning.current) {
              startAgitation(newTimeLeft);
            }
          } else {
            const { firstMinute, lastMinute, interval, duration } =
              currentStage.agitation || {};

            if (
              firstMinute &&
              !firstMinuteAgitationDone.current &&
              elapsed <= firstMinute
            ) {
              startAgitation(firstMinute);
              firstMinuteAgitationDone.current = true;
            }

            if (
              interval &&
              duration &&
              elapsed > (firstMinute || 0) &&
              newTimeLeft > (lastMinute || 0) + duration
            ) {
              const k = Math.floor((elapsed - (firstMinute || 0)) / interval);
              if (k >= 1) {
                const triggerAt = (firstMinute || 0) + interval * k;
                if (!firedAgitationPoints.current.has(triggerAt)) {
                  firedAgitationPoints.current.add(triggerAt);
                  startAgitation(duration);
                }
              }
            }

            if (
              lastMinute &&
              newTimeLeft <= lastMinute &&
              !lastMinuteAgitationDone.current
            ) {
              startAgitation(newTimeLeft);
              lastMinuteAgitationDone.current = true;
            }
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    isRunning,
    currentStage,
    totalStageTime,
    calculateElapsedTime,
    playTimerStopSound,
    startAgitation,
  ]);

  // ===== Helpers =====
  const formatTime = (time) => {
    const minutes = Math.floor(time / 60);
    const seconds = time % 60;
    return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
  };

  const formatElapsedTime = useCallback(() => {
    return formatTime(calculateElapsedTime());
  }, [calculateElapsedTime]);

  // NEW: те же условия, что у auto-advance effect — показываем паузу только
  // когда автопереход реально ожидается
  const isAutoAdvanceCountdownActive =
    autoAdvanceEnabled &&
    ((activeStageIndex === 0 && !startTimestamp) ||
      (activeStageIndex > 0 && !isRunning && !startTimestamp) ||
      (timeLeft === 0 && !isRunning));

  const renderAgitationParams = () => {
    if (currentStage.agitationType === AGITATION_TYPES.STAND) {
      return (
        <div className="mt-3">
          <p>{t("timer.run.noAgitation")}</p>
        </div>
      );
    }

    const { firstMinute, interval, duration, lastMinute } =
      currentStage.agitation || {};

    return (
      <div className="mt-3">
        <h5>{t("timer.run.agitationParams")}</h5>
        <ul className="list-unstyled">
          <li>
            <strong>{t("timer.run.type")}</strong>{" "}
            {currentStage.agitationType === AGITATION_TYPES.ROTARY
              ? t("timer.run.rotary")
              : t("timer.run.standard")}
          </li>
          {currentStage.agitationType === AGITATION_TYPES.STANDARD && (
            <>
              <li>
                <strong>{t("timer.run.firstAgitation")}</strong>{" "}
                {t("timer.run.seconds", { value: firstMinute })}
              </li>
              <li>
                <strong>{t("timer.run.interval")}</strong>{" "}
                {t("timer.run.every", { value: interval })}
              </li>
              <li>
                <strong>{t("timer.run.duration")}</strong>{" "}
                {t("timer.run.seconds", { value: duration })}
              </li>
              <li>
                <strong>{t("timer.run.finalAgitation")}</strong>{" "}
                {t("timer.run.lastSeconds", { value: lastMinute })}
              </li>
            </>
          )}
          {currentStage.agitationType === AGITATION_TYPES.ROTARY && (
            <li>
              <strong>{t("timer.run.continuous")}</strong>{" "}
              {t("timer.run.continuousAll")}
            </li>
          )}
        </ul>
      </div>
    );
  };

  const renderProcessInfo = () => {
    const descriptionKey = PROCESS_TYPE_DESCRIPTIONS[processType];
    const processName = descriptionKey
      ? getProcessTypeLabel(t, processType)
      : t("timer.run.unknownProcess");
    const processDescription = descriptionKey ? t(descriptionKey) : "";
    return (
      <div className="position-relative">
        <button
          className="btn btn-sm btn-outline-primary"
          onClick={() => setShowProcessInfo(!showProcessInfo)}
        >
          <BiInfoCircle className="me-1" />
          {processName}
        </button>
        {showProcessInfo && (
          <div
            className="position-absolute p-3 border rounded shadow-sm mt-1"
            style={{
              zIndex: 1000,
              minWidth: "250px",
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            <h6 style={{ color: "var(--text-primary)" }}>{processName}</h6>
            <p style={{ color: "var(--text-primary)" }}>
              {processDescription}
            </p>
            <button
              className="btn btn-sm btn-outline-primary"
              onClick={() => setShowProcessInfo(false)}
              style={{
                color: "var(--btn-outline-primary-color)",
                borderColor: "var(--btn-outline-primary-border)",
              }}
            >
              {t("timer.run.close")}
            </button>
          </div>
        )}
      </div>
    );
  };

  const handleResumeProcess = useCallback(async () => {
    await unlockAudio();
    setResumePrompt(false);
    if (savedRun?.isRunning) {
      setIsRunning(true);
    }
  }, [savedRun, unlockAudio]);

  const handleRestartProcess = useCallback(() => {
    clearTimerRun();
    setResumePrompt(false);
    clearInterval(timerRef.current);
    clearTimeout(agitationTimerRef.current);
    clearInterval(autoAdvanceTimerRef.current);
    setIsRunning(false);
    setStartTimestamp(null);
    setPauseTimestamp(null);
    setTotalPausedTime(0);
    setActiveStageIndex(0);
    setAutoAdvancePaused(false);
    setAutoAdvanceCountdown(0);
    setAgitationActive(false);
    lastAgitationStart.current = 0;
    firstMinuteAgitationDone.current = false;
    lastMinuteAgitationDone.current = false;
    agitationRunning.current = false;
    firedAgitationPoints.current.clear();
    const firstStage = activeStages[0];
    setTimeLeft(
      firstStage
        ? (firstStage.minutes || 0) * 60 + (firstStage.seconds || 0)
        : 0
    );
  }, [activeStages]);

  const handleResumeToSetup = useCallback(() => {
    clearTimerRun();
    setResumePrompt(false);
    processCompletedRef.current = true;
    navigate("/timer-setup");
  }, [navigate]);

  if (!currentStage) return null;

  const handleButtonClick = async () => {
    await unlockAudio();

    if (timeLeft === 0) {
      handleNext();
    } else {
      isRunning ? pauseTimer() : startTimer();
    }
  };

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <button
          className="btn btn-secondary"
          onClick={() => {
            // Пока процесс идёт, спрашивает защита: сброс до перехода обнулил
            // бы отсчёт даже в случае «Остаться». Сбрасываем, только когда
            // терять уже нечего.
            if (!timerRunning) {
              resetTimer();
              clearTimerRun();
            }
            navigate("/timer-setup");
          }}
        >
          <BiArrowBack className="me-1" /> {t("timer.run.backToSetup")}
        </button>
        <div className="d-flex align-items-center gap-2">
          {renderProcessInfo()}
          <HelpLink article="timer" />
        </div>
      </div>

      <div className="card shadow">
        <div className="card-body">
          {(() => {
            const stageProgress =
              totalStageTime > 0 ? 1 - timeLeft / totalStageTime : 0;
            const overallPercent = Math.min(
              100,
              Math.max(
                0,
                ((activeStageIndex + stageProgress) * 100) / activeStages.length
              )
            );
            return (
              <>
                <div className="d-flex justify-content-between align-items-baseline mb-1 small">
                  <span
                    className="fw-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {t("timer.run.stageOf", {
                      current: activeStageIndex + 1,
                      total: activeStages.length,
                    })}
                  </span>
                  <span className="text-muted">
                    {overallPercent.toFixed(0)}%
                  </span>
                </div>
                <div
                  className="progress mb-4"
                  style={{ height: "16px" }}
                  role="progressbar"
                  aria-valuenow={Math.round(overallPercent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={t("timer.run.stageOf", {
                    current: activeStageIndex + 1,
                    total: activeStages.length,
                  })}
                >
                  <div
                    className="progress-bar"
                    style={{ width: `${overallPercent.toFixed(2)}%` }}
                  />
                </div>
              </>
            );
          })()}

          <div className="row">
            <div className="col-md-6">
              <h2 className="mb-3" style={{ color: "var(--text-primary)" }}>
                {getStageName(currentStage.key, currentStage.name)}
              </h2>
              <p className="text-muted">
                {getStageDescription(currentStage.key, currentStage.description)}
              </p>

              <div className="mt-3">
                <h5 style={{ color: "var(--text-primary)" }}>
                  {t("timer.run.stageDuration")}
                </h5>
                <p style={{ color: "var(--text-primary)" }}>
                  {formatTime(totalStageTime)}
                </p>
              </div>

              {renderAgitationParams()}
            </div>

            <div className="col-md-6">
              <div className="text-center mb-4">
                <div className="display-2 fw-bold mb-2">
                  <span className={agitationActive ? "agitation-active" : ""}>
                    {formatTime(timeLeft)}
                  </span>
                </div>
                <p className="text-muted">
                  {t("timer.run.elapsed", { value: formatElapsedTime() })}
                </p>

                {agitationActive && (
                  <div className="alert alert-danger d-inline-block">
                    {currentStage.agitationType === AGITATION_TYPES.ROTARY
                      ? t("timer.run.constantAgitation")
                      : t("timer.run.agitate")}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="d-flex justify-content-center gap-3">
            <button
              className="btn btn-primary px-4 py-2"
              onClick={handleButtonClick}
            >
              {timeLeft === 0 ? (
                isLastStage ? (
                  <>
                    <BiCheckCircle className="me-1" /> {t("timer.run.finish")}
                  </>
                ) : (
                  <>
                    <BiSkipNext className="me-1" /> {t("timer.run.nextStage")}
                  </>
                )
              ) : isRunning ? (
                <>
                  <BiPause className="me-1" /> {t("timer.run.pause")}
                </>
              ) : (
                <>
                  <BiPlay className="me-1" /> {t("timer.run.start")}
                </>
              )}
            </button>
          </div>

          {/* NEW: блок автоперехода с кнопкой паузы */}
          {isAutoAdvanceCountdownActive && (
            <div className="text-center mt-3">
              {autoAdvancePaused ? (
                <small className="text-muted d-block mb-2">
                  {t("timer.run.autoAdvancePaused")}
                </small>
              ) : autoAdvanceCountdown > 0 ? (
                <small className="text-muted d-block mb-2">
                  {timeLeft === totalStageTime && !startTimestamp
                    ? t("timer.run.autoStartIn", {
                        count: autoAdvanceCountdown,
                      })
                    : t("timer.run.autoNextIn", {
                        count: autoAdvanceCountdown,
                      })}
                </small>
              ) : null}
              <button
                type="button"
                className={`btn btn-sm ${
                  autoAdvancePaused ? "btn-success" : "btn-outline-secondary"
                }`}
                onClick={() => setAutoAdvancePaused((p) => !p)}
              >
                {autoAdvancePaused ? (
                  <>
                    <BiPlay className="me-1" />
                    {t("timer.run.resumeAuto")}
                  </>
                ) : (
                  <>
                    <BiPause className="me-1" />
                    {t("timer.run.pauseAuto")}
                  </>
                )}
              </button>
            </div>
          )}
        </div>
        <ScrollToTopButton />
        {/* Уход с идущего процесса теряет отсчёт этапа — спрашиваем. */}
        <UnsavedChangesGuard
          shouldBlock={() =>
            timerRunning && !resumePrompt && !processCompletedRef.current
          }
          onConfirm={clearTimerRun}
          title={t("unsaved.timerTitle")}
          message={t("unsaved.timerMessage")}
          confirmText={t("unsaved.timerLeave")}
        />
      </div>

      {resumePrompt && savedRun && currentStage && (
        <div
          id="timer-resume-modal"
          className="modal show d-block"
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="timer-resume-title"
          style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title" id="timer-resume-title">
                  {t("timer.run.resumePrompt.title")}
                </h5>
              </div>
              <div className="modal-body">
                <p className="mb-0">
                  {t("timer.run.resumePrompt.message", {
                    stage: getStageName(currentStage.key, currentStage.name),
                    current: activeStageIndex + 1,
                    total: activeStages.length,
                    time: formatTime(timeLeft),
                  })}
                </p>
              </div>
              <div className="modal-footer d-flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={handleResumeToSetup}
                >
                  {t("timer.run.resumePrompt.toSetup")}
                </button>
                <button
                  type="button"
                  className="btn btn-outline-primary"
                  onClick={handleRestartProcess}
                >
                  {t("timer.run.resumePrompt.restart")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleResumeProcess}
                >
                  {t("timer.run.resumePrompt.continue")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <audio
        ref={agitStartAudioRef}
        src="/sounds/agit-start.mp3"
        preload="auto"
      />
      <audio
        ref={timerStopAudioRef}
        src="/sounds/timer-stop.mp3"
        preload="auto"
      />
      <audio
        ref={agitStopAudioRef}
        src="/sounds/agit-stop.mp3"
        preload="auto"
      />
    </div>
  );
};

export default DevTimer;