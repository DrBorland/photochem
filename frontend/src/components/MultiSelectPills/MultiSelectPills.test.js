// frontend/src/components/MultiSelectPills.test.js
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import MultiSelectPills from "./MultiSelectPills";

const OPTIONS = [
  { value: "135", label: "135 (35 мм)" },
  { value: "120", label: "120" },
  { value: "none", label: "Не указан" },
];

describe("MultiSelectPills", () => {
  test("показывает выбранные пилюли и переключает значения", () => {
    const onChange = vi.fn();
    render(
      <MultiSelectPills
        id="format"
        label="Формат"
        options={OPTIONS}
        selected={["135"]}
        onChange={onChange}
        clearLabel="Очистить"
      />
    );

    expect(screen.getByText("Формат (1)")).toBeInTheDocument();
    expect(screen.getByLabelText("135 (35 мм)")).toBeChecked();
    expect(screen.getByLabelText("120")).not.toBeChecked();

    fireEvent.click(screen.getByLabelText("120"));
    expect(onChange).toHaveBeenCalledWith(["135", "120"]);

    fireEvent.click(screen.getByLabelText("135 (35 мм)"));
    expect(onChange).toHaveBeenCalledWith([]);

    fireEvent.click(screen.getByRole("button", { name: "Очистить" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
