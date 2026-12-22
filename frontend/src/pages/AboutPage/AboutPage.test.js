// frontend/src/pages/AboutPage/AboutPage.test.js
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import i18n from "../../i18n";
import AboutPage from "./AboutPage";

const fetchMock = vi.fn();

const respond = (text) =>
  Promise.resolve({ ok: true, text: () => Promise.resolve(text) });

const LocationProbe = () => {
  const location = useLocation();
  return <span data-testid="path">{location.pathname}</span>;
};

const renderHelp = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AboutPage />
      <LocationProbe />
    </MemoryRouter>
  );

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
  window.scrollTo = vi.fn();
});

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("ru");
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe("AboutPage — URL и язык", () => {
  test("открывает статью по глубокой ссылке и переключает язык", async () => {
    fetchMock.mockImplementation((url) => {
      if (url === "/content/ru/features/timer.md") return respond("# RU Timer");
      if (url === "/content/en/features/timer.md") return respond("# EN Timer");
      return Promise.resolve({ ok: false });
    });

    renderHelp("/about/features/timer");

    expect(await screen.findByText("RU Timer")).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/about/features/timer");

    await act(async () => {
      await i18n.changeLanguage("en");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(await screen.findByText("EN Timer")).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/about/features/timer");
  });

  test("внутренняя ссылка меняет URL, а не только контент", async () => {
    fetchMock.mockImplementation((url) => {
      if (url === "/content/ru/about.md") {
        return respond("# RU About\n\n[Calcs](features/calcs.md)");
      }
      if (url === "/content/ru/features/calcs.md") return respond("# RU Calcs");
      return Promise.resolve({ ok: false, status: 404 });
    });

    renderHelp("/about");

    expect(await screen.findByText("RU About")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Calcs/i }));

    expect(await screen.findByText("RU Calcs")).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent(
      "/about/features/calcs"
    );
  });

  test("рендерит GFM-таблицы из справки", async () => {
    fetchMock.mockImplementation((url) => {
      if (url === "/content/ru/features/knowledge.md") {
        return respond(
          "# База знаний\n\n| Раздел | Что хранит |\n| --- | --- |\n| Камеры | Формат, байонет |"
        );
      }
      return Promise.resolve({ ok: false, status: 404 });
    });

    renderHelp("/about/features/knowledge");

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Раздел" })
    ).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Камеры" })).toBeInTheDocument();
    expect(
      screen.getByRole("cell", { name: "Формат, байонет" })
    ).toBeInTheDocument();
  });

  test("если перевода статьи нет — показывает ошибку, а не русский текст", async () => {
    fetchMock.mockImplementation((url) => {
      if (url === "/content/en/features/missing.md") {
        return Promise.resolve({ ok: false, status: 404 });
      }
      return Promise.resolve({ ok: false, status: 404 });
    });

    await act(async () => {
      await i18n.changeLanguage("en");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    renderHelp("/about/features/missing");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      i18n.t("about.notAvailable")
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/content/ru/features/missing.md"
    );
  });
});
