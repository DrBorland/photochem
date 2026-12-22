// frontend/src/components/MultiSelectDropdown.test.js
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import MultiSelectDropdown from "./MultiSelectDropdown";

const OPTIONS = ["HP5", "Tri-X", "Portra"];

describe("MultiSelectDropdown", () => {
  test("открывается, ищет и переключает значения", () => {
    const onChange = vi.fn();
    render(
      <MultiSelectDropdown
        id="film"
        label="Плёнка"
        options={OPTIONS}
        selected={[]}
        onChange={onChange}
        allLabel="Все плёнки"
        searchPlaceholder="Поиск..."
        clearLabel="Очистить"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Все плёнки/ }));

    expect(screen.getByPlaceholderText("Поиск...")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);

    fireEvent.change(screen.getByPlaceholderText("Поиск..."), {
      target: { value: "tri" },
    });
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenCalledWith(["Tri-X"]);
  });

  test("показывает выбор и очищает его", () => {
    const onChange = vi.fn();
    render(
      <MultiSelectDropdown
        id="film"
        label="Плёнка"
        options={OPTIONS}
        selected={["HP5", "Tri-X"]}
        onChange={onChange}
        allLabel="Все плёнки"
        searchPlaceholder="Поиск..."
        clearLabel="Очистить"
      />
    );

    expect(screen.getByRole("button", { name: /Плёнка \(2\)/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Плёнка \(2\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Очистить" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  test("поддерживает опции {value, label}", () => {
    const onChange = vi.fn();
    render(
      <MultiSelectDropdown
        id="type"
        label="Тип"
        options={[
          { value: "1", label: "Проявитель" },
          { value: "2", label: "Фиксаж" },
        ]}
        selected={["1"]}
        onChange={onChange}
        allLabel="Все типы"
        searchPlaceholder="Поиск..."
        clearLabel="Очистить"
      />
    );

    expect(screen.getByRole("button", { name: "Проявитель" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Проявитель" }));
    expect(screen.getByText("Фиксаж")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Фиксаж" }));
    expect(onChange).toHaveBeenCalledWith(["1", "2"]);
  });

  test("закрывается по Escape", () => {
    render(
      <MultiSelectDropdown
        id="film"
        label="Плёнка"
        options={OPTIONS}
        selected={[]}
        onChange={vi.fn()}
        allLabel="Все плёнки"
        searchPlaceholder="Поиск..."
        clearLabel="Очистить"
      />
    );

    const button = screen.getByRole("button", { name: /Все плёнки/ });
    fireEvent.click(button);
    expect(screen.getByPlaceholderText("Поиск...")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByPlaceholderText("Поиск...")).not.toBeInTheDocument();
  });
});
