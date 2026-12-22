// frontend/src/components/MonthYearInput.test.js
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

// Локаль подменяем напрямую: компонент берёт её из useLanguage.
const language = { locale: "ru-RU", language: "ru" };
vi.mock("../../hooks/useLanguage", () => ({
  useLanguage: () => language,
}));

import MonthYearInput from "./MonthYearInput";

describe("MonthYearInput", () => {
  beforeEach(() => {
    language.locale = "ru-RU";
    language.language = "ru";
  });

  test("названия месяцев — на языке интерфейса", () => {
    render(<MonthYearInput value="" onChange={() => {}} />);

    expect(screen.getByRole("option", { name: "Март" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Декабрь" })).toBeInTheDocument();
  });

  test("английская локаль даёт английские месяцы", () => {
    language.locale = "en-US";

    render(<MonthYearInput value="" onChange={() => {}} />);

    expect(screen.getByRole("option", { name: "March" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Март" })).toBeNull();
  });

  test("существующее значение раскладывается на месяц и год", () => {
    render(<MonthYearInput value="2027-03" onChange={() => {}} />);

    expect(screen.getByLabelText("Месяц")).toHaveValue("03");
    expect(screen.getByLabelText("ГГГГ")).toHaveValue(2027);
  });

  // Месяц можно выбрать первым: половина значения наружу не уходит, но выбор
  // не теряется, и после ввода года поле отдаёт полный 'YYYY-MM'.
  test("значение появляется, когда выбраны и месяц, и год", () => {
    const onChange = vi.fn();
    render(<MonthYearInput value="" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Месяц"), {
      target: { value: "05" },
    });
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(screen.getByLabelText("Месяц")).toHaveValue("05");

    fireEvent.change(screen.getByLabelText("ГГГГ"), {
      target: { value: "2027" },
    });
    expect(onChange).toHaveBeenLastCalledWith("2027-05");
  });

  test("сброс месяца очищает значение", () => {
    const onChange = vi.fn();
    render(<MonthYearInput value="2027-05" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Месяц"), {
      target: { value: "" },
    });

    expect(onChange).toHaveBeenLastCalledWith("");
  });
});
