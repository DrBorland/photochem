// frontend/src/hooks/useUnsavedChanges.test.js
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useBeforeUnload, useFormDirty } from "./useUnsavedChanges";

describe("useFormDirty", () => {
  test("только что загруженные данные изменением не считаются", () => {
    const { result } = renderHook(() => useFormDirty({ name: "HP5" }));

    expect(result.current.isDirty).toBe(false);
  });

  test("изменение поля делает форму «грязной»", () => {
    const { result, rerender } = renderHook(
      ({ values }) => useFormDirty(values),
      { initialProps: { values: { name: "HP5" } } }
    );

    rerender({ values: { name: "HP5 plus" } });

    expect(result.current.isDirty).toBe(true);
  });

  test("возврат к исходному значению снимает «грязь»", () => {
    const { result, rerender } = renderHook(
      ({ values }) => useFormDirty(values),
      { initialProps: { values: { name: "HP5" } } }
    );

    rerender({ values: { name: "Tri-X" } });
    rerender({ values: { name: "HP5" } });

    expect(result.current.isDirty).toBe(false);
  });

  test("пока данные грузятся, форма не считается изменённой", () => {
    const { result, rerender } = renderHook(
      ({ values, enabled }) => useFormDirty(values, { enabled }),
      { initialProps: { values: { name: "" }, enabled: false } }
    );

    rerender({ values: { name: "HP5" }, enabled: true });

    expect(result.current.isDirty).toBe(false);

    rerender({ values: { name: "Tri-X" }, enabled: true });

    expect(result.current.isDirty).toBe(true);
  });

  test("resetDirty принимает текущее состояние за исходное", () => {
    const { result, rerender } = renderHook(
      ({ values }) => useFormDirty(values),
      { initialProps: { values: { name: "HP5" } } }
    );

    rerender({ values: { name: "Tri-X" } });
    expect(result.current.isDirty).toBe(true);

    act(() => result.current.resetDirty());
    expect(result.current.isDirty).toBe(false);
  });

  // shouldBlock читается блокировщиком в момент перехода: после сохранения
  // (resetDirty) он обязан вернуть false сразу, не дожидаясь перерисовки.
  test("shouldBlock: изменения есть — блокируем, после resetDirty — нет", () => {
    const { result, rerender } = renderHook(
      ({ values }) => useFormDirty(values),
      { initialProps: { values: { name: "HP5" } } }
    );

    expect(result.current.shouldBlock()).toBe(false);

    rerender({ values: { name: "Tri-X" } });
    expect(result.current.shouldBlock()).toBe(true);

    act(() => result.current.resetDirty());
    expect(result.current.shouldBlock()).toBe(false);
  });

  test("после resetDirty новое изменение снова включает защиту", () => {
    const { result, rerender } = renderHook(
      ({ values }) => useFormDirty(values),
      { initialProps: { values: { name: "HP5" } } }
    );

    rerender({ values: { name: "Tri-X" } });
    act(() => result.current.resetDirty());
    expect(result.current.shouldBlock()).toBe(false);

    rerender({ values: { name: "Tri-X 400" } });

    expect(result.current.shouldBlock()).toBe(true);
  });
});

describe("useBeforeUnload", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("при активных изменениях перехватывает закрытие вкладки", () => {
    renderHook(() => useBeforeUnload(true));

    const event = new Event("beforeunload", { cancelable: true });
    const notCancelled = window.dispatchEvent(event);

    // preventDefault в обработчике → браузер покажет свой диалог.
    expect(notCancelled).toBe(false);
    expect(event.defaultPrevented).toBe(true);
  });

  test("без изменений диалога нет", () => {
    renderHook(() => useBeforeUnload(false));

    const event = new Event("beforeunload", { cancelable: true });
    const notCancelled = window.dispatchEvent(event);

    expect(notCancelled).toBe(true);
    expect(event.defaultPrevented).toBe(false);
  });
});
