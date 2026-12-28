// frontend/src/pages/Profile/PasswordSettings.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import api from "../../api/api";
import { toast } from "react-toastify";
import PasswordSettings from "./PasswordSettings";

const renderPassword = () =>
  render(<PasswordSettings authTokens={{ access: "access-token" }} />);

const openAndFill = ({ old = "", next = "", confirm = "" } = {}) => {
  fireEvent.click(screen.getByLabelText("Изменить пароль"));
  const oldInput = screen.getByLabelText("Текущий пароль");
  const newInput = screen.getByLabelText("Новый пароль");
  const confirmInput = screen.getByLabelText("Подтвердите новый пароль");
  fireEvent.change(oldInput, { target: { value: old } });
  fireEvent.change(newInput, { target: { value: next } });
  fireEvent.change(confirmInput, { target: { value: confirm } });
  return { oldInput, newInput, confirmInput };
};

const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Изменить пароль" }));

describe("PasswordSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("пустые поля: ошибки под полями, запроса нет", async () => {
    renderPassword();

    openAndFill();
    submit();

    expect(
      await screen.findByText("Введите текущий пароль")
    ).toBeInTheDocument();
    expect(screen.getByText("Введите новый пароль")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("короткий новый пароль отклоняется на клиенте", async () => {
    renderPassword();

    openAndFill({ old: "StrongPass!234", next: "short", confirm: "short" });
    submit();

    expect(
      await screen.findByText("Пароль должен содержать минимум 8 символов")
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("несовпадение подтверждения отклоняется на клиенте", async () => {
    renderPassword();

    openAndFill({
      old: "StrongPass!234",
      next: "AnotherStrong!567",
      confirm: "AnotherStrong!568",
    });
    submit();

    expect(await screen.findByText("Пароли не совпадают")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("успешная смена: пароль уходит телом POST, тост и закрытие", async () => {
    api.post.mockResolvedValue({ data: { detail: "password_changed" } });
    renderPassword();

    openAndFill({
      old: "StrongPass!234",
      next: "AnotherStrong!567",
      confirm: "AnotherStrong!567",
    });
    submit();

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/profile/password/",
        {
          old_password: "StrongPass!234",
          new_password: "AnotherStrong!567",
        },
        expect.anything()
      )
    );
    expect(toast.success).toHaveBeenCalledWith("Пароль изменён");
    expect(screen.queryByLabelText("Текущий пароль")).toBeNull();
  });

  test("неверный текущий пароль показывается под полем", async () => {
    api.post.mockRejectedValue({
      response: {
        status: 400,
        data: { old_password: ["Неверный текущий пароль."] },
      },
    });
    renderPassword();

    openAndFill({
      old: "wrong-password",
      next: "AnotherStrong!567",
      confirm: "AnotherStrong!567",
    });
    submit();

    expect(
      await screen.findByText("Неверный текущий пароль.")
    ).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  test("слишком много попыток: общее сообщение", async () => {
    api.post.mockRejectedValue({
      response: { status: 429, data: { code: "too_many_attempts" } },
    });
    renderPassword();

    openAndFill({
      old: "wrong-password",
      next: "AnotherStrong!567",
      confirm: "AnotherStrong!567",
    });
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Слишком много попыток"
    );
  });

  test("пароль из автозаполнения (DOM без onChange) отправляется", async () => {
    api.post.mockResolvedValue({ data: { detail: "password_changed" } });
    renderPassword();

    fireEvent.click(screen.getByLabelText("Изменить пароль"));
    screen.getByLabelText("Текущий пароль").value = "StrongPass!234";
    screen.getByLabelText("Новый пароль").value = "AnotherStrong!567";
    screen.getByLabelText("Подтвердите новый пароль").value =
      "AnotherStrong!567";
    submit();

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/profile/password/",
        {
          old_password: "StrongPass!234",
          new_password: "AnotherStrong!567",
        },
        expect.anything()
      )
    );
  });

  test("нет <form> и нет name у полей пароля", async () => {
    const { container } = renderPassword();

    openAndFill();

    expect(container.querySelector("form")).toBeNull();
    for (const label of [
      "Текущий пароль",
      "Новый пароль",
      "Подтвердите новый пароль",
    ]) {
      expect(screen.getByLabelText(label)).not.toHaveAttribute("name");
    }
  });
});
