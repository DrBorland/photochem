// frontend\src\utils\timeUtils.test.js
import {
  durationToMinutes,
  formatDuration,
  normalizeDurationInput,
  parseDuration,
} from "./timeUtils";

describe("timeUtils", () => {
  test("форматирует MM:SS", () => {
    expect(formatDuration("8:15")).toBe("8:15");
    expect(formatDuration("8:5")).toBe("8:05");
    expect(formatDuration("8")).toBe("8:00");
  });

  test("трактует число и строку без двоеточия как минуты", () => {
    expect(formatDuration("8.5")).toBe("8:30");
    expect(formatDuration(9.25)).toBe("9:15");
    expect(formatDuration(9.0)).toBe("9:00");
  });

  test("возвращает fallback для пустого/некорректного значения", () => {
    expect(formatDuration(null, "—")).toBe("—");
    expect(formatDuration("", "—")).toBe("—");
    expect(formatDuration("abc", "—")).toBe("—");
  });

  test("переводит MM:SS в десятичные минуты", () => {
    expect(durationToMinutes("8:15")).toBeCloseTo(8.25, 5);
    expect(durationToMinutes("8.5")).toBeCloseTo(8.5, 5);
    expect(durationToMinutes("abc")).toBeNull();
  });

  test("нормализует ввод к MM:SS", () => {
    expect(normalizeDurationInput("8.5")).toBe("8:30");
    expect(normalizeDurationInput("8:15")).toBe("8:15");
  });

  test("parseDuration переносит секунды больше 59 в минуты", () => {
    expect(parseDuration("8:75")).toEqual({ minutes: 9, seconds: 15 });
  });
});