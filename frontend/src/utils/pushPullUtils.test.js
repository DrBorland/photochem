// frontend/src/utils/pushPullUtils.test.js
import { describe, expect, test } from "vitest";

import {
  applyPushToDuration,
  applyPushToStages,
  exposureIndexForStops,
  formatPushStops,
  PUSH_FACTORS,
  pushTimeRatio,
  stopsFromExposureIndex,
} from "./pushPullUtils";

describe("stopsFromExposureIndex", () => {
  test("EI равен ISO — стопов нет", () => {
    expect(stopsFromExposureIndex(400, 400)).toBe(0);
  });

  test("каждый шаг вдвое — один стоп", () => {
    expect(stopsFromExposureIndex(400, 800)).toBe(1);
    expect(stopsFromExposureIndex(400, 1600)).toBe(2);
    expect(stopsFromExposureIndex(400, 3200)).toBe(3);
  });

  test("pull — отрицательные стопы", () => {
    expect(stopsFromExposureIndex(400, 200)).toBe(-1);
    expect(stopsFromExposureIndex(400, 100)).toBe(-2);
  });

  test("дробные и нестандартные EI округляются до 0.1", () => {
    // 1000/400 = 2.5 стопа ровно
    expect(stopsFromExposureIndex(400, 1000)).toBe(1.3);
    expect(stopsFromExposureIndex(100, 125)).toBe(0.3);
  });

  test("невалидный ввод — null", () => {
    expect(stopsFromExposureIndex(0, 800)).toBeNull();
    expect(stopsFromExposureIndex(400, 0)).toBeNull();
    expect(stopsFromExposureIndex(-400, 800)).toBeNull();
    expect(stopsFromExposureIndex("abc", 800)).toBeNull();
    expect(stopsFromExposureIndex(null, 800)).toBeNull();
    expect(stopsFromExposureIndex(400, undefined)).toBeNull();
  });
});

describe("exposureIndexForStops", () => {
  test("обратен stopsFromExposureIndex", () => {
    expect(exposureIndexForStops(400, 2)).toBe(1600);
    expect(exposureIndexForStops(400, -1)).toBe(200);
    expect(exposureIndexForStops(400, 0)).toBe(400);
  });

  test("невалидный ввод — null", () => {
    expect(exposureIndexForStops(0, 2)).toBeNull();
    expect(exposureIndexForStops(400, NaN)).toBeNull();
  });
});

describe("pushTimeRatio", () => {
  test("без стопов — 1", () => {
    expect(pushTimeRatio(0)).toBe(1);
  });

  test("обычный push 1.4: 1, 2, 3 стопа", () => {
    expect(pushTimeRatio(1, 1.4)).toBeCloseTo(1.4, 6);
    expect(pushTimeRatio(2, 1.4)).toBeCloseTo(1.96, 6);
    expect(pushTimeRatio(3, 1.4)).toBeCloseTo(2.744, 6);
  });

  test("пресеты мягкий/жёсткий", () => {
    expect(pushTimeRatio(2, PUSH_FACTORS.soft)).toBeCloseTo(1.69, 6);
    expect(pushTimeRatio(2, PUSH_FACTORS.hard)).toBeCloseTo(2.25, 6);
  });

  test("pull уменьшает время", () => {
    expect(pushTimeRatio(-1, 1.4)).toBeCloseTo(1 / 1.4, 6);
    expect(pushTimeRatio(-2, 1.4)).toBeCloseTo(1 / 1.96, 6);
  });

  test("коэффициент ≤ 1 игнорируется", () => {
    expect(pushTimeRatio(2, 1)).toBe(1);
    expect(pushTimeRatio(2, 0.5)).toBe(1);
    expect(pushTimeRatio(2, "abc")).toBe(1);
  });
});

describe("applyPushToDuration", () => {
  test("9:30 на push +1 при 1.4 → 13:18", () => {
    // 570 c * 1.4 = 798 c = 13:18
    expect(applyPushToDuration("9:30", 1, 1.4)).toBe("13:18");
  });

  test("push +2 при 1.4 → 18:37", () => {
    // 570 * 1.96 = 1117.2 → 1117 c = 18:37
    expect(applyPushToDuration("9:30", 2, 1.4)).toBe("18:37");
  });

  test("pull −1 при 1.4 сокращает время", () => {
    // 570 / 1.4 = 407.14 → 407 c = 6:47
    expect(applyPushToDuration("9:30", -1, 1.4)).toBe("6:47");
  });

  test("без стопов время не меняется", () => {
    expect(applyPushToDuration("8:00", 0)).toBe("8:00");
  });

  test("принимает десятичные минуты", () => {
    expect(applyPushToDuration(10, 1, 1.4)).toBe("14:00");
  });

  test("непонятное время возвращается как есть", () => {
    expect(applyPushToDuration("", 1)).toBe("");
    expect(applyPushToDuration("abc", 1)).toBe("abc");
    expect(applyPushToDuration(null, 1)).toBe(null);
  });
});

describe("applyPushToStages", () => {
  const stages = [
    { key: "preSoak", minutes: 1, seconds: 0 },
    { key: "developer", minutes: 9, seconds: 30 },
    { key: "stop", minutes: 1, seconds: 0 },
    { key: "fixer", minutes: 5, seconds: 0 },
  ];

  test("меняет только проявитель", () => {
    const result = applyPushToStages(stages, 1, 1.4);

    expect(result[1]).toMatchObject({ key: "developer", minutes: 13, seconds: 18 });
    expect(result[0]).toBe(stages[0]);
    expect(result[2]).toBe(stages[2]);
    expect(result[3]).toBe(stages[3]);
  });

  test("поддерживает firstDeveloper (E-6)", () => {
    const e6 = [{ key: "firstDeveloper", minutes: 6, seconds: 0 }];
    const result = applyPushToStages(e6, 1, 1.4);

    expect(result[0]).toMatchObject({ minutes: 8, seconds: 24 });
  });

  test("без стопов возвращает исходный массив", () => {
    expect(applyPushToStages(stages, 0)).toBe(stages);
  });

  test("не массив — возвращает как есть", () => {
    expect(applyPushToStages(null, 1)).toBeNull();
  });
});

describe("formatPushStops", () => {
  test("подписывает стопы", () => {
    expect(formatPushStops(2)).toBe("+2");
    expect(formatPushStops(-1)).toBe("−1");
    expect(formatPushStops(1.3)).toBe("+1.3");
  });

  test("ноль и мусор — пустая строка", () => {
    expect(formatPushStops(0)).toBe("");
    expect(formatPushStops(null)).toBe("");
    expect(formatPushStops("abc")).toBe("");
  });
});
