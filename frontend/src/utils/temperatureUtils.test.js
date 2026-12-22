// frontend\src\utils\temperatureUtils.test.js
import { timeRatio, applyTemperatureToStages } from "./temperatureUtils";

describe("temperatureUtils", () => {
  test("timeRatio возвращает 1 при одинаковой температуре", () => {
    expect(timeRatio(20, 20)).toBe(1);
  });

  test("timeRatio уменьшает время при повышении температуры", () => {
    expect(timeRatio(20, 30, 2)).toBeCloseTo(0.5, 5);
  });

  test("applyTemperatureToStages корректирует только проявитель", () => {
    const stages = [
      { key: "developer", minutes: 10, seconds: 0 },
      { key: "fixer", minutes: 5, seconds: 0 },
    ];

    const result = applyTemperatureToStages(stages, 20, 30, { q10: 2 });

    expect(result[0].minutes).toBe(5);
    expect(result[0].seconds).toBe(0);
    expect(result[1]).toEqual(stages[1]);
  });

  test("applyTemperatureToStages поддерживает firstDeveloper (E-6)", () => {
    const stages = [{ key: "firstDeveloper", minutes: 6, seconds: 0 }];
    const result = applyTemperatureToStages(stages, 20, 20);

    expect(result).toBe(stages);
  });
});