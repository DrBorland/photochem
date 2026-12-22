// frontend/src/utils/filmExpiry.test.js
import { describe, expect, test } from "vitest";
import {
  formatExpiryMonth,
  isExpiredMonth,
  monthFromDate,
  monthPart,
  monthToDate,
  monthToFirstDate,
} from "./filmExpiry";

describe("filmExpiry", () => {
  test("дата превращается в месяц для input[type=month]", () => {
    expect(monthFromDate("2027-05-31")).toBe("2027-05");
    expect(monthFromDate(null)).toBe("");
  });

  test("месяц сохраняется последним днём месяца", () => {
    expect(monthToDate("2027-05")).toBe("2027-05-31");
    // Февраль високосного года — 29 дней.
    expect(monthToDate("2028-02")).toBe("2028-02-29");
    expect(monthToDate("2027-12")).toBe("2027-12-31");
  });

  test("пустой месяц уходит как null, а не пустой строкой", () => {
    expect(monthToDate("")).toBeNull();
    expect(monthToFirstDate("")).toBeNull();
  });

  test("граница фильтра «срок от» — первое число месяца", () => {
    expect(monthToFirstDate("2027-05")).toBe("2027-05-01");
  });

  test("в таблице срок выглядит как ММ/ГГГГ", () => {
    expect(formatExpiryMonth("2027-05-31")).toBe("05/2027");
    expect(formatExpiryMonth("2027-05")).toBe("05/2027");
    expect(formatExpiryMonth("")).toBe("");
  });

  test("плёнка просрочена только после окончания месяца", () => {
    const may2027 = new Date(2027, 4, 15); // 15 мая 2027
    expect(isExpiredMonth("2027-05", may2027)).toBe(false);
    expect(isExpiredMonth("2027-04", may2027)).toBe(true);
    expect(isExpiredMonth("2026-12", may2027)).toBe(true);
    expect(isExpiredMonth(null, may2027)).toBe(false);
  });

  test("последний день месяца ещё не просрочка", () => {
    const lastDay = new Date(2027, 4, 31); // 31 мая 2027
    expect(isExpiredMonth("2027-05", lastDay)).toBe(false);
    const firstOfJune = new Date(2027, 5, 1);
    expect(isExpiredMonth("2027-05", firstOfJune)).toBe(true);
  });

  test("monthPart отбрасывает день", () => {
    expect(monthPart("2027-05-31")).toBe("2027-05");
    expect(monthPart("")).toBe("");
  });
});
