// frontend/src/pages/Auth/Login.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("../../hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("../../hooks/useAuthConfig", () => ({ useAuthConfig: vi.fn() }));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import { useAuth } from "../../hooks/useAuth";
import { useAuthConfig } from "../../hooks/useAuthConfig";
import Login from "./Login";

const renderLogin = () =>
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>
  );

const fillCredentials = (container) => {
  fireEvent.change(container.querySelector("#username"), {
    target: { value: "alice" },
  });
  fireEvent.change(container.querySelector("#password"), {
    target: { value: "StrongPass!234" },
  });
};

describe("Login — второй шаг входа (TOTP)", () => {
  let loginUser;
  let verifyTotpLogin;

  beforeEach(() => {
    vi.clearAllMocks();
    loginUser = vi.fn();
    verifyTotpLogin = vi.fn();
    useAuth.mockReturnValue({
      isAuthenticated: false,
      loginUser,
      verifyTotpLogin,
    });
    useAuthConfig.mockReturnValue({
      registration_enabled: true,
      email_verification_required: false,
      totp_enabled: true,
    });
  });

  test("после otp_required показывает поле кода вместо пароля", async () => {
    loginUser.mockResolvedValue({
      ok: false,
      code: "otp_required",
      challenge: "challenge-1",
    });

    const { container } = renderLogin();
    fillCredentials(container);
    fireEvent.click(screen.getByRole("button", { name: /Войти/ }));

    expect(
      await screen.findByLabelText("Код подтверждения")
    ).toBeInTheDocument();
    expect(container.querySelector("#password")).toBeNull();
  });

  test("код отправляется с challenge, ошибка показывается под полем", async () => {
    loginUser.mockResolvedValue({
      ok: false,
      code: "otp_required",
      challenge: "challenge-1",
    });
    verifyTotpLogin.mockResolvedValue({ ok: false, code: "invalid_code" });

    const { container } = renderLogin();
    fillCredentials(container);
    fireEvent.click(screen.getByRole("button", { name: /Войти/ }));

    const codeInput = await screen.findByLabelText("Код подтверждения");
    fireEvent.change(codeInput, { target: { value: " 123456 " } });
    fireEvent.click(screen.getByRole("button", { name: /Подтвердить/ }));

    await waitFor(() =>
      expect(verifyTotpLogin).toHaveBeenCalledWith(
        "challenge-1",
        "123456",
        expect.any(Function)
      )
    );
    expect(await screen.findByText(/Неверный код/)).toBeInTheDocument();
  });

  test("кнопка «Назад» возвращает форму пароля", async () => {
    loginUser.mockResolvedValue({
      ok: false,
      code: "otp_required",
      challenge: "challenge-1",
    });

    const { container } = renderLogin();
    fillCredentials(container);
    fireEvent.click(screen.getByRole("button", { name: /Войти/ }));
    await screen.findByLabelText("Код подтверждения");

    fireEvent.click(screen.getByRole("button", { name: /Назад/ }));

    expect(container.querySelector("#password")).not.toBeNull();
    expect(screen.queryByLabelText("Код подтверждения")).toBeNull();
  });
});
