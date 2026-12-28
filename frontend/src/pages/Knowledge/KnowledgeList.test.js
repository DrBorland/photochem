// frontend/src/pages/Knowledge/KnowledgeList.test.js
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), delete: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));
vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ currency: "RUB" }),
}));
vi.mock("../../hooks/useLanguage", () => ({
  useLanguage: () => ({ locale: "ru-RU" }),
}));
vi.mock("../../hooks/useFileExport", () => ({
  useFileExport: () => ({
    isExporting: false,
    exportProgress: 0,
    exportFile: vi.fn(),
  }),
}));

import api from "../../api/api";
import KnowledgeList from "./KnowledgeList";

const OVERVIEW = {
  kind: "camera",
  summary: {
    total: 1,
    in_use: 1,
    borrowed: 2,
    wishlist: 0,
    sold: 0,
    broken: 0,
    spent: "1000.00",
  },
  rows: [
    {
      name_key: "nikon fm2",
      name: "Nikon FM2",
      count: 3,
      first_use: "2024-01-01",
      last_use: "2024-05-01",
      card: null,
    },
    {
      name_key: "nikon f3",
      name: "Nikon F3",
      count: 0,
      first_use: null,
      last_use: null,
      card: {
        id: 2,
        name: "Nikon F3",
        brand: "Nikon",
        mount: "Nikon F",
        years: "1980–2001",
        format: "135",
        status: "in_use",
        condition: "good",
        purchase_price: "1000.00",
        notes: "требует ремонта",
      },
    },
    {
      name_key: "nikon nikkor 28-105 mm f/3.5-4.5 d af",
      name: "Nikon Nikkor 28-105 mm f/3.5-4.5 D AF",
      count: 0,
      first_use: null,
      last_use: null,
      card: {
        id: 3,
        name: "Nikon Nikkor 28-105 mm f/3.5-4.5 D AF",
        status: "in_use",
        notes: "",
      },
      suggested: { name: "Nikkor 28-105 mm f/3.5-4.5 D AF", count: 17 },
    },
  ],
};

const renderPage = (entry = "/knowledge/cameras") => {
  // Свой клиент на рендер: кэш не протекает между тестами.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const kind = entry.startsWith("/knowledge/lenses") ? "lens" : "camera";

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <KnowledgeList kind={kind} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

// Для проверки перехода: форма новой карточки получает копию в location.state.
const renderCopyTarget = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const CopyTarget = () => {
    const location = useLocation();
    return <div>копия {location.state?.copyFrom?.name}</div>;
  };

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/knowledge"]}>
        <Routes>
          <Route path="/knowledge" element={<KnowledgeList />} />
          <Route path="/knowledge/:kind/new" element={<CopyTarget />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("KnowledgeList", () => {
  beforeEach(() => {
    api.get.mockResolvedValue({ data: OVERVIEW });
  });

  test("renders history rows and saved cards", async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getAllByText("Nikon FM2").length).toBeGreaterThan(0)
    );
    expect(screen.getAllByText("Nikon F3").length).toBeGreaterThan(0);
    expect(screen.getAllByText("требует ремонта").length).toBeGreaterThan(0);
  });

  test("в сводке есть плитка «На тесте»", async () => {
    renderPage();

    const label = await screen.findByText("На тесте");
    const card = label.closest(".card");

    // Взятая у знакомых техника считается отдельно от «В работе» и «Хотелок».
    expect(card).toHaveTextContent("2");
  });

  test("показывает формат, годы и состояние в отдельных колонках", async () => {
    renderPage();

    // Формат берётся из общего списка форматов: 135 → «135 (35мм)».
    expect(
      (await screen.findAllByText("135 (35мм)")).length
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("1980–2001").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Хорошо").length).toBeGreaterThan(0);
    // Годы больше не дублируются в подписи под названием — у них своя колонка.
    expect(screen.queryByText("Nikon · Nikon F · 1980–2001")).toBeNull();
  });

  test("цена покупки видна в строке таблицы", async () => {
    renderPage();

    const names = await screen.findAllByText("Nikon F3");
    const row = names[0].closest("tr");

    // У карточки Nikon F3 цена 1000.00 в валюте профиля (RUB).
    expect(within(row).getByText(/1\s?000,00/)).toBeInTheDocument();
  });

  test("у объектива в «Оптике» — фокусные и диафрагма, без «Фикс/Зум»", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "lens",
        summary: OVERVIEW.summary,
        rows: [
          {
            name_key: "nikkor 28-105",
            name: "Nikon 28-105mm f/3.5-4.5D AF Zoom-Nikkor",
            count: 4,
            first_use: "2024-01-01",
            last_use: "2024-05-01",
            card: {
              id: 7,
              name: "Nikon 28-105mm f/3.5-4.5D AF Zoom-Nikkor",
              lens_type: "zoom",
              focal_min: 28,
              focal_max: 105,
              aperture_min: "3.5",
              aperture_max: "4.5",
              years: "1992–2001",
              status: "in_use",
              condition: "good",
            },
          },
          {
            name_key: "nikkor 85 1.8",
            name: "Nikkor 85 1.8",
            count: 1,
            first_use: "2024-01-01",
            last_use: "2024-01-01",
            card: {
              id: 8,
              name: "Nikkor 85 1.8",
              lens_type: "prime",
              focal_min: 85,
              focal_max: 85,
              aperture_max: "1.8",
              status: "in_use",
            },
          },
        ],
      },
    });

    renderPage("/knowledge/lenses");

    const zoomCells = await screen.findAllByText("28–105 мм · f/3.5–4.5");
    expect(zoomCells.length).toBeGreaterThan(0);
    // У фикса значение одно, тип в ячейке «Оптика» не подписываем.
    expect(screen.getAllByText("85 мм · f/1.8").length).toBeGreaterThan(0);
    const zoomRow = zoomCells[0].closest("tr");
    expect(within(zoomRow).queryByText(/Фикс/)).toBeNull();
    // Заголовок колонки — «Оптика», а не «Формат».
    expect(screen.getByRole("columnheader", { name: "Оптика" })).toBeInTheDocument();
  });

  test("keeps desktop table and mobile cards in separate wrappers", async () => {
    const { container } = renderPage();

    await waitFor(() => expect(container.querySelector("table")).not.toBeNull());

    // Таблица скрыта на мобильных, карточки — на десктопе (как в каталоге сканов).
    expect(
      container.querySelector(".table-responsive.d-none.d-lg-block")
    ).not.toBeNull();
    expect(container.querySelector(".d-lg-none .card")).not.toBeNull();
  });

  test("fill-in button is not clamped by the table button width rule", async () => {
    renderPage();

    const fillButtons = await screen.findAllByRole("button", {
      name: "Заполнить",
    });

    // theme.css задаёт `.table .btn { width: 2.5rem }`: без `w-auto`
    // текстовая кнопка в таблице обрезалась и давала горизонтальный скролл.
    expect(fillButtons.some((b) => b.className.includes("w-auto"))).toBe(true);
  });

  test("shows empty state when there is no gear at all", async () => {
    api.get.mockResolvedValue({
      data: { kind: "camera", summary: null, rows: [] },
    });

    renderPage();

    expect(await screen.findByText("Пока ничего не записано")).toBeInTheDocument();
  });

  test("предлагает объединить карточку без записей с похожим названием", async () => {
    api.post.mockResolvedValue({ data: {} });

    renderPage();

    expect((await screen.findAllByText("нет записей")).length).toBeGreaterThan(0);

    const merge = screen.getAllByRole("button", {
      name: "Объединить с «Nikkor 28-105 mm f/3.5-4.5 D AF»",
    })[0];
    fireEvent.click(merge);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/merge/", {
        kind: "camera",
        card_id: 3,
        target_name: "Nikkor 28-105 mm f/3.5-4.5 D AF",
      })
    );
  });

  test("объединяет карточку с записями, обновляя историю", async () => {
    api.post.mockResolvedValue({ data: {} });
    api.get.mockResolvedValue({
      data: {
        ...OVERVIEW,
        rows: OVERVIEW.rows.map((row) =>
          row.card?.id === 3 ? { ...row, count: 2, suggested: { name: "Nikkor 28-105 mm f/3.5-4.5 D AF", count: 2 } } : row
        ),
      },
    });

    renderPage();

    const merge = await screen.findAllByRole("button", {
      name: "Объединить с «Nikkor 28-105 mm f/3.5-4.5 D AF»",
    });
    fireEvent.click(merge[0]);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/merge/", {
        kind: "camera",
        card_id: 3,
        target_name: "Nikkor 28-105 mm f/3.5-4.5 D AF",
      })
    );
  });

  test("ручное слияние: строка-цель выбирается из списка", async () => {
    api.post.mockResolvedValue({ data: { merged: true } });

    renderPage();
    expect((await screen.findAllByText("Nikon FM2")).length).toBeGreaterThan(0);

    // Открываем диалог из строки «Nikon FM2» (история без карточки):
    // кнопка объединения — в колонке действий.
    const sourceRow = screen.getAllByText("Nikon FM2")[0].closest("tr");
    fireEvent.click(
      within(sourceRow).getByRole("button", { name: "Объединить с…" })
    );
    // Текст диалога подставляет исходное название (а не «{{source}}»).
    expect(
      screen.getByText(/Все записи с названием «Nikon FM2»/)
    ).toBeInTheDocument();

    const select = screen.getByLabelText("Объединить с");
    // Исходной строки среди целей нет.
    expect(
      within(select).queryByRole("option", { name: "Nikon FM2" })
    ).toBeNull();

    fireEvent.change(select, { target: { value: "nikon f3" } });
    expect(screen.getByText(/«Nikon FM2» → «Nikon F3»/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Объединить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/merge/", {
        kind: "camera",
        source_name: "Nikon FM2",
        target_name: "Nikon F3",
      })
    );
  });

  test("страница объективов запрашивает объективы", async () => {
    renderPage("/knowledge/lenses");

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        "/knowledge/overview/?kind=lens",
        expect.anything()
      )
    );
  });

  test("количество записей ведёт в каталог с фильтром", async () => {
    renderPage();

    const links = await screen.findAllByRole("link", { name: "3" });

    expect(links[0]).toHaveAttribute("href", "/catalog?camera=Nikon%20FM2");
  });

  test("экспорт и импорт доступны в шапке", async () => {
    renderPage();

    expect(
      await screen.findByRole("button", { name: "Экспорт" })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Импорт" }));

    expect(
      await screen.findByText("Импорт карточек базы знаний из Excel")
    ).toBeInTheDocument();
  });

  test("фильтры применяются кнопкой «Применить», «Сбросить» очищает", async () => {
    renderPage();

    expect(await screen.findAllByText("Nikon FM2")).not.toHaveLength(0);

    // До нажатия «Применить» выбор в черновике не меняет список.
    fireEvent.click(screen.getByRole("checkbox", { name: "Хорошо" }));
    expect(screen.getAllByText("Nikon FM2").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Применить" }));

    await waitFor(() => expect(screen.queryByText("Nikon FM2")).toBeNull());
    expect(screen.getAllByText("Nikon F3").length).toBeGreaterThan(0);

    // Сводка пересчитана по отфильтрованным карточкам: осталась только F3.
    expect(
      screen.getByText("Карточек по фильтру").closest(".card")
    ).toHaveTextContent("1");
    expect(
      screen.getByText("На тесте").closest(".card")
    ).toHaveTextContent("0");

    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));

    await waitFor(() =>
      expect(screen.getAllByText("Nikon FM2").length).toBeGreaterThan(0)
    );
    expect(
      screen.getByText("Всего карточек").closest(".card")
    ).toHaveTextContent("1");
    expect(
      screen.getByText("На тесте").closest(".card")
    ).toHaveTextContent("2");
  });

  test("бренд и байонет — отдельные мультиселект-дропдауны", async () => {
    renderPage();

    expect(await screen.findAllByText("Nikon F3")).not.toHaveLength(0);

    const brandButton = screen.getByRole("button", {
      name: /Все бренды/,
    });
    expect(
      screen.getByRole("button", { name: /Все байонеты/ })
    ).toBeInTheDocument();

    fireEvent.click(brandButton);
    fireEvent.click(screen.getByRole("checkbox", { name: "Nikon" }));
    fireEvent.click(screen.getByRole("button", { name: "Применить" }));

    await waitFor(() =>
      expect(screen.getByText("Бренд: Nikon")).toBeInTheDocument()
    );
    expect(screen.queryByText("Nikon FM2")).toBeNull();
    expect(screen.getAllByText("Nikon F3").length).toBeGreaterThan(0);
  });

  test("камеры и объективы — отдельные страницы с заголовками", async () => {
    const { unmount } = renderPage("/knowledge/cameras");

    expect(
      await screen.findByRole("heading", { name: /Камеры/ })
    ).toBeInTheDocument();
    unmount();

    renderPage("/knowledge/lenses");

    expect(
      await screen.findByRole("heading", { name: /Объективы/ })
    ).toBeInTheDocument();
  });

  // Единый смысл кнопки — единый цвет во всём приложении: «Редактировать»
  // всегда синяя, «Удалить» — красная, «Списать/использовать» — зелёная.
  test("кнопки редактирования в таблице и на мобильных — синие", async () => {
    renderPage();

    const buttons = await screen.findAllByTitle("Редактировать");

    expect(buttons.length).toBeGreaterThanOrEqual(2); // таблица + мобильные
    buttons.forEach((button) => {
      expect(button).toHaveClass("btn-outline-primary");
    });
  });

  // Колонка «Действия» должна ужиматься по содержимому: при фиксированных
  // 120px три кнопки с отступами не помещались, а при горизонтальной прокрутке
  // последняя уезжала за правый край окна.
  test("колонка «Действия» занимает ширину по содержимому", async () => {
    renderPage();

    const header = (await screen.findAllByRole("columnheader")).find(
      (cell) => cell.textContent.trim() === "Действия"
    );

    expect(header).toBeDefined();
    expect(header).toHaveClass("text-nowrap");
    expect(header).toHaveStyle({ width: "1%" });
  });

  // Набор действий как в других таблицах: править / дублировать / удалить.
  test("«Дублировать» открывает новую карточку с характеристиками копии", async () => {
    renderCopyTarget();

    const buttons = await screen.findAllByTitle("Дублировать");

    expect(buttons.length).toBeGreaterThanOrEqual(2); // таблица + мобильные
    buttons.forEach((button) => {
      expect(button).toHaveClass("btn-outline-secondary");
    });

    // Первая карточка с заполненными данными — Nikon F3.
    fireEvent.click(buttons[0]);

    expect(await screen.findByText("копия Nikon F3")).toBeInTheDocument();
  });

  test("на мобильном фильтры свёрнуты и открываются кнопкой", async () => {
    renderPage();

    await screen.findAllByText("Nikon FM2");
    const toggle = screen.getByRole("button", { name: /Фильтры/ });
    const panel = document.getElementById("knowledge-filters-panel");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveClass("d-none");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveClass("d-none");
  });
});
