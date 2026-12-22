// frontend\src\components\InventoryDashboard.test.js
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import InventoryDashboard from "./InventoryDashboard";

describe("InventoryDashboard", () => {
  test("показывает область фильтра, группы и алерты", () => {
    render(
      <MemoryRouter>
        <InventoryDashboard
          groups={[
            {
              key: "135",
              title: "135",
              count: 2,
              stats: [{ label: "Всего", value: "5", unit: "шт." }],
              action: { to: "/films/new", label: "Добавить" },
            },
          ]}
          alerts={[
            {
              key: "low_stock",
              title: "Заканчиваются",
              tone: "warning",
              items: [{ id: 1, label: "HP5 — 2 шт." }],
            },
          ]}
          totalCount={10}
          filteredCount={2}
          totalValue={1200}
          hasActiveFilters
          onResetFilters={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("По текущему фильтру")).toBeInTheDocument();
    expect(screen.getByText(/из 10/)).toBeInTheDocument();
    expect(screen.getByText("135")).toBeInTheDocument();
    expect(screen.getByText("Заканчиваются")).toBeInTheDocument();
    expect(screen.getByText("HP5 — 2 шт.")).toBeInTheDocument();
    expect(screen.getByText(/1 200,00/)).toBeInTheDocument();
  });

  test("при большом числе групп показывает компактный список и раскрывает все", async () => {
    const groups = Array.from({ length: 8 }, (_, index) => ({
      key: String(index),
      title: `Тип ${index + 1}`,
      count: index + 1,
      remaining_percentage: (index + 1) * 10,
      stats: [{ label: "Всего", value: String(index + 1), unit: "шт." }],
    }));

    render(
      <MemoryRouter>
        <InventoryDashboard
          groups={groups}
          totalCount={8}
          filteredCount={8}
          groupLayout="auto"
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Тип 6")).toBeInTheDocument();
    expect(screen.queryByText("Тип 8")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Показать все типы/i }));
    expect(screen.getByText("Тип 8")).toBeInTheDocument();
  });

  test("сбрасывает фильтры из пустого состояния", async () => {
    const onResetFilters = vi.fn();
    render(
      <MemoryRouter>
        <InventoryDashboard
          groups={[]}
          alerts={[]}
          filteredCount={0}
          totalCount={10}
          hasActiveFilters
          onResetFilters={onResetFilters}
        />
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole("button", { name: /Сбросить фильтры/i }));
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });
});
