// frontend/src/pages/Knowledge/ReferenceList.test.js
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("../../hooks/useFileExport", () => ({
  useFileExport: () => ({
    isExporting: false,
    exportProgress: 0,
    exportFile: vi.fn(),
  }),
}));

import api from "../../api/api";
import ReferenceList from "./ReferenceList";

const renderPage = (kind, entry = `/knowledge/${kind}s`) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <ReferenceList kind={kind} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("ReferenceList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.patch.mockResolvedValue({ data: {} });
    api.post.mockResolvedValue({ data: {} });
  });

  test("показывает проявителей из истории и карточку с рейтингом и тегами", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "developer",
        summary: {},
        rows: [
          {
            name_key: "d-76",
            name: "D-76",
            count: 2,
            counts: { scans: 1, recipes: 1 },
            card: { id: 1, name: "D-76", rating: 5, tags: ["ч/б"], notes: "Классика" },
          },
          {
            name_key: "rodinal",
            name: "Rodinal",
            count: 0,
            counts: {},
            card: null,
          },
        ],
      },
    });

    renderPage("developer");

    expect((await screen.findAllByText("D-76")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Rodinal").length).toBeGreaterThan(0);
    expect(screen.getAllByText("из истории").length).toBeGreaterThan(0);
    expect(screen.getAllByText("★★★★★").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ч/б").length).toBeGreaterThan(0);
    expect(
      screen
        .getAllByRole("link", { name: "D-76" })
        .every((link) => link.getAttribute("href") === "/knowledge/developers/1")
    ).toBe(true);
    expect(document.getElementById("knowledge-reference-table")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith(
      "/knowledge/overview/?kind=developer",
      expect.any(Object)
    );
  });

  test("применяет фильтр рейтинга из адреса и показывает чип и сводку", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "developer",
        summary: {},
        rows: [
          {
            name_key: "d-76",
            name: "D-76",
            count: 2,
            counts: { scans: 2 },
            card: {
              id: 1,
              name: "D-76",
              rating: 5,
              tags: ["ч/б"],
              notes: "Классика",
            },
          },
          {
            name_key: "rodinal",
            name: "Rodinal",
            count: 0,
            counts: {},
            card: null,
          },
        ],
      },
    });

    renderPage("developer", "/knowledge/developers?rating=5");

    expect((await screen.findAllByText("D-76")).length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Rodinal")).toHaveLength(0);
    expect(screen.getByText("Рейтинг: ★★★★★")).toBeInTheDocument();
    expect(screen.getByText("Карточек по фильтру")).toBeInTheDocument();
    expect(screen.getByText("С рейтингом")).toBeInTheDocument();
  });

  test("экспорт и импорт доступны в шапке списка", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "developer",
        summary: {},
        rows: [
          {
            name_key: "d-76",
            name: "D-76",
            count: 1,
            counts: { scans: 1 },
            card: { id: 1, name: "D-76", rating: 5, tags: [], notes: "" },
          },
        ],
      },
    });

    renderPage("developer");

    expect(
      await screen.findByRole("button", { name: /Экспорт/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Импорт/ })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Импорт/ }));
    expect(
      await screen.findByText("Импорт карточек базы знаний из Excel")
    ).toBeInTheDocument();
  });

  test("на мобильном фильтры свёрнуты и открываются кнопкой", async () => {
    api.get.mockResolvedValue({
      data: { kind: "developer", summary: {}, rows: [] },
    });

    renderPage("developer");

    const toggle = await screen.findByRole("button", { name: /Фильтры/ });
    const panel = document.getElementById("knowledge-reference-filters-panel");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveClass("d-none");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveClass("d-none");
  });

  test("счётчики и склад ведут в отфильтрованные разделы", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "film",
        summary: {},
        rows: [
          {
            name_key: "hp5",
            name: "Ilford HP5 Plus 400",
            count: 3,
            counts: { scans: 1, drafts: 1, recipes: 1 },
            card: {
              id: 2,
              name: "Ilford HP5 Plus 400",
              rating: 4,
              tags: [],
              notes: "",
            },
            stock: {
              rolls: 12,
              formats: ["135"],
              by_format: [
                { format: "135", rolls: 12, low: false, expired: false },
              ],
              low: false,
              expired: false,
            },
          },
        ],
      },
    });

    renderPage("film");

    const scansLink = (
      await screen.findAllByRole("link", { name: /Сканов: 1/ })
    )[0];
    const scansUrl = new URL(scansLink.getAttribute("href"), "http://localhost");
    expect(scansUrl.pathname).toBe("/catalog");
    expect(scansUrl.searchParams.get("film")).toBe("Ilford HP5 Plus 400");

    const draftsLink = screen.getAllByRole("link", {
      name: /Черновиков: 1/,
    })[0];
    const draftsUrl = new URL(
      draftsLink.getAttribute("href"),
      "http://localhost"
    );
    expect(draftsUrl.pathname).toBe("/catalog");
    expect(draftsUrl.searchParams.get("film")).toBe("Ilford HP5 Plus 400");

    const recipesLink = screen.getAllByRole("link", { name: /Рецептов: 1/ })[0];
    const recipesUrl = new URL(
      recipesLink.getAttribute("href"),
      "http://localhost"
    );
    expect(recipesUrl.pathname).toBe("/devchart");
    expect(recipesUrl.searchParams.get("film")).toBe("Ilford HP5 Plus 400");

    const stockLink = screen.getAllByRole("link", {
      name: /Формат 135 \(35мм\) — 12 шт\./,
    })[0];
    const stockUrl = new URL(stockLink.getAttribute("href"), "http://localhost");
    expect(stockUrl.pathname).toBe("/films");
    expect(stockUrl.searchParams.get("search")).toBe("Ilford HP5 Plus 400");
    expect(stockUrl.searchParams.get("format")).toBe("135");
  });

  test("счётчики проявителя ведут в каталог и рецепты с фильтром", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "developer",
        summary: {},
        rows: [
          {
            name_key: "d-76",
            name: "D-76",
            count: 2,
            counts: { scans: 1, recipes: 1 },
            card: { id: 1, name: "D-76", rating: 5, tags: [], notes: "" },
          },
        ],
      },
    });

    renderPage("developer");

    const scansLink = (
      await screen.findAllByRole("link", { name: /Сканов: 1/ })
    )[0];
    const scansUrl = new URL(scansLink.getAttribute("href"), "http://localhost");
    expect(scansUrl.pathname).toBe("/catalog");
    expect(scansUrl.searchParams.get("search")).toBe("D-76");

    const recipesLink = screen.getAllByRole("link", { name: /Рецептов: 1/ })[0];
    const recipesUrl = new URL(
      recipesLink.getAttribute("href"),
      "http://localhost"
    );
    expect(recipesUrl.pathname).toBe("/devchart");
    expect(recipesUrl.searchParams.get("dev")).toBe("D-76");
  });

  test("показывает лаборатории с адресом, сайтом и использованием", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "lab",
        summary: {},
        rows: [
          {
            name_key: "максилаб",
            name: "Максилаб",
            count: 3,
            counts: { scans: 2, drafts: 1 },
            card: {
              id: 5,
              name: "Максилаб",
              address: "Санкт-Петербург, ул. Примерная, 1",
              url: "https://example.com",
              rating: 4,
              tags: ["скан"],
              notes: "Сканируют на Noritsu",
            },
          },
        ],
      },
    });

    renderPage("lab");

    expect((await screen.findAllByText("Максилаб")).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Санкт-Петербург, ул. Примерная, 1").length
    ).toBeGreaterThan(0);
    const siteLink = screen.getAllByRole("link", {
      name: /https:\/\/example\.com/,
    })[0];
    expect(siteLink).toHaveAttribute("href", "https://example.com");
    expect(screen.getAllByText("Сканов: 2").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Черновиков: 1").length).toBeGreaterThan(0);
    expect(api.get).toHaveBeenCalledWith(
      "/knowledge/overview/?kind=lab",
      expect.any(Object)
    );
    expect(
      screen
        .getAllByRole("link", { name: "Максилаб" })
        .every((link) => link.getAttribute("href") === "/knowledge/labs/5")
    ).toBe(true);
  });

  test("объединяет лабораторию с записями и переименовывает связанные сканы", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "lab",
        summary: {},
        rows: [
          {
            name_key: "максилаб",
            name: "Максилаб",
            count: 1,
            counts: { scans: 1 },
            card: {
              id: 5,
              name: "Максилаб",
              address: "Санкт-Петербург, ул. Примерная, 1",
              tags: ["скан"],
              notes: "",
            },
            suggested: { name: "Максилаб, СПб", count: 2 },
          },
        ],
      },
    });

    renderPage("lab");

    const merge = await screen.findAllByRole("button", {
      name: "Объединить с «Максилаб, СПб»",
    });
    fireEvent.click(merge[0]);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/merge/", {
        kind: "lab",
        card_id: 5,
        target_name: "Максилаб, СПб",
      })
    );
  });

  test("показывает бейдж склада у плёнки и объединяет карточку", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "film",
        summary: {},
        rows: [
          {
            name_key: "hp5",
            name: "Ilford HP5 Plus 400",
            count: 1,
            counts: { scans: 1 },
            card: {
              id: 2,
              name: "Ilford HP5 Plus 400",
              rating: 4,
              tags: [],
              notes: "",
              iso: 400,
              color_type: "bw",
              film_type: "negative",
            },
            stock: {
              rolls: 12,
              formats: ["135"],
              by_format: [
                { format: "135", rolls: 12, low: false, expired: false },
              ],
              low: false,
              expired: false,
            },
          },
          {
            name_key: "hp5 400",
            name: "HP5 400",
            count: 0,
            counts: {},
            card: { id: 3, name: "HP5 400", rating: null, tags: [], notes: "" },
            suggested: { name: "Ilford HP5 Plus 400", count: 1 },
          },
        ],
      },
    });

    renderPage("film");

    expect(
      (await screen.findAllByText("Формат 135 (35мм) — 12 шт.")).length
    ).toBeGreaterThan(0);
    expect(screen.queryByText("В запасе: 12 шт.")).toBeNull();
    for (const label of ["ISO 400", "Ч/Б", "Негатив"]) {
      expect(
        screen.getAllByText(label).some((node) =>
          node.classList.contains("badge")
        )
      ).toBe(true);
    }
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Объединить с «Ilford HP5 Plus 400»",
      })[0]
    );

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/merge/", {
        kind: "film",
        card_id: 3,
        target_name: "Ilford HP5 Plus 400",
      })
    );
  });

  test("ручное слияние: строка-цель выбирается из списка", async () => {
    api.get.mockResolvedValue({
      data: {
        kind: "film",
        summary: {},
        rows: [
          {
            name_key: "hp5 400",
            name: "HP5 400",
            count: 1,
            counts: { scans: 1 },
            card: { id: 3, name: "HP5 400", rating: null, tags: [], notes: "" },
          },
          {
            name_key: "ilford hp5 plus 400",
            name: "Ilford HP5 Plus 400",
            count: 2,
            counts: { scans: 2 },
            card: null,
          },
        ],
      },
    });

    renderPage("film");

    const sourceName = (await screen.findAllByText("HP5 400"))[0];
    const sourceRow = sourceName.closest("tr");
    fireEvent.click(
      within(sourceRow).getByRole("button", {
        name: "Объединить с…",
      })
    );

    const select = screen.getByLabelText("Объединить с");
    expect(
      within(select).queryByRole("option", { name: "HP5 400" })
    ).toBeNull();
    fireEvent.change(select, {
      target: { value: "ilford hp5 plus 400" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Объединить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/merge/", {
        kind: "film",
        source_name: "HP5 400",
        target_name: "Ilford HP5 Plus 400",
      })
    );
  });
});
