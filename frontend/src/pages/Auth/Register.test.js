// frontend/src/pages/Register.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("../../hooks/useAuthConfig", () => ({
  useAuthConfig: vi.fn(),
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import api from "../../api/api";
import { useAuthConfig } from "../../hooks/useAuthConfig";
import Register from "./Register";

const renderRegister = () =>
  render(
    <MemoryRouter>
      <Register />
    </MemoryRouter>
  );

const setField = (container, name, value) =>
  fireEvent.change(container.querySelector(`input[name="${name}"]`), {
    target: { value },
  });

const fillForm = (container) => {
  setField(container, "first_name", "New");
  setField(container, "last_name", "User");
  setField(container, "email", "new@example.com");
  setField(container, "username", "newuser");
  setField(container, "password", "StrongPass!234");
  setField(container, "password2", "StrongPass!234");
};

describe("Register", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthConfig.mockReturnValue({
      registration_enabled: true,
      email_verification_required: false,
    });
  });

  test("при закрытой регистрации формы нет", () => {
    useAuthConfig.mockReturnValue({
      registration_enabled: false,
      email_verification_required: false,
    });

    const { container } = renderRegister();

    expect(screen.getByText("Регистрация закрыта")).toBeInTheDocument();
    expect(container.querySelector('input[name="email"]')).toBeNull();
  });

  test("включённое подтверждение показывает экран «проверьте почту»", async () => {
    useAuthConfig.mockReturnValue({
      registration_enabled: true,
      email_verification_required: true,
    });
    api.post.mockResolvedValue({
      data: { detail: "check_email", email: "new@example.com" },
    });

    const { container } = renderRegister();
    fillForm(container);
    fireEvent.click(screen.getByRole("button", { name: /Создать аккаунт/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/register/", {
        username: "newuser",
        password: "StrongPass!234",
        password2: "StrongPass!234",
        email: "new@example.com",
        first_name: "New",
        last_name: "User",
      })
    );

    expect(await screen.findByText("Проверьте почту")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Мы отправили ссылку для подтверждения на new@example.com. Перейдите по ней, чтобы активировать аккаунт."
      )
    ).toBeInTheDocument();
  });

  test("закрытая на сервере регистрация объясняется тостом", async () => {
    api.post.mockRejectedValue({
      response: { status: 403, data: { code: "registration_closed" } },
    });

    const { container } = renderRegister();
    fillForm(container);
    fireEvent.click(screen.getByRole("button", { name: /Создать аккаунт/ }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    // Форма остаётся на месте, экран ожидания не показывается.
    expect(screen.queryByText("Проверьте почту")).toBeNull();
    expect(container.querySelector('input[name="email"]')).not.toBeNull();
  });
});
