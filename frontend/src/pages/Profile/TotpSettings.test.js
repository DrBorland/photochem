// frontend/src/pages/Profile/TotpSettings.test.js
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import api from "../../api/api";
import TotpSettings from "./TotpSettings";

const renderTotp = (props = {}) =>
  render(
    <TotpSettings
      authTokens={{ access: "access-token" }}
      totpEnabled
      {...props}
    />
  );

const disabledStatus = {
  available: true,
  enabled: false,
  pending: false,
  recovery_codes_left: 0,
};

describe("TotpSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("включение: пароль → QR и секрет → код → резервные коды", async () => {
    api.get.mockResolvedValue({ data: disabledStatus });
    api.post
      .mockResolvedValueOnce({
        data: {
          secret: "ABCDEFGHIJKLMNOP",
          provisioning_uri: "otpauth://totp/Photochem:alice?secret=ABCDEFGHIJKLMNOP",
          qr: "data:image/png;base64,AAA",
        },
      })
      .mockResolvedValueOnce({
        data: { enabled: true, recovery_codes: ["a1b2c3d4e5", "f6a7b8c9d0"] },
      });

    const { container } = renderTotp();

    const passwordInput = await screen.findByPlaceholderText(
      "Текущий пароль"
    );
    fireEvent.change(passwordInput, {
      target: { value: "StrongPass!234" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Включить/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/totp/setup/",
        { password: "StrongPass!234" },
        expect.anything()
      )
    );

    const qr = await screen.findByAltText(
      "QR-код для приложения-аутентификатора"
    );
    expect(qr).toHaveAttribute("src", "data:image/png;base64,AAA");
    expect(screen.getByText("ABCDEFGHIJKLMNOP")).toBeInTheDocument();

    fireEvent.change(container.querySelector("#totpCode"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Подтвердить/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/totp/confirm/",
        { code: "123456" },
        expect.anything()
      )
    );
    expect(await screen.findByText("a1b2c3d4e5")).toBeInTheDocument();
    expect(screen.getByText("Резервные коды")).toBeInTheDocument();
    expect(screen.getByText("Включена")).toBeInTheDocument();
  });

  test("включённая защита: отключение по паролю", async () => {
    api.get.mockResolvedValue({
      data: { ...disabledStatus, enabled: true, recovery_codes_left: 8 },
    });
    api.post.mockResolvedValue({ data: { enabled: false } });

    renderTotp();

    expect(await screen.findByText("Включена")).toBeInTheDocument();
    expect(screen.getByText("Резервных кодов: 8")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Текущий пароль"), {
      target: { value: "StrongPass!234" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Отключить/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/totp/disable/",
        { password: "StrongPass!234" },
        expect.anything()
      )
    );
    expect(
      await screen.findByRole("button", { name: /Включить/ })
    ).toBeInTheDocument();
  });

  test("неверный пароль показывается в форме", async () => {
    api.get.mockResolvedValue({ data: disabledStatus });
    api.post.mockRejectedValue({
      response: { status: 400, data: { password: ["Неверный пароль."] } },
    });

    renderTotp();

    fireEvent.change(await screen.findByPlaceholderText("Текущий пароль"), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Включить/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Неверный пароль"
    );
  });

  test("выключенная на инстансе защита — раздела нет", async () => {
    const { container } = renderTotp({ totpEnabled: false });

    await waitFor(() => expect(api.get).not.toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  test("пустой пароль: понятная ошибка, запроса нет", async () => {
    api.get.mockResolvedValue({ data: disabledStatus });

    renderTotp();

    const button = await screen.findByRole("button", { name: /Включить/ });
    // Кнопка активна всегда: при автозаполнении состояние React пустое,
    // и disabled-кнопка молча ничего не делала бы.
    expect(button).not.toBeDisabled();
    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Введите пароль"
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  test("в компоненте нет <form>, а у полей нет атрибута name", async () => {
    api.get.mockResolvedValue({ data: disabledStatus });
    api.post.mockResolvedValue({
      data: {
        secret: "ABCDEF",
        provisioning_uri: "otpauth://totp/x",
        qr: "data:image/png;base64,AAA",
      },
    });

    const { container } = renderTotp();

    // Форма + GET-сабмит без method — это и есть утечка пароля в URL,
    // поэтому форм здесь нет вовсе.
    expect(container.querySelector("form")).toBeNull();
    const passwordInput = await screen.findByPlaceholderText(
      "Текущий пароль"
    );
    // Без name поле не попадает в данные формы даже при нативном сабмите.
    expect(passwordInput).not.toHaveAttribute("name");

    passwordInput.value = "StrongPass!234";
    fireEvent.click(screen.getByRole("button", { name: /Включить/ }));

    const codeInput = await screen.findByLabelText("Код из приложения");
    expect(codeInput).not.toHaveAttribute("name");
    expect(container.querySelector("form")).toBeNull();
  });

  test("пароль в query-string от старой версии вычищается из адреса", async () => {
    api.get.mockResolvedValue({ data: disabledStatus });
    window.history.replaceState(
      null,
      "",
      "/profile?totpSetupPassword=Secret123&keep=1"
    );

    renderTotp();

    await waitFor(() =>
      expect(window.location.search).toBe("?keep=1")
    );
    window.history.replaceState(null, "", "/");
  });

  test("пароль из одних пробелов: понятная ошибка, запроса нет", async () => {
    api.get.mockResolvedValue({ data: disabledStatus });

    renderTotp();

    fireEvent.change(await screen.findByPlaceholderText("Текущий пароль"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Включить/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Введите пароль"
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  test("пароль из автозаполнения (DOM без onChange) всё равно отправляется", async () => {
    api.get.mockResolvedValue({ data: disabledStatus });
    api.post.mockResolvedValue({
      data: {
        secret: "ABCDEF",
        provisioning_uri: "otpauth://totp/x",
        qr: "data:image/png;base64,AAA",
      },
    });

    renderTotp();

    // Менеджер паролей выставляет value напрямую, событие change не летит:
    // состояние React остаётся пустым, значение есть только в DOM.
    const passwordInput = await screen.findByPlaceholderText(
      "Текущий пароль"
    );
    passwordInput.value = "StrongPass!234";
    fireEvent.click(screen.getByRole("button", { name: /Включить/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/totp/setup/",
        { password: "StrongPass!234" },
        expect.anything()
      )
    );
    expect(await screen.findByText("ABCDEF")).toBeInTheDocument();
  });
});
