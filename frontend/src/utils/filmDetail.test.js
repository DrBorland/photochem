// frontend/src/utils/filmDetail.test.js
import { describe, expect, test } from "vitest";
import {
  filmDetails,
  formatFilmFormat,
  formatFilmFormatFull,
} from "./filmDetail";

// Заглушка переводчика: подписи те же, что в ru-словарях.
const LABELS = {
  "films.format.135short": "135 (35мм)",
  "films.format.sheet": "Листовая",
};

const t = (key, options) => {
  if (key === "scans.catalog.table.framesShort") return `${options.count} кд.`;
  return LABELS[key] ?? key;
};

describe("filmDetails", () => {
  test("собирает формат и кадры", () => {
    expect(filmDetails({ film_format: "135", frames: 36 }, t)).toBe(
      "135 (35мм) · 36 кд."
    );
  });

  test("оставляет только формат, если кадры не указаны", () => {
    expect(filmDetails({ film_format: "120", frames: null }, t)).toBe("120");
  });

  test("оставляет только кадры, если формат не указан", () => {
    // Старые записи: формат появился позже, кадры могли заполнить вручную.
    expect(filmDetails({ film_format: "", frames: 8 }, t)).toBe("8 кд.");
  });

  test("не рисует пустую строку у записей без формата и кадров", () => {
    expect(filmDetails({}, t)).toBe("");
  });

  test("переводит листовую плёнку", () => {
    expect(formatFilmFormat("sheet", t)).toBe("Листовая");
  });

  test("числовые коды форматов не переводятся", () => {
    expect(formatFilmFormat("220", t)).toBe("220");
  });

  test("полная подпись формата для фильтров", () => {
    const fullLabels = {
      "films.format.135full": "135 (35 мм)",
      "films.format.sheet": "Листовая",
    };
    const translate = (key) => fullLabels[key];
    expect(formatFilmFormatFull("135", translate)).toBe("135 (35 мм)");
    expect(formatFilmFormatFull("sheet", translate)).toBe("Листовая");
    expect(formatFilmFormatFull("120", translate)).toBe("120");
    expect(formatFilmFormatFull("", translate)).toBe("");
  });
});
