// frontend/src/hooks/useRecoverFromInvalidPage.test.js
import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { useRecoverFromInvalidPage } from "./useRecoverFromInvalidPage";

const notFound = { response: { status: 404 } };

describe("useRecoverFromInvalidPage", () => {
  test("404 на странице больше первой — возвращает на первую", () => {
    const reset = vi.fn();

    renderHook(() => useRecoverFromInvalidPage(3, notFound, reset));

    expect(reset).toHaveBeenCalledTimes(1);
  });

  test("404 на первой странице ничего не сбрасывает", () => {
    const reset = vi.fn();

    renderHook(() => useRecoverFromInvalidPage(1, notFound, reset));

    expect(reset).not.toHaveBeenCalled();
  });

  test("другие ошибки и их отсутствие не трогают страницу", () => {
    const reset = vi.fn();

    renderHook(() =>
      useRecoverFromInvalidPage(3, { response: { status: 500 } }, reset)
    );
    renderHook(() => useRecoverFromInvalidPage(3, null, reset));
    renderHook(() => useRecoverFromInvalidPage(3, undefined, reset));

    expect(reset).not.toHaveBeenCalled();
  });

  test("повторный рендер с той же страницей не сбрасывает её дважды", () => {
    const reset = vi.fn();

    const { rerender } = renderHook(
      ({ page }) => useRecoverFromInvalidPage(page, notFound, reset),
      { initialProps: { page: 3 } }
    );
    rerender({ page: 3 });

    expect(reset).toHaveBeenCalledTimes(1);
  });
});
