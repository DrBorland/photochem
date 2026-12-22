// frontend\src\components\ListPagination.test.js
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ListPagination from "./ListPagination";
import i18n from "../../i18n";

// Компонент — общий футер списков, поэтому проверяем именно то, что видит
// пользователь: диапазон, размер страницы и переключение страниц.
const renderFooter = (props = {}) => {
  const onPageChange = vi.fn();
  const onPerPageChange = vi.fn();

  render(
    <ListPagination
      currentPage={2}
      totalPages={7}
      onPageChange={onPageChange}
      perPage={20}
      onPerPageChange={onPerPageChange}
      totalCount={123}
      shownCount={20}
      {...props}
    />
  );

  return { onPageChange, onPerPageChange };
};

describe("ListPagination", () => {
  beforeEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    window.localStorage.clear();
  });

  test("показывает диапазон и размер страницы", () => {
    renderFooter();

    expect(screen.getByText("21–40 из 123")).toBeInTheDocument();
    expect(screen.getByLabelText("На странице")).toHaveValue("20");
  });

  test("вторая страница подсвечена в переключателе", () => {
    renderFooter();

    expect(
      screen.getByRole("button", { name: "2" }).closest("li")
    ).toHaveClass("active");
  });

  test("«показать всё» — весь диапазон и без переключателя страниц", () => {
    renderFooter({ perPage: "all", totalPages: 1, shownCount: 123 });

    expect(screen.getByText("1–123 из 123")).toBeInTheDocument();
    expect(screen.getByLabelText("На странице")).toHaveValue("all");
    expect(screen.queryByRole("button", { name: "3" })).toBeNull();
  });

  test("смена размера страницы уходит наружу", async () => {
    const { onPerPageChange } = renderFooter();

    await userEvent.selectOptions(screen.getByLabelText("На странице"), "all");

    expect(onPerPageChange).toHaveBeenCalledTimes(1);
  });

  test("клик по номеру страницы вызывает onPageChange", async () => {
    const { onPageChange } = renderFooter();

    await userEvent.click(screen.getByRole("button", { name: "3" }));

    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  test("пустой список — футер не рисуется", () => {
    const { container } = render(
      <ListPagination
        currentPage={1}
        totalPages={1}
        onPageChange={vi.fn()}
        perPage={20}
        onPerPageChange={vi.fn()}
        totalCount={0}
        shownCount={0}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });

  // «Сгоревшая» страница: записи есть, но на этой странице ничего не пришло —
  // диапазон не должен превращаться в «1–0» или в отрицательные числа.
  test("пустая выборка на странице показывает «0–0»", () => {
    renderFooter({ shownCount: 0, totalCount: 89, totalPages: 5 });

    expect(screen.getByText("0–0 из 89")).toBeInTheDocument();
  });
});
