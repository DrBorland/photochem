// frontend/src/hooks/usePersistedState.test.js
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import usePersistedState, {
  persistedKey,
  readPersisted,
  writePersisted,
} from "./usePersistedState";

describe("usePersistedState", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test("возвращает значение по умолчанию и сразу пишет его", () => {
    const { result } = renderHook(() => usePersistedState("page", 1));

    expect(result.current[0]).toBe(1);
    expect(window.localStorage.getItem(persistedKey("page"))).toBe("1");
  });

  test("восстанавливает сохранённое значение", () => {
    window.localStorage.setItem(persistedKey("page"), "3");

    const { result } = renderHook(() => usePersistedState("page", 1));

    expect(result.current[0]).toBe(3);
  });

  test("сохранённый объект дополняется значениями по умолчанию", () => {
    // Например, добавили новый фильтр — старое состояние не должно его терять.
    writePersisted("filters", { format: "135" });

    const { result } = renderHook(() =>
      usePersistedState("filters", { format: "", film_type: "" })
    );

    expect(result.current[0]).toEqual({ format: "135", film_type: "" });
  });

  test("ignoreStored начинает с начального значения и перезаписывает снимок", () => {
    // Так каталог открывается по ссылке из «Техники»: сохранённая страница
    // под новым фильтром может не существовать.
    window.localStorage.setItem(persistedKey("page"), "3");

    const { result } = renderHook(() =>
      usePersistedState("page", 1, { ignoreStored: true })
    );

    expect(result.current[0]).toBe(1);
    expect(window.localStorage.getItem(persistedKey("page"))).toBe("1");
  });

  test("обновление состояния сохраняется", () => {
    const { result } = renderHook(() => usePersistedState("page", 1));

    act(() => result.current[1](4));

    expect(JSON.parse(window.localStorage.getItem(persistedKey("page")))).toBe(
      4
    );
  });

  test("битый JSON не роняет страницу", () => {
    window.localStorage.setItem(persistedKey("page"), "{not json");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { result } = renderHook(() => usePersistedState("page", 1));

    expect(result.current[0]).toBe(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test("readPersisted без сохранённого значения возвращает fallback", () => {
    expect(readPersisted("missing", { a: 1 })).toEqual({ a: 1 });
  });
});
