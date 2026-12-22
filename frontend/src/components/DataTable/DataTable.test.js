// frontend/src/components/DataTable.test.js
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test } from "vitest";

import DataTable, {
  actionsColumn,
  CopyAction,
  DeleteAction,
  EditAction,
  TableActions,
} from "./DataTable";

const renderTable = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("DataTable", () => {
  test("рендерит заголовки, ячейки и класс, зависящий от строки", () => {
    const columns = [
      { key: "name", header: "Название", render: (row) => row.name },
      {
        key: "qty",
        header: "Кол-во",
        cellClassName: (row) => (row.qty === 0 ? "text-danger" : ""),
        render: (row) => row.qty,
      },
    ];

    renderTable(
      <DataTable
        id="probe-table"
        className="table"
        columns={columns}
        rows={[
          { id: 1, name: "Kodak", qty: 2 },
          { id: 2, name: "Ilford", qty: 0 },
        ]}
        rowKey={(row) => row.id}
      />
    );

    expect(screen.getByRole("table")).toHaveAttribute("id", "probe-table");
    const headers = screen.getAllByRole("columnheader");
    expect(headers.map((th) => th.textContent)).toEqual(["Название", "Кол-во"]);

    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getAllByRole("cell")[1]).toHaveTextContent("2");
    expect(within(rows[0]).getAllByRole("cell")[1]).not.toHaveClass(
      "text-danger"
    );
    expect(within(rows[1]).getAllByRole("cell")[1]).toHaveClass("text-danger");
  });

  test("пустой список показывает заглушку во всю ширину таблицы", () => {
    renderTable(
      <DataTable
        columns={[
          { key: "a", header: "A", render: () => "a" },
          { key: "b", header: "B", render: () => "b" },
          { key: "c", header: "C", render: () => "c" },
        ]}
        rows={[]}
        rowKey={(row) => row.id}
        empty={<span>Пусто</span>}
      />
    );

    const cell = screen.getByText("Пусто").closest("td");
    expect(cell).toHaveAttribute("colspan", "3");
  });

  test("строки над данными (черновики) идут первыми", () => {
    renderTable(
      <DataTable
        columns={[{ key: "a", header: "A", render: (row) => row.a }]}
        rows={[{ id: 1, a: "запись" }]}
        rowKey={(row) => row.id}
        beforeRows={
          <tr key="draft">
            <td>черновик</td>
          </tr>
        }
      />
    );

    const texts = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.textContent);
    expect(texts).toEqual(["черновик", "запись"]);
  });

  // Колонка действий занимает ширину по содержимому: фиксированные 120–150px
  // были уже трёх кнопок, и последняя вылезала за правый край таблицы.
  test("actionsColumn задаёт ширину 1% и nowrap у заголовка", () => {
    renderTable(
      <DataTable
        columns={[
          { key: "a", header: "A", render: () => "a" },
          actionsColumn({
            header: "Действия",
            render: () => (
              <TableActions>
                <EditAction to="/edit/1" title="Править" />
                <CopyAction to="/new" title="Дублировать" />
                <DeleteAction onClick={() => {}} title="Удалить" />
              </TableActions>
            ),
          }),
        ]}
        rows={[{ id: 1 }]}
        rowKey={(row) => row.id}
      />
    );

    const header = screen.getByText("Действия").closest("th");
    expect(header).toHaveClass("text-nowrap");
    expect(header).toHaveStyle({ width: "1%" });

    // Единый набор действий: править — синяя ссылка, дублировать — серая,
    // удалить — красная кнопка.
    expect(screen.getByTitle("Править")).toHaveClass("btn-outline-primary");
    expect(screen.getByTitle("Править").tagName).toBe("A");
    expect(screen.getByTitle("Дублировать")).toHaveClass(
      "btn-outline-secondary"
    );
    expect(screen.getByTitle("Удалить")).toHaveClass("btn-outline-danger");
  });
});
