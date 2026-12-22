import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn() },
}));
vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ currency: "RUB" }),
}));
vi.mock("../../hooks/useLanguage", () => ({
  useLanguage: () => ({ locale: "ru-RU" }),
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import api from "../../api/api";
import KnowledgeDetail from "./KnowledgeDetail";

const renderDetail = (kind, id, entry) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="/knowledge/:section/:id"
            element={<KnowledgeDetail kind={kind} />}
          />
          <Route
            path="/knowledge/:section/edit/:id"
            element={<div>edit form</div>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("KnowledgeDetail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("показывает карточку камеры, Markdown-заметку и ссылку на каталог", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/knowledge/cameras/5/") {
        return Promise.resolve({
          data: {
            id: 5,
            name: "Nikon FE2",
            brand: "Nikon",
            mount: "Nikon F",
            status: "in_use",
            condition: "good",
            years: "1983–1988",
            notes: "**Проверена** на ТО",
            tags: ["любимая"],
            rating: 5,
          },
        });
      }
      if (url === "/knowledge/overview/?kind=camera") {
        return Promise.resolve({
          data: {
            rows: [
              {
                name_key: "nikon fe2",
                name: "Nikon FE2",
                count: 3,
                first_use: "2024-01-01",
                last_use: "2024-05-01",
                card: { id: 5 },
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    renderDetail("camera", "5", "/knowledge/cameras/5");

    expect(await screen.findByRole("heading", { name: /Nikon FE2/ })).toBeInTheDocument();
    expect(screen.getByText("Nikon")).toBeInTheDocument();
    expect(screen.getByText("Проверена").tagName).toBe("STRONG");
    expect(screen.getByText("любимая")).toBeInTheDocument();

    const catalogLink = screen.getByRole("link", { name: /Записей: 3/ });
    expect(catalogLink).toHaveAttribute(
      "href",
      "/catalog?camera=Nikon%20FE2"
    );
    expect(
      screen.getByRole("link", { name: "Редактировать" })
    ).toHaveAttribute("href", "/knowledge/cameras/edit/5");
    expect(
      screen.getByRole("link", { name: "Назад" })
    ).toHaveAttribute("href", "/knowledge/cameras");
  });

  test("кнопка «Назад» возвращает туда, откуда открыли карточку", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/knowledge/cameras/5/") {
        return Promise.resolve({
          data: { id: 5, name: "Nikon FE2", notes: "" },
        });
      }
      return Promise.resolve({ data: { rows: [] } });
    });

    renderDetail("camera", "5", {
      pathname: "/knowledge/cameras/5",
      state: { from: "/catalog?film=HP5&camera=Nikon%20FE2" },
    });

    expect(
      await screen.findByRole("heading", { name: /Nikon FE2/ })
    ).toBeInTheDocument();

    const backLink = screen.getByRole("link", { name: "Назад" });
    const url = new URL(backLink.getAttribute("href"), "http://localhost");
    expect(url.pathname).toBe("/catalog");
    expect(url.searchParams.get("film")).toBe("HP5");
    expect(url.searchParams.get("camera")).toBe("Nikon FE2");
  });

  test("лаборатория показывает адрес, сайт и использование в сканах", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/knowledge/labs/5/") {
        return Promise.resolve({
          data: {
            id: 5,
            name: "Максилаб",
            address: "Санкт-Петербург, ул. Примерная, 1",
            url: "https://example.com",
            notes: "Сканируют на Noritsu",
            rating: 4,
            tags: ["скан"],
          },
        });
      }
      if (url === "/knowledge/overview/?kind=lab") {
        return Promise.resolve({
          data: {
            rows: [
              {
                name_key: "максилаб",
                name: "Максилаб",
                count: 3,
                counts: { scans: 2, drafts: 1 },
                card: { id: 5 },
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    renderDetail("lab", "5", "/knowledge/labs/5");

    expect(await screen.findByRole("heading", { name: /Максилаб/ })).toBeInTheDocument();
    expect(
      screen.getByText("Санкт-Петербург, ул. Примерная, 1")
    ).toBeInTheDocument();
    const siteLink = screen.getByRole("link", { name: "https://example.com" });
    expect(siteLink).toHaveAttribute("href", "https://example.com");
    expect(siteLink).toHaveAttribute("target", "_blank");
    expect(
      screen.getByRole("link", { name: /Сканов: 2/ })
    ).toHaveAttribute("href", "/catalog?search=%D0%9C%D0%B0%D0%BA%D1%81%D0%B8%D0%BB%D0%B0%D0%B1");
    expect(
      screen.getByRole("link", { name: /Черновиков: 1/ })
    ).toHaveAttribute("href", "/catalog?search=%D0%9C%D0%B0%D0%BA%D1%81%D0%B8%D0%BB%D0%B0%D0%B1");
    expect(
      screen.getByRole("link", { name: "Назад" })
    ).toHaveAttribute("href", "/knowledge/labs");
  });

  test("плёнка показывает остатки по форматам ссылками в запасы", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/knowledge/films/9/") {
        return Promise.resolve({
          data: {
            id: 9,
            name: "Ilford HP5 Plus 400",
            iso: 400,
            color_type: "bw",
            film_type: "negative",
            notes: "",
          },
        });
      }
      if (url === "/knowledge/overview/?kind=film") {
        return Promise.resolve({
          data: {
            rows: [
              {
                name_key: "ilford hp5 plus 400",
                name: "Ilford HP5 Plus 400",
                count: 2,
                counts: { scans: 1, recipes: 1 },
                stock: {
                  rolls: 2,
                  formats: ["120"],
                  by_format: [
                    { format: "120", rolls: 2, low: false, expired: false },
                  ],
                },
                card: { id: 9 },
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    renderDetail("film", "9", "/knowledge/films/9");

    expect(await screen.findByRole("heading", { name: /Ilford HP5 Plus 400/ })).toBeInTheDocument();
    const stockLink = screen.getByRole("link", {
      name: /Формат 120 — 2 шт\./,
    });
    const stockUrl = new URL(stockLink.getAttribute("href"), "http://localhost");
    expect(stockUrl.pathname).toBe("/films");
    expect(stockUrl.searchParams.get("search")).toBe("Ilford HP5 Plus 400");
    expect(stockUrl.searchParams.get("format")).toBe("120");
    expect(
      screen.getByRole("link", { name: /Рецептов: 1/ })
    ).toHaveAttribute("href", "/devchart?film=Ilford%20HP5%20Plus%20400");
  });
});
