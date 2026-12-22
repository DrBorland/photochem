// frontend/src/pages/ResetPassword.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import api from "../../api/api";
import ResetPassword from "./ResetPassword";

const renderAt = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ResetPassword />
    </MemoryRouter>
  );

const fill = (password, password2) => {
  fireEvent.change(screen.getByLabelText("Новый пароль"), {
    target: { value: password },
  });
  fireEvent.change(screen.getByLabelText("Повторите пароль"), {
    target: { value: password2 },
  });
};

describe("ResetPassword", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("без токена показывает недействительную ссылку", () => {
    renderAt("/reset-password");

    expect(
      screen.getByText(
        "В ссылке нет токена. Откройте письмо и перейдите по ссылке целиком."
      )
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("несовпадающие пароли не отправляются", () => {
    renderAt("/reset-password#token=abc");

    fill("StrongPass!234", "DifferentPass!234");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить пароль" }));

    expect(screen.getByText("Пароли не совпадают")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("короткий пароль не отправляется", () => {
    renderAt("/reset-password#token=abc");

    fill("short", "short");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить пароль" }));

    expect(
      screen.getByText("Пароль должен быть минимум 8 символов")
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("успешный сброс показывает экран успеха", async () => {
    api.post.mockResolvedValue({ data: { detail: "password_reset" } });

    renderAt("/reset-password#token=abc");

    fill("StrongPass!234", "StrongPass!234");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить пароль" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/password-reset/confirm/", {
        token: "abc",
        password: "StrongPass!234",
        password2: "StrongPass!234",
      })
    );
    expect(await screen.findByText("Пароль изменён")).toBeInTheDocument();
  });

  test("использованная ссылка", async () => {
    api.post.mockRejectedValue({
      response: { status: 400, data: { code: "invalid_token" } },
    });

    renderAt("/reset-password#token=abc");

    fill("StrongPass!234", "StrongPass!234");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить пароль" }));

    expect(
      await screen.findByText("Ссылка недействительна или уже использована.")
    ).toBeInTheDocument();
  });
});
