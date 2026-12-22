// frontend/src/pages/ScanCatalog.test.js
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), delete: vi.fn(), post: vi.fn() },
}));
vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true, loading: false }),
}));
vi.mock("../../hooks/useFileExport", () => ({
  useFileExport: () => ({
    isExporting: false,
    exportProgress: 0,
    exportFile: vi.fn((fetcher) => fetcher({})),
  }),
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import api from "../../api/api";
import i18n from "../../i18n";
import ScanCatalog from "./ScanCatalog";

const SCAN = {
  id: 1,
  catalog_number: 90,
  scan_date: "2026-11-14",
  location: "Рыбинск",
  camera: "Pentax Spotmatic SP",
  lenses: "Гелиос 44 М4",
  film: "Kodak Vision 250D",
  film_format: "135",
  frames: 24,
  development_type: "lab",
  developer: "",
  dilution: "",
  development_time: null,
  lab_name: "Максилаб, СПб",
  comments: "В камере",
  link: "",
};

const DRAFT = {
  id: 7,
  kind: "draft",
  catalog_number: null,
  scan_date: "2026-12-05",
  film: "Bergger Pancro 400",
  film_format: "120",
  frames: 8,
  camera: "Nikon FE2",
  lenses: "",
  location: "",
  comments: "",
  development_type: "home",
  developer: "D-76",
  dilution: "1+50",
  development_time: 8,
  lab_name: "",
  link: "https://example.com/draft",
  ei: 400,
};

const FILTER_OPTIONS = {
  films: ["Kodak Vision 250D"],
  cameras: ["Pentax Spotmatic SP"],
  lenses: ["Гелиос 44 М4"],
  film_formats: ["120", "135"],
  ei_values: [400, 1600],
  has_unset_format: true,
  has_unset_ei: true,
  catalog_count: 1,
};

const KNOWLEDGE_OVERVIEWS = {
  camera: [
    { name_key: "pentax spotmatic sp", name: "Pentax Spotmatic SP", card: { id: 11, notes: "" } },
    { name_key: "nikon fe2", name: "Nikon FE2", card: { id: 12, notes: "" } },
  ],
  lens: [
    { name_key: "гелиос 44 м4", name: "Гелиос 44 М4", card: { id: 21, notes: "" } },
  ],
  film: [
    { name_key: "kodak vision 250d", name: "Kodak Vision 250D", card: { id: 31, notes: "" } },
    { name_key: "bergger pancro 400", name: "Bergger Pancro 400", card: { id: 32, notes: "" } },
  ],
  developer: [
    { name_key: "d-76", name: "D-76", card: { id: 41, notes: "" } },
  ],
  lab: [
    {
      name_key: "максилаб, спб",
      name: "Максилаб, СПб",
      card: {
        id: 51,
        notes: "",
        address: "Санкт-Петербург, ул. Примерная, 1",
        url: "https://example.com",
      },
    },
  ],
};

const respond = (url) => {
  if (url.startsWith("/knowledge/overview/?kind=")) {
    const kind = new URL(url, "http://localhost").searchParams.get("kind");
    return { data: { rows: KNOWLEDGE_OVERVIEWS[kind] || [] } };
  }
  if (url.startsWith("/scans/filter_options/")) {
    return { data: FILTER_OPTIONS };
  }
  if (url.startsWith("/scans/")) {
    return {
      data: {
        results: [{ ...SCAN, kind: "scan" }, DRAFT],
        count: 2,
        scan_count: 1,
        draft_count: 1,
      },
    };
  }
  return { data: [] };
};

// Показывает адрес: проверяем, что фильтры сохраняются в URL.
const LocationProbe = () => {
  const location = useLocation();
  return <span data-testid="location">{location.search}</span>;
};

const renderPage = (entry = "/catalog") => {
  // Свой клиент на тест: кэш не протекает между проверками.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="/catalog"
            element={
              <>
                <ScanCatalog />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("ScanCatalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    api.get.mockImplementation((url) => Promise.resolve(respond(url)));
  });

  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  test("показывает записи каталога и черновик отдельной строкой", async () => {
    renderPage();

    expect(await screen.findAllByText("Kodak Vision 250D")).not.toHaveLength(0);
    expect(screen.getAllByText("Рыбинск").length).toBeGreaterThan(0);
    // Черновик — в той же таблице, с пометкой вместо номера листа.
    expect(screen.getAllByText("Bergger Pancro 400").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Черновик").length).toBeGreaterThan(0);
  });

  // Кнопка «Копировать» должна выглядеть одинаково у готовой записи и у
  // черновика: раньше в черновиках она была зелёной, а в записях — серой.
  test("кнопка «Копировать» одинаковая у записи и у черновика", async () => {
    renderPage();

    const buttons = await screen.findAllByTitle("Копировать");

    expect(buttons.length).toBeGreaterThanOrEqual(2);
    buttons.forEach((button) => {
      expect(button).toHaveClass("btn-outline-secondary");
    });
  });

  // Колонка «Действия» должна ужиматься по содержимому: при фиксированных
  // 150px три кнопки по 40px с отступами не помещались и «Удалить» вылезала
  // за правый край таблицы.
  test("колонка «Действия» занимает ширину по содержимому", async () => {
    renderPage();

    const header = (await screen.findAllByRole("columnheader")).find(
      (cell) => cell.textContent.trim() === "Действия"
    );

    expect(header).toBeDefined();
    expect(header).toHaveClass("text-nowrap");
    expect(header).toHaveStyle({ width: "1%" });
  });

  test("под названием плёнки видны формат и кадры", async () => {
    renderPage();

    // Формат и кадры — второй строкой в ячейке «Плёнка»: и у скана, и у
    // черновика (у черновика они появляются сразу после списания катушки).
    expect(
      (await screen.findAllByText("135 (35мм) · 24 кд.")).length
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("120 · 8 кд.").length).toBeGreaterThan(0);
  });

  test("страница и размер страницы уходят в запрос списка", async () => {
    renderPage();

    await screen.findAllByText("Kodak Vision 250D");

    expect(api.get).toHaveBeenCalledWith(
      "/scans/?page=1&per_page=20",
      expect.anything()
    );
  });

  // Ссылка на каталог с фильтром приходит из «Техники» (`/catalog?camera=…`).
  // Страницы в адресе нет — значит и в запросе она первая.
  test("глубокая ссылка применяет фильтр и открывает первую страницу", async () => {
    renderPage("/catalog?camera=Nikon%20FM2");

    await screen.findAllByText("Kodak Vision 250D");

    const listCalls = api.get.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith("/scans/?"));

    expect(listCalls.some((url) => url.includes("camera=Nikon+FM2"))).toBe(
      true
    );
    expect(listCalls.every((url) => url.includes("page=1"))).toBe(true);
  });

  test("404 «Invalid page» возвращает на первую страницу вместо ошибки", async () => {
    api.get.mockImplementation((url) => {
      if (url.startsWith("/scans/?") && url.includes("page=3")) {
        return Promise.reject({
          response: { status: 404, data: { detail: "Invalid page." } },
        });
      }
      return Promise.resolve(respond(url));
    });

    renderPage("/catalog?page=3");

    expect(await screen.findAllByText("Kodak Vision 250D")).not.toHaveLength(0);
    expect(api.get).toHaveBeenCalledWith(
      "/scans/?page=1&per_page=20",
      expect.anything()
    );
    // Страница вычищается и из адреса — ссылку можно сохранить.
    await waitFor(() =>
      expect(screen.getByTestId("location")).not.toHaveTextContent("page=3")
    );
  });

  // Пагинация живёт в адресе: ссылка на вторую страницу самодостаточна.
  test("переключение страницы меняет адрес и запрос", async () => {
    api.get.mockImplementation((url) => {
      if (url.startsWith("/scans/?")) {
        return Promise.resolve({ data: { results: [SCAN], count: 45 } });
      }
      return Promise.resolve(respond(url));
    });

    renderPage();

    await screen.findAllByText("Kodak Vision 250D");

    fireEvent.click(screen.getByRole("button", { name: "2" }));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("page=2")
    );
    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining("page=2"),
      expect.anything()
    );
  });

  // «Применить» переносит фильтры в адрес: возврат из формы и перезагрузка
  // открывают тот же отфильтрованный список.
  test("«Применить» сохраняет фильтры в адресе", async () => {
    renderPage("/catalog?camera=Nikon%20FM2");

    await screen.findAllByText("Kodak Vision 250D");

    fireEvent.change(
      document.querySelector('select[name="development_type"]'),
      { target: { name: "development_type", value: "home" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /Применить/ }));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(
        "?development_type=home&camera=Nikon+FM2"
      )
    );
    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining("development_type=home"),
      expect.anything()
    );
  });

  test("черновик показывает те же поля, что и запись", async () => {
    renderPage();

    expect(
      (await screen.findAllByRole("link", { name: "D-76" })).length
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("(1+50)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("8:00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("EI 400").length).toBeGreaterThan(0);
  });

  test("глубокая ссылка с мультифильтрами уходит в запрос", async () => {
    renderPage(
      "/catalog?film_format=120&film_format=135&ei=400&camera=Nikon%20FE2"
    );

    await screen.findAllByText("Kodak Vision 250D");

    const listCalls = api.get.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith("/scans/?"));
    const params = new URL(listCalls[listCalls.length - 1], "http://x")
      .searchParams;

    expect(params.getAll("film_format")).toEqual(["120", "135"]);
    expect(params.getAll("ei")).toEqual(["400"]);
    expect(params.getAll("camera")).toEqual(["Nikon FE2"]);
  });

  test("пилюли формата и EI добавляют повторяющиеся параметры", async () => {
    renderPage();

    await screen.findAllByText("Kodak Vision 250D");

    fireEvent.click(screen.getByLabelText("120"));
    fireEvent.click(screen.getByLabelText("135 (35 мм)"));
    fireEvent.click(screen.getByLabelText("400"));
    fireEvent.click(screen.getByRole("button", { name: /Применить/ }));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(
        "?film_format=120&film_format=135&ei=400"
      )
    );
  });

  test("чип снимает одно значение фильтра и сбрасывает страницу", async () => {
    renderPage(
      "/catalog?film_format=120&film_format=135&ei=400&page=2"
    );

    await screen.findAllByText("Kodak Vision 250D");

    const chip = screen.getByText("Формат: 135 (35 мм)").closest(".badge");
    fireEvent.click(
      within(chip).getByRole("button", { name: "Убрать фильтр" })
    );

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(
        "?film_format=120&ei=400"
      )
    );
    expect(screen.getByTestId("location")).not.toHaveTextContent("page=2");
  });

  test("этикетки печатаются по текущему фильтру", async () => {
    renderPage("/catalog?film_format=120&ei=400");

    await screen.findAllByText("Kodak Vision 250D");

    const button = screen.getByRole("button", { name: "Этикетки (1)" });
    fireEvent.click(button);

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        "/scans/export-labels/file/?film_format=120&ei=400",
        expect.anything()
      )
    );
  });

  test("экспорт Excel всегда без фильтров", async () => {
    renderPage("/catalog?camera=Nikon%20FE2");

    await screen.findAllByText("Kodak Vision 250D");

    const exportButton = screen.getByTitle(
      /Экспортировать весь каталог/
    );
    fireEvent.click(exportButton);

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        "/scans/export_xlsx/",
        expect.anything()
      )
    );
  });

  test("названия из каталога ведут на конкретные карточки справочника", async () => {
    renderPage();

    await screen.findAllByText("Kodak Vision 250D");

    const expectLink = async (name, path) => {
      await waitFor(() =>
        expect(
          screen
            .getAllByRole("link", { name })
            .every((link) => link.getAttribute("href") === path)
        ).toBe(true)
      );
      const links = screen.getAllByRole("link", { name });
      expect(links.length).toBeGreaterThan(0);
    };

    await expectLink("Pentax Spotmatic SP", "/knowledge/cameras/11");
    await expectLink("Гелиос 44 М4", "/knowledge/lenses/21");
    await expectLink("Kodak Vision 250D", "/knowledge/films/31");
    await expectLink("Nikon FE2", "/knowledge/cameras/12");
    await expectLink("Bergger Pancro 400", "/knowledge/films/32");
    await expectLink("D-76", "/knowledge/developers/41");
    await expectLink("Максилаб, СПб", "/knowledge/labs/51");
  });

  test("заголовок номера локализован: № в RU и # в EN", async () => {
    const first = renderPage();
    expect(
      (await screen.findAllByRole("columnheader")).some(
        (cell) => cell.textContent.trim() === "№"
      )
    ).toBe(true);
    first.unmount();

    await act(async () => {
      await i18n.changeLanguage("en");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    renderPage();
    expect(
      (await screen.findAllByRole("columnheader")).some(
        (cell) => cell.textContent.trim() === "#"
      )
    ).toBe(true);
  });
});
