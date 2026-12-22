// frontend/src/components/AppliedFilterChips.test.js
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import AppliedFilterChips from "./AppliedFilterChips";

describe("AppliedFilterChips", () => {
  test("рисует чипы и передаёт снятие значения", () => {
    const onRemove = vi.fn();
    render(
      <AppliedFilterChips
        chips={[
          { key: "film", value: "HP5", label: "Плёнка: HP5" },
          { key: "film", value: "Tri-X", label: "Плёнка: Tri-X" },
        ]}
        onRemove={onRemove}
        removeLabel="Убрать фильтр"
      />
    );

    expect(screen.getByText("Плёнка: HP5")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", {
      name: "Убрать фильтр",
    });
    fireEvent.click(buttons[1]);
    expect(onRemove).toHaveBeenCalledWith("film", "Tri-X");
  });

  test("без чипов ничего не рендерит", () => {
    const { container } = render(
      <AppliedFilterChips chips={[]} onRemove={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
