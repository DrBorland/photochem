// frontend/src/pages/NotFound.test.js
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

import NotFound from "./NotFound";

const renderRoute = (routes, path) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
};

describe("NotFound", () => {
  test("неизвестный адрес — понятный 404 с возвратом на главную", async () => {
    renderRoute([{ path: "*", element: <NotFound /> }], "/no-such-page");

    expect(await screen.findByText("Страница не найдена")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /На главную/i })).toHaveAttribute(
      "href",
      "/"
    );
    expect(screen.getByRole("button", { name: /Назад/i })).toBeInTheDocument();
  });

  test("падение при рендере — предлагает обновить страницу", async () => {
    const Boom = () => {
      throw new Error("boom");
    };
    // React Router и React пишут ошибку в консоль — в тесте это шум.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    renderRoute(
      [{ path: "/boom", element: <Boom />, errorElement: <NotFound /> }],
      "/boom"
    );

    expect(await screen.findByText("Что-то пошло не так")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Обновить/i })
    ).toBeInTheDocument();

    spy.mockRestore();
  });
});
