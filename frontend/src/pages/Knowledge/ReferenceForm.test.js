// frontend/src/pages/Knowledge/ReferenceForm.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  MemoryRouter,
  Route,
  Routes,
  createMemoryRouter,
  RouterProvider,
} from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import api from "../../api/api";
import { NavigationGuardProvider } from "../../components/UnsavedChangesGuard";
import { queryKeys } from "../../queryClient";
import ReferenceForm from "./ReferenceForm";

const createClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

const renderForm = (entry, kind = "film", client = createClient()) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path={`/knowledge/${kind}s/new`}
            element={<ReferenceForm kind={kind} />}
          />
          <Route
            path={`/knowledge/${kind}s/edit/:id`}
            element={<ReferenceForm kind={kind} />}
          />
          <Route path={`/knowledge/${kind}s/:id`} element={<div>detail</div>} />
          <Route path={`/knowledge/${kind}s`} element={<div>list</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("ReferenceForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.post.mockResolvedValue({ data: { id: 1 } });
    api.put.mockResolvedValue({ data: { id: 1 } });
  });

  test("предзаполняет поля плёнки из склада и сохраняет карточку", async () => {
    api.get.mockResolvedValue({
      data: {
        rows: [
          {
            name_key: "ilford hp5 plus 400",
            name: "Ilford HP5 Plus 400",
            stock: { iso: 400, color_type: "bw", film_type: "negative" },
          },
        ],
      },
    });

    renderForm("/knowledge/films/new?name=Ilford%20HP5%20Plus%20400");

    await waitFor(() =>
      expect(screen.getByLabelText("Номинал ISO")).toHaveValue(400)
    );
    expect(screen.getByLabelText("Цветность")).toHaveValue("bw");
    expect(screen.getByLabelText("Тип плёнки")).toHaveValue("negative");
    expect(
      screen.getByText(/Характеристики подставлены из запаса/)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Теги"), {
      target: { value: "ч/б, репортаж" },
    });
    fireEvent.change(screen.getByLabelText("Заметки"), {
      target: { value: "**Любимая** плёнка" },
    });
    expect(screen.getByText("Предпросмотр")).toBeInTheDocument();
    expect(screen.getByText("Любимая").tagName).toBe("STRONG");
    fireEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/films/", {
        name: "Ilford HP5 Plus 400",
        notes: "**Любимая** плёнка",
        rating: null,
        tags: ["ч/б", "репортаж"],
        iso: 400,
        color_type: "bw",
        film_type: "negative",
      })
    );
  });

  test("создание карточки помечает кэш списка устаревшим", async () => {
    const client = createClient();
    const listKey = [...queryKeys.knowledge, "overview", "developer"];
    client.setQueryData(listKey, { rows: [], summary: {} });

    renderForm("/knowledge/developers/new", "developer", client);

    fireEvent.change(screen.getByLabelText("Название*"), {
      target: { value: "D-76" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/developers/", {
        name: "D-76",
        notes: "",
        rating: null,
        tags: [],
      })
    );
    expect(client.getQueryState(listKey).isInvalidated).toBe(true);
  });

  test("изменение рейтинга и тегов блокирует уход без сохранения", async () => {
    api.get.mockResolvedValue({
      data: { id: 5, name: "Kodak D-76", notes: "", rating: null, tags: [] },
    });
    const router = createMemoryRouter(
      [
        {
          path: "/knowledge/developers/edit/:id",
          element: <ReferenceForm kind="developer" />,
        },
        {
          path: "/knowledge/developers",
          element: <div>developers list</div>,
        },
      ],
      { initialEntries: ["/knowledge/developers/edit/5"] }
    );
    render(
      <QueryClientProvider client={createClient()}>
        <NavigationGuardProvider>
          <RouterProvider router={router} />
        </NavigationGuardProvider>
      </QueryClientProvider>
    );

    await screen.findByLabelText("Название*");

    fireEvent.change(screen.getByLabelText("Рейтинг"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Назад/ }));

    expect(
      await screen.findByText("Есть несохранённые изменения")
    ).toBeInTheDocument();
    expect(screen.queryByText("developers list")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Остаться" }));

    const tagsInput = screen.getByLabelText("Теги");
    fireEvent.change(tagsInput, { target: { value: "ч/б" } });
    fireEvent.keyDown(tagsInput, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: /Назад/ }));

    expect(
      await screen.findByText("Есть несохранённые изменения")
    ).toBeInTheDocument();
  });

  test("сохраняет карточку лаборатории с адресом и сайтом", async () => {
    renderForm("/knowledge/labs/new", "lab");

    fireEvent.change(screen.getByLabelText("Название*"), {
      target: { value: "Максилаб" },
    });
    fireEvent.change(screen.getByLabelText("Адрес"), {
      target: { value: "Санкт-Петербург, ул. Примерная, 1" },
    });
    fireEvent.change(screen.getByLabelText("Сайт"), {
      target: { value: "https://example.com" },
    });
    fireEvent.change(screen.getByLabelText("Рейтинг"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/knowledge/labs/", {
        name: "Максилаб",
        notes: "",
        rating: 4,
        tags: [],
        address: "Санкт-Петербург, ул. Примерная, 1",
        url: "https://example.com",
      })
    );
  });

  test("при переименовании проявителя предлагает обновить связанные записи", async () => {
    api.get.mockResolvedValue({
      data: { id: 5, name: "D-76", notes: "", rating: 4, tags: [] },
    });
    api.post.mockImplementation((url, payload) =>
      Promise.resolve({
        data: payload?.dry_run ? { matched: 3 } : { updated: 3 },
      })
    );

    renderForm("/knowledge/developers/edit/5", "developer");

    const nameInput = await screen.findByLabelText("Название*");
    fireEvent.change(nameInput, { target: { value: "Kodak D-76" } });

    expect(
      await screen.findByText(/Также обновить связанные записи и запасы \(3\)/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Сохранить/ }));

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith("/knowledge/developers/5/", {
        name: "Kodak D-76",
        notes: "",
        rating: 4,
        tags: [],
      });
      expect(api.post).toHaveBeenCalledWith("/knowledge/rename/", {
        field: "developer",
        from: "D-76",
        to: "Kodak D-76",
      });
    });
  });
});
