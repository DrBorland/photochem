// frontend/src/pages/VerifyEmail.test.js
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import api from "../../api/api";
import VerifyEmail from "./VerifyEmail";

const renderAt = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <VerifyEmail />
    </MemoryRouter>
  );

describe("VerifyEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("успешное подтверждение активирует аккаунт", async () => {
    api.post.mockResolvedValue({ data: { detail: "verified" } });

    renderAt("/verify-email#token=abc");

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/verify-email/", { token: "abc" })
    );
    expect(
      await screen.findByRole("heading", { name: "Email подтверждён" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Аккаунт активирован. Теперь можно войти.")
    ).toBeInTheDocument();
  });

  test("повторный переход идемпотентен", async () => {
    api.post.mockResolvedValue({ data: { detail: "already_verified" } });

    renderAt("/verify-email#token=abc");

    expect(
      await screen.findByText("Этот адрес уже подтверждён — просто войдите.")
    ).toBeInTheDocument();
  });

  test("истёкшая ссылка объясняет причину", async () => {
    api.post.mockRejectedValue({
      response: { status: 410, data: { code: "expired_token" } },
    });

    renderAt("/verify-email#token=abc");

    expect(await screen.findByText("Срок ссылки истёк", { selector: "h1" })).toBeInTheDocument();
  });

  test("неверная ссылка", async () => {
    api.post.mockRejectedValue({
      response: { status: 400, data: { code: "invalid_token" } },
    });

    renderAt("/verify-email#token=abc");

    expect(
      await screen.findByText("Ссылка недействительна", { selector: "strong" })
    ).toBeInTheDocument();
  });

  test("без токена запрос не отправляется", async () => {
    renderAt("/verify-email");

    expect(
      await screen.findByText(
        "В ссылке нет токена. Откройте письмо и перейдите по ссылке целиком."
      )
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("недоступный сервер не ломает страницу", async () => {
    api.post.mockRejectedValue({ response: undefined });

    renderAt("/verify-email#token=abc");

    expect(
      await screen.findByRole("heading", { name: "Не удалось проверить ссылку" })
    ).toBeInTheDocument();
  });
});
