import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, test } from "vitest";
import { KnowledgeIndexProvider } from "../KnowledgeIndex";
import KnowledgeLink from "./KnowledgeLink";

const index = {
  camera: new Map([
    [
      "nikon fe2",
      {
        id: 7,
        notes: "**Проверена** на ТО",
        card: {
          brand: "Nikon",
          mount: "Nikon F",
          status: "in_use",
          rating: 5,
          tags: ["любимая"],
        },
      },
    ],
  ]),
  lens: new Map(),
  developer: new Map(),
  film: new Map([
    [
      "kodak tri-x 400",
      {
        id: 12,
        notes: "",
        card: {
          iso: 400,
          color_type: "bw",
          film_type: "negative",
          rating: 4,
          tags: ["ч/б"],
        },
        stock: {
          by_format: [{ format: "135", rolls: 5, low: false, expired: false }],
        },
      },
    ],
  ]),
  lab: new Map([
    [
      "максилаб",
      {
        id: 51,
        notes: "Сканируют на Noritsu",
        card: {
          address: "Санкт-Петербург, ул. Примерная, 1",
          url: "https://example.com",
          rating: 4,
          tags: ["скан"],
        },
      },
    ],
  ]),
};

const renderLink = (props, value = index) =>
  render(
    <MemoryRouter>
      <KnowledgeIndexProvider value={value ?? undefined}>
        <KnowledgeLink {...props} />
      </KnowledgeIndexProvider>
    </MemoryRouter>
  );

const LocationProbe = () => {
  const location = useLocation();
  return (
    <div data-testid="location-probe">
      {`${location.pathname}${location.search}|${location.state?.from || ""}`}
    </div>
  );
};

describe("KnowledgeLink", () => {
  test("ведёт на карточку и показывает кастомный тултип с Markdown-заметкой", () => {
    renderLink({ kind: "camera", name: "  Nikon FE2 " });

    const link = screen.getByRole("link", { name: "Nikon FE2" });
    expect(link).toHaveAttribute("href", "/knowledge/cameras/7");
    expect(link).not.toHaveAttribute("title");

    fireEvent.mouseEnter(link);

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveClass("knowledge-tooltip");
    expect(tooltip).toHaveTextContent("Камера");
    expect(tooltip).toHaveTextContent("Nikon");
    expect(tooltip).toHaveTextContent("Nikon F");
    expect(tooltip).toHaveTextContent("В работе");
    expect(tooltip).toHaveTextContent("Проверена на ТО");
    expect(screen.getByText("Проверена").tagName).toBe("STRONG");
    expect(link).toHaveAttribute("aria-describedby", tooltip.id);
    expect(
      screen.getByRole("link", { name: "Открыть карточку" })
    ).toHaveAttribute("href", "/knowledge/cameras/7");
  });

  test("показывает мини-карточку плёнки без заметки, с фактами и остатками", () => {
    renderLink({ kind: "film", name: "Kodak Tri-X 400" });

    fireEvent.mouseEnter(screen.getByRole("link", { name: "Kodak Tri-X 400" }));

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("Плёнка");
    expect(tooltip).toHaveTextContent("ISO 400");
    expect(tooltip).toHaveTextContent("Ч/Б");
    expect(tooltip).toHaveTextContent("Негатив");
    expect(tooltip).toHaveTextContent("5 шт.");
    expect(tooltip).toHaveTextContent("ч/б");
    expect(tooltip.querySelector(".knowledge-tooltip-note")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Открыть карточку" })
    ).toHaveAttribute("href", "/knowledge/films/12");
  });

  test("показывает адрес и сайт лаборатории в мини-карточке", () => {
    renderLink({ kind: "lab", name: "Максилаб" });

    fireEvent.mouseEnter(screen.getByRole("link", { name: "Максилаб" }));

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("Лаборатория");
    expect(tooltip).toHaveTextContent("Санкт-Петербург, ул. Примерная, 1");
    expect(tooltip).toHaveTextContent("скан");
    const siteLink = screen.getByRole("link", {
      name: /https:\/\/example\.com/,
    });
    expect(siteLink).toHaveAttribute("href", "https://example.com");
    expect(siteLink).toHaveAttribute("target", "_blank");
    expect(tooltip.querySelector(".knowledge-tooltip-facts")).not.toHaveTextContent(
      "https://example.com"
    );
    expect(
      screen.getByRole("link", { name: "Открыть карточку" })
    ).toHaveAttribute("href", "/knowledge/labs/51");
  });

  test("передаёт исходный адрес, чтобы «Назад» вернула туда, откуда пришли", () => {
    render(
      <MemoryRouter initialEntries={["/catalog?film=HP5"]}>
        <KnowledgeIndexProvider value={index}>
          <Routes>
            <Route
              path="/catalog"
              element={<KnowledgeLink kind="film" name="Kodak Tri-X 400" />}
            />
            <Route
              path="/knowledge/films/:id"
              element={<LocationProbe />}
            />
          </Routes>
        </KnowledgeIndexProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("link", { name: "Kodak Tri-X 400" }));

    expect(screen.getByTestId("location-probe")).toHaveTextContent(
      "/knowledge/films/12|/catalog?film=HP5"
    );
  });

  test("без карточки ведёт на форму заполнения с именем", () => {
    renderLink({ kind: "camera", name: "Nikon FM3A" });

    const link = screen.getByRole("link", { name: "Nikon FM3A" });
    expect(link).toHaveAttribute(
      "href",
      "/knowledge/cameras/new?name=Nikon+FM3A"
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
