// frontend/src/pages/Knowledge/KnowledgeForm.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));
vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ currency: "RUB" }),
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { toast } from "react-toastify";
import api from "../../api/api";
import { queryKeys } from "../../queryClient";
import KnowledgeForm from "./KnowledgeForm";

const renderForm = (
  entry,
  // Форма после сохранения инвалидирует кэш списков — нужен QueryClient.
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/knowledge/cameras" element={<div>gear cameras list</div>} />
          <Route path="/knowledge/lenses" element={<div>gear lenses list</div>} />
          <Route
            path="/knowledge/cameras/new"
            element={<KnowledgeForm kind="camera" />}
          />
          <Route
            path="/knowledge/cameras/edit/:id"
            element={<KnowledgeForm kind="camera" />}
          />
          <Route path="/knowledge/cameras/:id" element={<div>detail</div>} />
          <Route
            path="/knowledge/lenses/new"
            element={<KnowledgeForm kind="lens" />}
          />
          <Route
            path="/knowledge/lenses/edit/:id"
            element={<KnowledgeForm kind="lens" />}
          />
          <Route path="/knowledge/lenses/:id" element={<div>detail</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("KnowledgeForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.put.mockResolvedValue({ data: {} });
  });

  test("разбирает название объектива в поля при открытии из истории", () => {
    renderForm("/knowledge/lenses/new?name=Nikkor%2085%201.8");

    expect(screen.getByLabelText("Название*")).toHaveValue("Nikkor 85 1.8");
    // Фикс: фокусное одно, второе поле не показываем.
    expect(screen.getByLabelText("Фокусное расстояние (мм)")).toHaveValue(85);
    expect(screen.queryByLabelText("Фокусное до (мм)")).toBeNull();
    expect(screen.getByLabelText("Диафрагма до (f/)")).toHaveValue(1.8);
    expect(screen.getByRole("button", { name: "Фикс" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(
      screen.getByText("Поля подставлены из названия — проверьте значения.")
    ).toBeInTheDocument();
  });

  test("для камеры подставляет бренд", () => {
    renderForm("/knowledge/cameras/new?name=Nikon%20FM2");

    expect(screen.getByLabelText("Бренд")).toHaveValue("Nikon");
  });

  test("не выдумывает значения для неоднозначного названия", () => {
    renderForm("/knowledge/lenses/new?name=Helios%2044-2");

    expect(screen.getByLabelText("Фокусное от (мм)")).toHaveValue(null);
    expect(screen.queryByText(/Поля подставлены/)).toBeNull();
  });

  test("предлагает обновить записи каталога при переименовании карточки", async () => {
    api.get.mockResolvedValue({
      data: { id: 5, name: "Nikon FM2", status: "in_use", notes: "" },
    });
    api.post.mockImplementation((url, payload) =>
      Promise.resolve({
        data: payload?.dry_run ? { matched: 2 } : { updated: 2 },
      })
    );

    renderForm("/knowledge/cameras/edit/5");

    const nameInput = await screen.findByLabelText("Название*");
    await waitFor(() => expect(nameInput).toHaveValue("Nikon FM2"));

    fireEvent.change(nameInput, { target: { value: "Nikon FM2 (ч/б)" } });

    const checkbox = await screen.findByLabelText(
      "Также обновить 2 записи в каталоге сканов",
      {},
      { timeout: 2000 }
    );
    expect(checkbox).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(api.put).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith("/knowledge/rename/", {
      field: "camera",
      from: "Nikon FM2",
      to: "Nikon FM2 (ч/б)",
    });
  });

  test("новая карточка из истории: смена названия тоже предлагает обновить каталог", async () => {
    api.post.mockImplementation((url, payload) => {
      if (url === "/knowledge/lenses/") {
        return Promise.resolve({ data: { id: 9 } });
      }
      if (url === "/knowledge/rename/") {
        return Promise.resolve({
          data: payload?.dry_run ? { matched: 3 } : { updated: 3 },
        });
      }
      return Promise.resolve({ data: {} });
    });

    renderForm("/knowledge/lenses/new?name=Nikkor%2085%201.8");

    const nameInput = await screen.findByLabelText("Название*");
    fireEvent.change(nameInput, {
      target: { value: "Nikon Nikkor 85mm f/1.8" },
    });

    const checkbox = await screen.findByLabelText(
      "Также обновить 3 записи в каталоге сканов",
      {},
      { timeout: 2000 }
    );
    expect(checkbox).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/lenses/", expect.anything())
    );
    expect(api.post).toHaveBeenCalledWith("/knowledge/rename/", {
      field: "lenses",
      from: "Nikkor 85 1.8",
      to: "Nikon Nikkor 85mm f/1.8",
    });
  });

  test("кнопка разбора не сообщает «не нашлось», если поля уже заполнены", async () => {
    renderForm("/knowledge/lenses/new?name=Nikkor%2085%201.8");

    await screen.findByLabelText("Название*");
    expect(screen.getByLabelText("Фокусное расстояние (мм)")).toHaveValue(85);

    fireEvent.click(
      screen.getByRole("button", { name: "Заполнить поля из названия" })
    );

    expect(toast.info).toHaveBeenCalledWith(
      "Поля уже заполнены — из названия добавлять нечего"
    );
    expect(toast.info).not.toHaveBeenCalledWith(
      "В названии не нашлось характеристик"
    );
  });

  // У фикса фокусное одно: в API уходят оба значения, иначе карточка
  // выглядела бы зумом «85–85».
  test("фикс отправляет одно фокусное в оба поля и свободные годы", async () => {
    api.post.mockResolvedValue({ data: { id: 11 } });

    renderForm("/knowledge/lenses/new?name=Nikkor%2085%201.8");

    const yearsInput = await screen.findByLabelText("Годы выпуска");
    fireEvent.change(yearsInput, { target: { value: "1977–2001" } });
    fireEvent.change(screen.getByLabelText("Фокусное расстояние (мм)"), {
      target: { value: "85" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/knowledge/lenses/",
        expect.objectContaining({
          focal_min: 85,
          focal_max: 85,
          lens_type: "prime",
          years: "1977–2001",
        })
      )
    );
  });

  // После сохранения карточки списки «Техника» и «Каталог» должны перечитаться:
  // кэш react-query живёт минуту, и без инвалидации пользователь увидел бы
  // старые данные при возврате.
  // У зума диафрагма задаётся диапазоном: f/3.5–4.5.
  test("зум сохраняет диапазон диафрагмы из названия", async () => {
    api.post.mockResolvedValue({ data: { id: 12 } });

    renderForm("/knowledge/lenses/new?name=Nikkor%2028-105mm%20f/3.5-4.5");

    expect(await screen.findByLabelText("Фокусное от (мм)")).toHaveValue(28);
    expect(screen.getByLabelText("Фокусное до (мм)")).toHaveValue(105);
    expect(screen.getByLabelText("Диафрагма от (f/)")).toHaveValue(3.5);
    expect(screen.getByLabelText("Диафрагма до (f/)")).toHaveValue(4.5);

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/knowledge/lenses/",
        expect.objectContaining({
          focal_min: 28,
          focal_max: 105,
          aperture_min: 3.5,
          aperture_max: 4.5,
          lens_type: "zoom",
        })
      )
    );
  });

  // Одно значение — это фикс: куда бы его ни вписали, в «до» уйдёт значение,
  // «от» останется пустым.
  test("одно значение диафрагмы сохраняется без диапазона", async () => {
    api.post.mockResolvedValue({ data: { id: 13 } });

    renderForm("/knowledge/lenses/new?name=Nikkor%2085%201.8");

    expect(await screen.findByLabelText("Диафрагма до (f/)")).toHaveValue(1.8);

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/knowledge/lenses/",
        expect.objectContaining({ aperture_min: null, aperture_max: 1.8 })
      )
    );
  });

  test("значение, вписанное в «от», сохраняется как единственное", async () => {
    api.post.mockResolvedValue({ data: { id: 15 } });

    renderForm("/knowledge/lenses/new");

    fireEvent.change(await screen.findByLabelText("Название*"), {
      target: { name: "name", value: "Индустар 50-2" },
    });
    fireEvent.change(screen.getByLabelText("Диафрагма от (f/)"), {
      target: { name: "aperture_min", value: "3.5" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/knowledge/lenses/",
        expect.objectContaining({ aperture_min: null, aperture_max: 3.5 })
      )
    );
  });

  // Диапазон можно ввести в любом порядке и с одинаковыми значениями —
  // приводим к «от меньшего к большему» или к одному значению.
  test("диапазон диафрагмы нормализуется", async () => {
    api.post.mockResolvedValue({ data: { id: 14 } });

    renderForm("/knowledge/lenses/new?name=Nikkor%2035-70%20mm%20(MKII)");

    fireEvent.change(await screen.findByLabelText("Диафрагма от (f/)"), {
      target: { name: "aperture_min", value: "4.5" },
    });
    fireEvent.change(screen.getByLabelText("Диафрагма до (f/)"), {
      target: { name: "aperture_max", value: "3.5" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/knowledge/lenses/",
        expect.objectContaining({ aperture_min: 3.5, aperture_max: 4.5 })
      )
    );
  });

  test("одинаковые значения диафрагмы схлопываются в одно", async () => {
    api.post.mockResolvedValue({ data: { id: 16 } });

    renderForm("/knowledge/lenses/new?name=Nikkor%2035-70%20mm%20(MKII)");

    fireEvent.change(await screen.findByLabelText("Диафрагма от (f/)"), {
      target: { name: "aperture_min", value: "4.5" },
    });
    fireEvent.change(screen.getByLabelText("Диафрагма до (f/)"), {
      target: { name: "aperture_max", value: "4.5" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/knowledge/lenses/",
        expect.objectContaining({ aperture_min: null, aperture_max: 4.5 })
      )
    );
  });

  // Кнопка «Заполнить поля из названия» вызывается осознанно: старое значение
  // переписывается, иначе после смены названия в полях остаётся мусор.
  test("волшебная палочка переписывает уже заполненные поля", async () => {
    renderForm("/knowledge/lenses/new?name=Nikkor%2085%201.8");

    const nameInput = await screen.findByLabelText("Название*");
    expect(screen.getByLabelText("Диафрагма до (f/)")).toHaveValue(1.8);

    fireEvent.change(nameInput, {
      target: { value: "Nikkor 28-105mm f/3.5-4.5" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Заполнить поля из названия" })
    );

    expect(screen.getByLabelText("Фокусное от (мм)")).toHaveValue(28);
    expect(screen.getByLabelText("Фокусное до (мм)")).toHaveValue(105);
    expect(screen.getByLabelText("Диафрагма от (f/)")).toHaveValue(3.5);
    expect(screen.getByLabelText("Диафрагма до (f/)")).toHaveValue(4.5);
  });

  test("в списке статусов есть «Взято на тест»", async () => {
    renderForm("/knowledge/lenses/new");

    const status = await screen.findByLabelText("Статус");
    expect(
      screen.getByRole("option", { name: "Взято на тест" })
    ).toBeInTheDocument();

    fireEvent.change(status, { target: { value: "borrowed" } });
    expect(status).toHaveValue("borrowed");
  });

  test("сохранение карточки помечает кэш техники и каталога устаревшим", async () => {
    api.get.mockResolvedValue({
      data: { id: 5, name: "Nikon FM2", status: "in_use", notes: "" },
    });
    api.put.mockResolvedValue({ data: {} });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const gearKey = [...queryKeys.knowledge, "overview", "camera"];
    const scansListKey = [...queryKeys.scans, "list", {}, 1, 20];
    client.setQueryData(gearKey, { rows: [], summary: {} });
    client.setQueryData(scansListKey, { results: [], count: 0 });

    renderForm("/knowledge/cameras/edit/5", client);

    const nameInput = await screen.findByLabelText("Название*");
    await waitFor(() => expect(nameInput).toHaveValue("Nikon FM2"));

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(api.put).toHaveBeenCalled());
    expect(client.getQueryState(gearKey).isInvalidated).toBe(true);
    expect(client.getQueryState(scansListKey).isInvalidated).toBe(true);
  });

  // «Дублировать» в списке техники: в новую карточку переносим характеристики,
  // но не серийный номер (у каждой единицы он свой) и не показываем подсказку
  // «поля подставлены из названия» — название уже готовое.
  test("дублирование карточки переносит характеристики без серийного номера", () => {
    renderForm({
      pathname: "/knowledge/cameras/new",
      state: {
        copyFrom: {
          id: 7,
          name: "Nikon F3",
          brand: "Nikon",
          mount: "Nikon F",
          serial_number: "1234567",
          status: "in_use",
          condition: "good",
          purchase_price: "1000.00",
          years: "1980–2001",
          format: "135",
          notes: "требует ремонта",
        },
      },
    });

    // Название уникально в пределах пользователя — копия получает «(2)».
    expect(screen.getByLabelText("Название*")).toHaveValue("Nikon F3 (2)");
    expect(screen.getByLabelText("Бренд")).toHaveValue("Nikon");
    expect(screen.getByLabelText("Байонет")).toHaveValue("Nikon F");
    expect(screen.getByLabelText("Годы выпуска")).toHaveValue("1980–2001");
    expect(screen.getByLabelText("Серийный номер")).toHaveValue("");
    expect(screen.queryByText(/Поля подставлены/)).toBeNull();
  });
});
