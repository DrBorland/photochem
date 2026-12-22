// frontend/src/utils/scanDisplay.test.js
import { describe, expect, test } from "vitest";
import {
  developerLabParts,
  developerLabText,
  developmentTimeText,
  developmentTypeText,
  eiText,
} from "./scanDisplay";

const t = (key) =>
  ({
    "scans.catalog.filters.home": "Дома",
    "scans.catalog.filters.lab": "Лаборатория",
  }[key] || key);

describe("scanDisplay", () => {
  test("подпись типа проявки", () => {
    expect(developmentTypeText({ development_type: "home" }, t)).toBe("Дома");
    expect(developmentTypeText({ development_type: "lab" }, t)).toBe(
      "Лаборатория"
    );
  });

  test("EI выводится только если указан", () => {
    expect(eiText({ ei: 400 })).toBe("EI 400");
    expect(eiText({ ei: null })).toBe("");
  });

  test("проявитель/лаборатория для дома и лабы", () => {
    expect(
      developerLabText({
        development_type: "home",
        developer: "D-76",
        dilution: "1+50",
      })
    ).toBe("D-76 (1+50)");
    expect(
      developerLabText({ development_type: "home", developer: "" })
    ).toBe("—");
    expect(
      developerLabText({ development_type: "lab", lab_name: "Максилаб" })
    ).toBe("Максилаб");
    expect(developerLabText({ development_type: "lab", lab_name: "" })).toBe(
      "—"
    );
  });

  test("разбирает проявитель и разбавление отдельно от лаборатории", () => {
    expect(
      developerLabParts({
        development_type: "home",
        developer: "D-76",
        dilution: "1+50",
      })
    ).toEqual({ developer: "D-76", dilution: "(1+50)", labName: "" });
    expect(
      developerLabParts({
        development_type: "lab",
        lab_name: "Максилаб",
        developer: "D-76",
      })
    ).toEqual({ developer: "", dilution: "", labName: "Максилаб" });
  });

  test("время проявки только для дома", () => {
    expect(
      developmentTimeText({ development_type: "home", development_time: 8 })
    ).toBe("8:00");
    expect(
      developmentTimeText({ development_type: "lab", development_time: 8 })
    ).toBe("—");
    expect(
      developmentTimeText({ development_type: "home", development_time: null })
    ).toBe("—");
  });
});
