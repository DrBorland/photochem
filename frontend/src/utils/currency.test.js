// frontend/src/utils/currency.test.js
import { describe, expect, test } from "vitest";
import {
  DEFAULT_CURRENCY,
  formatCurrency,
  normalizeCurrency,
} from "./currency";

describe("currency formatting", () => {
  test("normalizes unsupported codes", () => {
    expect(normalizeCurrency("USD")).toBe("USD");
    expect(normalizeCurrency("GBP")).toBe(DEFAULT_CURRENCY);
    expect(normalizeCurrency(null)).toBe(DEFAULT_CURRENCY);
  });

  test("formats values with the selected currency", () => {
    expect(formatCurrency(1234.5, "RUB", "ru-RU")).toContain("1");
    expect(formatCurrency(1234.5, "RUB", "ru-RU")).toMatch(/₽|RUB/);
    expect(formatCurrency(10, "USD", "en-US")).toMatch(/\$|USD/);
  });
});
