// frontend/src/pages/ScanRecord.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));
vi.mock("../../hooks/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import api from "../../api/api";
import ScanRecord from "./ScanRecord";
import { queryKeys } from "../../queryClient";
import { usePageTitle } from "../../hooks/usePageTitle";

const REFERENCE_RESPONSE = (url) => {
  if (url === "/scans/cameras/") return { data: ["Nikon FM2"] };
  if (url === "/scans/lenses/") return { data: [] };
  if (url === "/knowledge/cameras/") {
    return {
      data: [
        { id: 1, name: "Nikon FM2", notes: "требует замены уплотнителя" },
        { id: 2, name: "Nikon F3", notes: "" },
      ],
    };
  }
  if (url === "/knowledge/lenses/") {
    return {
      data: [
        { id: 1, name: "Гелиос 44-2", notes: "мягкий на открытой" },
        { id: 2, name: "Юпитер 37А", notes: "требует пересмазки" },
        { id: 3, name: "Индустар 50-2", notes: "" },
      ],
    };
  }
  return { data: [] };
};

const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

const withQueryClient = (node, client = makeClient()) => (
  <QueryClientProvider client={client}>{node}</QueryClientProvider>
);

const renderForm = (client = makeClient()) =>
  render(
    withQueryClient(
      <MemoryRouter initialEntries={["/catalog/new"]}>
        <Routes>
          <Route path="/catalog/new" element={<ScanRecord />} />
          <Route path="/catalog" element={<div>каталог</div>} />
        </Routes>
      </MemoryRouter>,
      client
    )
  );

// Черновик-источник: форма открывается с заполненными полями.
const DRAFT_SOURCE = {
  id: 7,
  scan_date: "2024-05-01",
  film: "HP5",
  camera: "Nikon FM2",
  lenses: "",
  location: "Moscow",
  comments: "",
};

// Показывает адрес каталога, в который вернулась форма.
const CatalogProbe = () => {
  const location = useLocation();
  return <div data-testid="catalog-search">{location.search}</div>;
};

const cameraInput = async (container) => {
  await waitFor(() =>
    expect(container.querySelector('input[name="camera"]')).not.toBeNull()
  );
  return container.querySelector('input[name="camera"]');
};

describe("ScanRecord", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => Promise.resolve(REFERENCE_RESPONSE(url)));
  });

  // Заголовок вкладки раньше всегда был «Новая запись» — при открытых
  // нескольких вкладках терялся контекст, что запись редактируется.
  test("в заголовке вкладки при редактировании — «Редактирование записи»", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/scans/355/") {
        return Promise.resolve({
          data: {
            id: 355,
            scan_date: "2024-05-01",
            location: "Moscow",
            film: "HP5",
            development_type: "home",
          },
        });
      }
      return Promise.resolve(REFERENCE_RESPONSE(url));
    });

    render(
      withQueryClient(
        <MemoryRouter initialEntries={["/catalog/edit/355"]}>
          <Routes>
            <Route path="/catalog/edit/:id" element={<ScanRecord />} />
            <Route path="/catalog" element={<div>каталог</div>} />
          </Routes>
        </MemoryRouter>
      )
    );

    await waitFor(() =>
      expect(usePageTitle).toHaveBeenCalledWith("scans.record.editTitle")
    );
  });

  test("показывает заметку камеры из справочника техники", async () => {
    const { container } = renderForm();
    const input = await cameraInput(container);

    // Регистр и лишние пробелы не важны — как `name_key` на бэкенде.
    fireEvent.change(input, {
      target: { name: "camera", value: "  nikon   fm2 " },
    });

    expect(
      await screen.findByText(/требует замены уплотнителя/)
    ).toBeInTheDocument();
  });

  // В скане объективов может быть несколько — заметку показываем для каждого
  // и подписываем названием, иначе непонятно, к чему комментарий.
  test("показывает заметки для всех объективов из списка", async () => {
    render(
      withQueryClient(
        <MemoryRouter
          initialEntries={[
            {
              pathname: "/catalog/new",
              state: {
                copyFrom: {
                  scan_date: "2024-05-01",
                  film: "HP5",
                  location: "Moscow",
                  lenses:
                    "Гелиос 44-2, Юпитер 37А, Индустар 50-2, Неизвестный 50",
                },
              },
            },
          ]}
        >
          <Routes>
            <Route path="/catalog/new" element={<ScanRecord />} />
          </Routes>
        </MemoryRouter>
      )
    );

    expect(
      await screen.findByText(
        /Заметка про объектив «Гелиос 44-2»: мягкий на открытой/
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Заметка про объектив «Юпитер 37А»: требует пересмазки/)
    ).toBeInTheDocument();
    // Пустая заметка и объектив без карточки плашку не рисуют.
    expect(screen.queryByText(/«Индустар 50-2»:/)).toBeNull();
    expect(screen.queryByText(/«Неизвестный 50»/)).toBeNull();
  });

  test("не показывает заметку для камеры без карточки", async () => {
    const { container } = renderForm();
    const input = await cameraInput(container);

    fireEvent.change(input, { target: { name: "camera", value: "Zenit 12" } });

    expect(screen.queryByText(/Заметка из справочника техники/)).toBeNull();
  });

  test("не ломается, если справочник техники недоступен", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/knowledge/cameras/") return Promise.reject(new Error("500"));
      return Promise.resolve(REFERENCE_RESPONSE(url));
    });

    const { container } = renderForm();
    const input = await cameraInput(container);

    fireEvent.change(input, { target: { name: "camera", value: "Nikon FM2" } });

    expect(input).toHaveValue("Nikon FM2");
    expect(screen.queryByText(/Заметка из справочника техники/)).toBeNull();
  });

  test("сохраняет черновик со страницы создания записи", async () => {
    api.post.mockResolvedValue({ data: { id: 12 } });

    const { container } = renderForm();
    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );

    // Без плёнки и даты черновик не уходит на сервер.
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить черновик" })
    );
    expect(api.post).not.toHaveBeenCalledWith(
      "/scans/drafts/",
      expect.anything()
    );

    fireEvent.change(container.querySelector('input[name="scan_date"]'), {
      target: { name: "scan_date", value: "2024-05-01" },
    });
    fireEvent.change(container.querySelector('input[name="film"]'), {
      target: { name: "film", value: "HP5" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить черновик" })
    );

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/scans/drafts/",
        expect.objectContaining({ film: "HP5", scan_date: "2024-05-01" })
      )
    );
  });

  test("после оформления черновика удаляет его", async () => {
    api.post.mockResolvedValue({ data: { catalog_number: 1 } });
    api.delete.mockResolvedValue({});

    const draft = {
      id: 7,
      scan_date: "2024-05-01",
      film: "HP5",
      film_format: "120",
      frames: 8,
      camera: "Nikon FM2",
      lenses: "",
      location: "Moscow",
      comments: "",
    };

    const { container } = render(
      withQueryClient(
        <MemoryRouter
          initialEntries={[
            { pathname: "/catalog/new", state: { copyFrom: draft, draftId: 7 } },
          ]}
        >
          <Routes>
            <Route path="/catalog/new" element={<ScanRecord />} />
            <Route path="/catalog" element={<div>каталог</div>} />
          </Routes>
        </MemoryRouter>
      )
    );

    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );
    expect(container.querySelector('input[name="film"]')).toHaveValue("HP5");
    // Формат и кадры пришли из черновика (их записало списание катушки).
    expect(container.querySelector('select[name="film_format"]')).toHaveValue(
      "120"
    );
    expect(container.querySelector('input[name="frames"]')).toHaveValue(8);

    fireEvent.submit(container.querySelector("form"));

    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith("/scans/drafts/7/")
    );
    expect(api.post).toHaveBeenCalledWith(
      "/scans/",
      expect.objectContaining({
        film: "HP5",
        location: "Moscow",
        film_format: "120",
        frames: 8,
      })
    );
  });

  test("черновик сохраняет формат и кадры, выбранные вручную", async () => {
    api.post.mockResolvedValue({ data: { id: 13 } });

    const { container } = renderForm();
    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );

    fireEvent.change(container.querySelector('input[name="scan_date"]'), {
      target: { name: "scan_date", value: "2024-05-01" },
    });
    fireEvent.change(container.querySelector('input[name="film"]'), {
      target: { name: "film", value: "HP5" },
    });
    fireEvent.change(container.querySelector('select[name="film_format"]'), {
      target: { name: "film_format", value: "120" },
    });
    fireEvent.change(container.querySelector('input[name="frames"]'), {
      target: { name: "frames", value: "8" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить черновик" })
    );

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/scans/drafts/",
        expect.objectContaining({ film_format: "120", frames: 8 })
      )
    );
  });

  test("пустые кадры уходят на сервер как null", async () => {
    api.post.mockResolvedValue({ data: { catalog_number: 1 } });

    const { container } = renderForm();
    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );

    fireEvent.change(container.querySelector('input[name="scan_date"]'), {
      target: { name: "scan_date", value: "2024-05-01" },
    });
    fireEvent.change(container.querySelector('input[name="location"]'), {
      target: { name: "location", value: "Moscow" },
    });
    fireEvent.change(container.querySelector('input[name="film"]'), {
      target: { name: "film", value: "HP5" },
    });

    fireEvent.submit(container.querySelector("form"));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/scans/",
        expect.objectContaining({ frames: null, film_format: "" })
      )
    );
  });

  // Кэш списка живёт 60 секунд: без явной инвалидации при возврате со страницы
  // редактирования пользователь видел бы старые данные.
  test("после сохранения записи помечает кэш каталога и техники устаревшим", async () => {
    api.post.mockResolvedValue({ data: { id: 1 } });
    api.delete.mockResolvedValue({});

    const client = makeClient();
    // Список каталога в форме не смонтирован — он должен остаться
    // невалидным до возврата на страницу.
    const scansListKey = [...queryKeys.scans, "list", {}, 1, 20];
    client.setQueryData(scansListKey, { results: [], count: 0 });

    const { container } = render(
      withQueryClient(
        <MemoryRouter
          initialEntries={[
            {
              pathname: "/catalog/new",
              state: { copyFrom: DRAFT_SOURCE, draftId: DRAFT_SOURCE.id },
            },
          ]}
        >
          <Routes>
            <Route path="/catalog/new" element={<ScanRecord />} />
            <Route path="/catalog" element={<div>каталог</div>} />
          </Routes>
        </MemoryRouter>,
        client
      )
    );

    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );
    fireEvent.submit(container.querySelector("form"));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/scans/", expect.anything())
    );
    // Каталог помечен устаревшим…
    expect(client.getQueryState(scansListKey).isInvalidated).toBe(true);
    // …а история техники, которая смонтирована в форме, перечиталась сразу.
    await waitFor(() =>
      expect(
        api.get.mock.calls.filter(([url]) => url === "/knowledge/cameras/").length
      ).toBeGreaterThan(1)
    );
  });

  test("после сохранения черновика помечает кэш каталога устаревшим", async () => {
    api.post.mockResolvedValue({ data: { id: 12 } });

    const client = makeClient();
    const draftsKey = [...queryKeys.scans, "drafts"];
    client.setQueryData(draftsKey, []);

    const { container } = renderForm(client);
    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );

    fireEvent.change(container.querySelector('input[name="scan_date"]'), {
      target: { name: "scan_date", value: "2024-05-01" },
    });
    fireEvent.change(container.querySelector('input[name="film"]'), {
      target: { name: "film", value: "HP5" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить черновик" })
    );

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/scans/drafts/",
        expect.anything()
      )
    );
    expect(client.getQueryState(draftsKey).isInvalidated).toBe(true);
  });

  test("черновик сохраняет все поля записи", async () => {
    api.post.mockResolvedValue({ data: { id: 14 } });

    const { container } = renderForm();
    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );

    const change = (selector, value) =>
      fireEvent.change(container.querySelector(selector), {
        target: { value },
      });

    change('input[name="scan_date"]', "2024-05-01");
    change('input[name="film"]', "HP5");
    change('input[name="location"]', "Moscow");
    change('input[name="camera"]', "Nikon FM2");
    change('select[name="film_format"]', "120");
    change('input[name="frames"]', "8");
    change('input[name="ei"]', "400");
    change('input[name="developer"]', "D-76");
    change('input[name="dilution"]', "1+50");
    change('input[name="development_time"]', "8:15");
    change('input[name="link"]', "https://example.com/scans");
    change('textarea[name="comments"]', "note");

    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить черновик" })
    );

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/scans/drafts/",
        expect.objectContaining({
          scan_date: "2024-05-01",
          film: "HP5",
          location: "Moscow",
          camera: "Nikon FM2",
          film_format: "120",
          frames: 8,
          ei: 400,
          development_type: "home",
          developer: "D-76",
          dilution: "1+50",
          development_time: 8.25,
          lab_name: "",
          link: "https://example.com/scans",
          comments: "note",
        })
      )
    );
  });

  test("при открытии черновика сохраняется его дата съёмки", async () => {
    const draft = {
      ...DRAFT_SOURCE,
      scan_date: "2023-07-15",
      ei: 25,
      development_type: "home",
      developer: "D-76",
      dilution: "1+50",
      development_time: 8.25,
      link: "https://example.com/draft",
    };

    const { container } = render(
      withQueryClient(
        <MemoryRouter
          initialEntries={[
            { pathname: "/catalog/new", state: { copyFrom: draft, draftId: 7 } },
          ]}
        >
          <Routes>
            <Route path="/catalog/new" element={<ScanRecord />} />
          </Routes>
        </MemoryRouter>
      )
    );

    await waitFor(() =>
      expect(container.querySelector('input[name="scan_date"]')).toHaveValue(
        "2023-07-15"
      )
    );
    expect(container.querySelector('input[name="ei"]')).toHaveValue(25);
    expect(container.querySelector('input[name="developer"]')).toHaveValue(
      "D-76"
    );
    expect(container.querySelector('input[name="dilution"]')).toHaveValue(
      "1+50"
    );
    expect(
      container.querySelector('input[name="development_time"]')
    ).toHaveValue("8:15");
    expect(container.querySelector('input[name="link"]')).toHaveValue(
      "https://example.com/draft"
    );
  });

  // Фильтры каталога живут в адресе; форма должна вернуть в тот же список.
  test("после сохранения возвращает в каталог с теми же фильтрами", async () => {
    api.post.mockResolvedValue({ data: { id: 1 } });
    api.delete.mockResolvedValue({});

    const client = makeClient();
    const { container } = render(
      withQueryClient(
        <MemoryRouter
          initialEntries={[
            {
              pathname: "/catalog/new",
              state: {
                copyFrom: DRAFT_SOURCE,
                draftId: DRAFT_SOURCE.id,
                listSearch: "camera=Nikon+FM2",
              },
            },
          ]}
        >
          <Routes>
            <Route path="/catalog/new" element={<ScanRecord />} />
            <Route path="/catalog" element={<CatalogProbe />} />
          </Routes>
        </MemoryRouter>,
        client
      )
    );

    await waitFor(() =>
      expect(container.querySelector("form")).not.toBeNull()
    );
    fireEvent.submit(container.querySelector("form"));

    expect(await screen.findByTestId("catalog-search")).toHaveTextContent(
      "?camera=Nikon+FM2"
    );
  });
});
