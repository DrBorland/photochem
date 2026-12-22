// frontend/src/utils/timerRunStorage.js
export const TIMER_RUN_STORAGE_KEY = "photochem_devtimer_run_v1";

export const loadTimerRun = () => {
  try {
    const raw = window.sessionStorage.getItem(TIMER_RUN_STORAGE_KEY);
    if (!raw) return null;

    const run = JSON.parse(raw);
    if (!run || !Array.isArray(run.stages) || run.stages.length === 0) {
      return null;
    }
    return run;
  } catch (error) {
    console.warn("Failed to load saved timer run:", error);
    return null;
  }
};

export const saveTimerRun = (run) => {
  try {
    window.sessionStorage.setItem(
      TIMER_RUN_STORAGE_KEY,
      JSON.stringify({ ...run, version: 1, savedAt: Date.now() })
    );
  } catch (error) {
    console.warn("Failed to save timer run:", error);
  }
};

export const clearTimerRun = () => {
  try {
    window.sessionStorage.removeItem(TIMER_RUN_STORAGE_KEY);
  } catch (error) {
    console.warn("Failed to clear saved timer run:", error);
  }
};

// Остаток текущего этапа по сохранённым меткам времени. Если процесс ещё не
// запускался (startTimestamp нет) — возвращается полная длительность этапа.
export const remainingSecondsFromRun = (stage, run, now = Date.now()) => {
  if (!stage) return 0;
  const total = (stage.minutes || 0) * 60 + (stage.seconds || 0);
  if (!run || !run.startTimestamp) return total;

  const pausedTime = run.pauseTimestamp
    ? (run.totalPausedTime || 0) + Math.max(0, now - run.pauseTimestamp)
    : run.totalPausedTime || 0;
  const elapsed = Math.max(
    0,
    Math.floor((now - run.startTimestamp - pausedTime) / 1000)
  );
  return Math.max(0, total - elapsed);
};
