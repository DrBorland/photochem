// frontend/src/components/UnsavedChangesGuard.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryRouter,
  MemoryRouter,
  Link,
  RouterProvider,
} from "react-router-dom";
import { describe, expect, test } from "vitest";
import UnsavedChangesGuard, {
  NavigationGuardProvider,
} from "./UnsavedChangesGuard";

const Guarded = () => (
  <div>
    <Link to="/next">Дальше</Link>
    <UnsavedChangesGuard shouldBlock={() => true} />
  </div>
);

const renderGuarded = () => {
  const router = createMemoryRouter(
    [
      { path: "/", element: <Guarded /> },
      { path: "/next", element: <div>следующая страница</div> },
    ],
    { initialEntries: ["/"] }
  );

  return render(
    <NavigationGuardProvider>
      <RouterProvider router={router} />
    </NavigationGuardProvider>
  );
};

describe("UnsavedChangesGuard", () => {
  test("спрашивает подтверждение при уходе с изменениями", async () => {
    renderGuarded();

    fireEvent.click(screen.getByRole("link", { name: "Дальше" }));

    expect(
      await screen.findByText("Есть несохранённые изменения")
    ).toBeInTheDocument();
    // Переход не состоялся — остаёмся на форме.
    expect(screen.queryByText("следующая страница")).toBeNull();
  });

  test("«Остаться» отменяет переход", async () => {
    renderGuarded();

    fireEvent.click(screen.getByRole("link", { name: "Дальше" }));
    await screen.findByText("Есть несохранённые изменения");

    fireEvent.click(screen.getByRole("button", { name: "Остаться" }));

    await waitFor(() =>
      expect(
        screen.queryByText("Есть несохранённые изменения")
      ).toBeNull()
    );
    expect(screen.queryByText("следующая страница")).toBeNull();
  });

  test("«Уйти без сохранения» выполняет переход", async () => {
    renderGuarded();

    fireEvent.click(screen.getByRole("link", { name: "Дальше" }));
    await screen.findByText("Есть несохранённые изменения");

    fireEvent.click(
      screen.getByRole("button", { name: "Уйти без сохранения" })
    );

    await waitFor(() =>
      expect(screen.getByText("следующая страница")).toBeInTheDocument()
    );
  });

  test("без изменений переходим сразу, без вопросов", async () => {
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: (
            <div>
              <Link to="/next">Дальше</Link>
              <UnsavedChangesGuard shouldBlock={() => false} />
            </div>
          ),
        },
        { path: "/next", element: <div>следующая страница</div> },
      ],
      { initialEntries: ["/"] }
    );

    render(
      <NavigationGuardProvider>
        <RouterProvider router={router} />
      </NavigationGuardProvider>
    );

    fireEvent.click(screen.getByRole("link", { name: "Дальше" }));

    await waitFor(() =>
      expect(screen.getByText("следующая страница")).toBeInTheDocument()
    );
  });

  // Страницы в тестах рендерятся через MemoryRouter, где useBlocker
  // недоступен: без провайдера защита молча выключается, а не падает.
  test("без провайдера ничего не блокирует и не падает", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <UnsavedChangesGuard shouldBlock={() => true} />
      </MemoryRouter>
    );

    expect(
      screen.queryByText("Есть несохранённые изменения")
    ).toBeNull();
  });

  test("Esc закрывает вопрос и оставляет на странице", async () => {
    renderGuarded();

    fireEvent.click(screen.getByRole("link", { name: "Дальше" }));
    await screen.findByText("Есть несохранённые изменения");

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() =>
      expect(
        screen.queryByText("Есть несохранённые изменения")
      ).toBeNull()
    );
    // Случайное нажатие не должно выбрасывать со страницы.
    expect(screen.queryByText("следующая страница")).toBeNull();
  });

  // Таймер передаёт свои тексты: там теряется не ввод, а идущий процесс.
  test("свои заголовок, сообщение и кнопка вместо стандартных", async () => {
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: (
            <div>
              <Link to="/next">Дальше</Link>
              <UnsavedChangesGuard
                shouldBlock={() => true}
                title="Проявка идёт"
                message="Выйти и прервать процесс?"
                confirmText="Прервать и выйти"
              />
            </div>
          ),
        },
        { path: "/next", element: <div>следующая страница</div> },
      ],
      { initialEntries: ["/"] }
    );

    render(
      <NavigationGuardProvider>
        <RouterProvider router={router} />
      </NavigationGuardProvider>
    );

    fireEvent.click(screen.getByRole("link", { name: "Дальше" }));

    expect(await screen.findByText("Проявка идёт")).toBeInTheDocument();
    expect(screen.getByText("Выйти и прервать процесс?")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Прервать и выйти/ })
    ).toBeInTheDocument();
    expect(screen.queryByText("Есть несохранённые изменения")).toBeNull();
  });
});
