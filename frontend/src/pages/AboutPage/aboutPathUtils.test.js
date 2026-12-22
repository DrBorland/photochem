// frontend/src/pages/AboutPage/aboutPathUtils.test.js
import { describe, test, expect } from "vitest";
import {
  headingId,
  pagePathFromUrl,
  urlForPagePath,
} from "./aboutPathUtils";

describe("URL справки ↔ путь к markdown", () => {
  test("корень справки открывает about.md нужного языка", () => {
    expect(pagePathFromUrl("/about", "ru")).toBe("/content/ru/about.md");
    expect(pagePathFromUrl("/about/", "en")).toBe("/content/en/about.md");
    expect(pagePathFromUrl("/about/", "ru")).toBe("/content/ru/about.md");
  });

  test("вложенный раздел превращается в путь к статье", () => {
    expect(pagePathFromUrl("/about/features/timer", "ru")).toBe(
      "/content/ru/features/timer.md"
    );
    expect(pagePathFromUrl("/about/features", "en")).toBe(
      "/content/en/features.md"
    );
    expect(pagePathFromUrl("/about/features/timer.md", "en")).toBe(
      "/content/en/features/timer.md"
    );
  });

  test("опасные сегменты отбрасываются", () => {
    expect(pagePathFromUrl("/about/../features/timer", "ru")).toBe(
      "/content/ru/features/timer.md"
    );
  });

  test("путь к статье превращается в URL без языка", () => {
    expect(urlForPagePath("/content/ru/features/timer.md")).toBe(
      "/about/features/timer"
    );
    expect(urlForPagePath("/content/en/features/timer.md")).toBe(
      "/about/features/timer"
    );
    expect(urlForPagePath("/content/ru/about.md")).toBe("/about");
    expect(urlForPagePath("/content/en/features.md")).toBe("/about/features");
  });

  test("URL и путь обратимы", () => {
    const url = urlForPagePath(pagePathFromUrl("/about/features/calcs", "ru"));
    expect(url).toBe("/about/features/calcs");
  });
});

describe("якоря заголовков", () => {
  test("строит id из текста и вложенных узлов", () => {
    expect(headingId("Temperature correction")).toBe(
      "temperature-correction"
    );
    expect(headingId(["Цвет ", { props: { children: "и контраст" } }])).toBe(
      "цвет-и-контраст"
    );
    expect(headingId("Что такое «рецепт» и «пресет»?")).toBe(
      "что-такое-рецепт-и-пресет"
    );
  });
});
