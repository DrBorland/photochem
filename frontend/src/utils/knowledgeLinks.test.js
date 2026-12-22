import { describe, expect, test } from "vitest";
import {
  knowledgeDetailLink,
  knowledgeEditLink,
  knowledgeNewLink,
  knowledgeSearchLink,
  knowledgeSectionPath,
  normalizeKnowledgeKey,
  splitLensNames,
} from "./knowledgeLinks";

describe("knowledgeLinks", () => {
  test("строит ссылку на раздел с поиском по названию", () => {
    expect(knowledgeSearchLink("camera", "Nikon FM2")).toBe(
      "/knowledge/cameras?search=Nikon+FM2"
    );
    expect(knowledgeSearchLink("lens", "Гелиос 44 М4")).toBe(
      "/knowledge/lenses?search=%D0%93%D0%B5%D0%BB%D0%B8%D0%BE%D1%81+44+%D0%9C4"
    );
    expect(knowledgeSearchLink("film", "HP5")).toBe(
      "/knowledge/films?search=HP5"
    );
    expect(knowledgeSearchLink("developer", "D-76")).toBe(
      "/knowledge/developers?search=D-76"
    );
    expect(knowledgeSearchLink("lab", "Максилаб")).toBe(
      "/knowledge/labs?search=%D0%9C%D0%B0%D0%BA%D1%81%D0%B8%D0%BB%D0%B0%D0%B1"
    );
  });

  test("строит ссылки на просмотр, редактирование и создание карточки", () => {
    expect(knowledgeSectionPath("camera")).toBe("/knowledge/cameras");
    expect(knowledgeSectionPath("lab")).toBe("/knowledge/labs");
    expect(knowledgeSectionPath("unknown")).toBeNull();
    expect(knowledgeDetailLink("film", 9)).toBe("/knowledge/films/9");
    expect(knowledgeEditLink("film", 9)).toBe("/knowledge/films/edit/9");
    expect(knowledgeDetailLink("lab", 5)).toBe("/knowledge/labs/5");
    expect(knowledgeEditLink("lab", 5)).toBe("/knowledge/labs/edit/5");
    expect(knowledgeNewLink("lens", "Nikkor 85 1.8")).toBe(
      "/knowledge/lenses/new?name=Nikkor+85+1.8"
    );
    expect(knowledgeNewLink("lens", "")).toBe("/knowledge/lenses/new");
  });

  test("нормализует ключ названия как бэкенд", () => {
    expect(normalizeKnowledgeKey("  Nikon   FE2  ")).toBe("nikon fe2");
  });

  test("пустое название ведёт просто в раздел", () => {
    expect(knowledgeSearchLink("film", "  ")).toBe("/knowledge/films");
    expect(knowledgeSearchLink("unknown", "x")).toBeNull();
  });

  test("разбирает список объективов через запятую", () => {
    expect(splitLensNames("Nikkor 50 mm, , Nikkor 85 mm ")).toEqual([
      "Nikkor 50 mm",
      "Nikkor 85 mm",
    ]);
    expect(splitLensNames("")).toEqual([]);
  });
});
