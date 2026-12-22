// frontend/src/utils/timerRunStorage.test.js
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  TIMER_RUN_STORAGE_KEY,
  clearTimerRun,
  loadTimerRun,
  remainingSecondsFromRun,
  saveTimerRun,
} from "./timerRunStorage";

const STAGE = { key: "developer", enabled: true, minutes: 5, seconds: 0 };

describe("timerRunStorage", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  test("сохраняет, читает и очищает run-состояние", () => {
    saveTimerRun({
      stages: [STAGE],
      activeStageIndex: 1,
      startTimestamp: 1000,
      pauseTimestamp: null,
      totalPausedTime: 0,
      isRunning: true,
    });

    expect(loadTimerRun()).toMatchObject({
      stages: [STAGE],
      activeStageIndex: 1,
      startTimestamp: 1000,
      isRunning: true,
      version: 1,
    });

    clearTimerRun();
    expect(loadTimerRun()).toBeNull();
  });

  test("битый JSON не роняет приложение", () => {
    window.sessionStorage.setItem(TIMER_RUN_STORAGE_KEY, "{bad json");
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(loadTimerRun()).toBeNull();
  });

  test("считает остаток с учётом пауз", () => {
    const run = {
      startTimestamp: 10_000,
      pauseTimestamp: null,
      totalPausedTime: 0,
    };

    // Прошло 25 секунд из 5 минут.
    expect(remainingSecondsFromRun(STAGE, run, 35_000)).toBe(275);

    // Пауза 10 секунд не съедает время этапа.
    expect(
      remainingSecondsFromRun(
        STAGE,
        {
          startTimestamp: 10_000,
          pauseTimestamp: 35_000,
          totalPausedTime: 5_000,
        },
        45_000
      )
    ).toBe(280);
  });

  test("без startTimestamp возвращает полную длительность этапа", () => {
    expect(remainingSecondsFromRun(STAGE, null)).toBe(300);
    expect(remainingSecondsFromRun(null, null)).toBe(0);
  });
});
