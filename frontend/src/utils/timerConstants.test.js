// frontend/src/utils/timerConstants.test.js
import { describe, test, expect, afterEach } from "vitest";
import { act } from "@testing-library/react";
import i18n from "../i18n";
import {
  allStages,
  getProcessTypeLabel,
  getStageDescription,
  getStageName,
  PROCESS_TYPE_LABELS,
} from "./timerConstants";

const setLanguage = async (language) => {
  await act(async () => {
    await i18n.changeLanguage(language);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe("названия этапов таймера", () => {
  afterEach(async () => {
    await setLanguage("ru");
  });

  test("переводит названия и описания по ключу этапа", async () => {
    expect(getStageName("developer", allStages.developer.name)).toBe(
      "Проявитель"
    );

    await setLanguage("en");

    expect(getStageName("developer", allStages.developer.name)).toBe(
      "Developer"
    );
    expect(
      getStageDescription("developer", allStages.developer.description)
    ).toBe("Main development stage");
  });

  test("не трогает пользовательское название", async () => {
    await setLanguage("en");

    expect(getStageName("developer", "Мой проявитель")).toBe(
      "Мой проявитель"
    );
  });

  test("переводит «Первый фиксаж» из пресета обращаемого процесса", async () => {
    await setLanguage("en");

    expect(getStageName("fixer", "Первый фиксаж")).toBe("First fixer");
  });
});

describe("тип процесса", () => {
  afterEach(async () => {
    await setLanguage("ru");
  });

  test("getProcessTypeLabel переводит код и не отдаёт сырой ключ", async () => {
    expect(getProcessTypeLabel(i18n.t, "bw")).toBe("Ч/Б");

    await setLanguage("en");

    expect(getProcessTypeLabel(i18n.t, "bw")).toBe("B&W");
    expect(getProcessTypeLabel(i18n.t, "custom")).toBe("custom");
  });

  test("все ключи PROCESS_TYPE_LABELS есть в словарях ru и en", async () => {
    for (const language of ["ru", "en"]) {
      await setLanguage(language);

      for (const [type, key] of Object.entries(PROCESS_TYPE_LABELS)) {
        expect(i18n.t(key), `${language}/${type}: ${key}`).not.toBe(key);
      }
    }
  });

  test("описания процессов есть, а названия совпадают с типами рецептов", async () => {
    const types = ["bw", "bw_reversal", "e6", "c41"];

    for (const language of ["ru", "en"]) {
      await setLanguage(language);

      for (const type of types) {
        const descriptionKey = `timer.processDescriptions.${type}`;
        expect(i18n.t(descriptionKey), `${language}/${type}`).not.toBe(
          descriptionKey
        );
        expect(getProcessTypeLabel(i18n.t, type)).toBe(
          i18n.t(`recipes.processTypes.${type}`)
        );
      }
    }
  });
});
