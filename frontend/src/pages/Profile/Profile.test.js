// frontend\src\pages\Profile\Profile.test.js
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi } from "vitest";
import api from "../../api/api";
import AuthContext from "../../contexts/AuthContext";
import { useAuthConfig } from "../../hooks/useAuthConfig";
import i18n from "../../i18n";
import Profile from "./Profile";

vi.mock("../../hooks/useAuthConfig", () => ({
  useAuthConfig: vi.fn(),
}));
vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const NOTIFICATION_SETTINGS = {
  enable_all_notifications: true,
  notify_film_spent: false,
  notify_chemical_spent: false,
  digest_enabled: false,
  digest_frequency: "weekly",
  digest_time: "10:00",
  digest_weekday: 0,
  digest_include_films: true,
  digest_include_chemicals: true,
  digest_include_value: true,
  digest_include_attention: true,
  notify_new_users: false,
  notify_startup: false,
};

const buildProfile = (email) => ({
  id: 1,
  username: "admin",
  email,
  first_name: "Одмен",
  last_name: "Препорода",
  timezone: "Europe/Moscow",
});

const mockApi = ({ savedEmail = "" } = {}) => {
  api.get.mockImplementation((url) => {
    if (url === "/profile/") {
      return Promise.resolve({ data: buildProfile(savedEmail) });
    }
    if (url === "/notification-settings/") {
      return Promise.resolve({ data: NOTIFICATION_SETTINGS });
    }
    if (url === "/totp/") {
      return Promise.resolve({
        data: {
          available: true,
          enabled: false,
          pending: false,
          recovery_codes_left: 0,
        },
      });
    }
    return Promise.reject(new Error(`Неожиданный GET ${url}`));
  });
};

const renderProfile = (overrides = {}) => {
  const authValue = {
    isAuthenticated: true,
    username: "admin",
    email: "",
    first_name: "Одмен",
    last_name: "Препорода",
    isSuperuser: true,
    logoutUser: vi.fn(),
    authTokens: { access: "access-token" },
    updateUserData: vi.fn(),
    currency: "RUB",
    setCurrency: vi.fn(),
    ...overrides,
  };

  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <AuthContext.Provider value={authValue}>
          <Profile />
        </AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );

  return authValue;
};

beforeEach(() => {
  vi.clearAllMocks();
  // По умолчанию проверка email выключена — как на self-hosted без SMTP.
  useAuthConfig.mockReturnValue({
    registration_enabled: true,
    email_verification_required: false,
  });
});

describe("Profile — отображение email", () => {
  test("показывает сохранённый на сервере email, даже если контекст пуст", async () => {
    mockApi({ savedEmail: "user@example.com" });
    renderProfile();

    expect(
      await screen.findByText("user@example.com")
    ).toBeInTheDocument();
    expect(screen.queryByText("Email не указан")).not.toBeInTheDocument();
    expect(screen.getByText("Указан")).toBeInTheDocument();
  });

  test("несохранённый черновик не выдаётся за сохранённый email", async () => {
    mockApi({ savedEmail: "old@example.com" });
    renderProfile();

    const emailInput = await screen.findByLabelText("Email");
    // Ждём загрузки профиля из кэша: до этого поле пустое.
    await waitFor(() => expect(emailInput).toHaveValue("old@example.com"));

    await userEvent.clear(emailInput);
    await userEvent.type(emailInput, "new@example.com");

    expect(emailInput).toHaveValue("new@example.com");
    // В hero остаётся адрес, который реально лежит на сервере.
    expect(screen.getByText("old@example.com")).toBeInTheDocument();
    expect(screen.queryByText("new@example.com")).not.toBeInTheDocument();
    expect(
      screen.getByText(/Изменения email не сохранены/i)
    ).toBeInTheDocument();
  });

  test("без сохранённого email честно пишет, что его нет, и блокирует тестовое письмо", async () => {
    mockApi({ savedEmail: "" });
    renderProfile();

    expect((await screen.findAllByText(/Email не указан/)).length).toBeGreaterThan(0);
    expect(screen.getByText("Не указан")).toBeInTheDocument();
    expect(
      await screen.findByText(/Пока в профиле нет сохранённого email/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Отправить тестовое письмо/i })
    ).toBeDisabled();
  });

  test("сохранение профиля обновляет hero и контекст", async () => {
    mockApi({ savedEmail: "old@example.com" });
    api.put.mockResolvedValue({ data: buildProfile("new@example.com") });
    const { updateUserData } = renderProfile();

    const emailInput = await screen.findByLabelText("Email");
    await waitFor(() => expect(emailInput).toHaveValue("old@example.com"));

    await userEvent.clear(emailInput);
    await userEvent.type(emailInput, "New@Example.com");
    await userEvent.click(
      screen.getByRole("button", { name: /Сохранить изменения/i })
    );

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        "/profile/",
        expect.objectContaining({ email: "New@Example.com" }),
        expect.anything()
      );
    });

    expect(await screen.findByText("new@example.com")).toBeInTheDocument();
    expect(updateUserData).toHaveBeenCalledWith(
      expect.objectContaining({ email: "new@example.com" })
    );
  });
});

describe("Profile — переключение языка", () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  test("смена языка меняет подписи на странице", async () => {
    mockApi({ savedEmail: "user@example.com" });
    renderProfile();

    expect(await screen.findByText("Язык интерфейса")).toBeInTheDocument();

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "EN" }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(await screen.findByText("Interface language")).toBeInTheDocument();
    expect(screen.queryByText("Язык интерфейса")).not.toBeInTheDocument();
  });
});

describe("Profile — подтверждение email", () => {
  const mockProfile = (data) => {
    api.get.mockImplementation((url) => {
      if (url === "/profile/") return Promise.resolve({ data });
      if (url === "/notification-settings/") {
        return Promise.resolve({ data: NOTIFICATION_SETTINGS });
      }
      return Promise.reject(new Error(`Неожиданный GET ${url}`));
    });
  };

  const enableVerification = () =>
    useAuthConfig.mockReturnValue({
      registration_enabled: true,
      email_verification_required: true,
    });

  test("неподтверждённый адрес показывает баннер и позволяет отправить письмо снова", async () => {
    enableVerification();
    mockProfile({ ...buildProfile("user@example.com"), email_verified: false });
    api.post.mockResolvedValue({ data: { detail: "sent_if_applicable" } });

    renderProfile();

    expect(await screen.findByText("Email не подтверждён")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: /Отправить письмо ещё раз/i })
    );

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/resend-verification/",
        { identifier: "user@example.com" },
        expect.anything()
      )
    );
  });

  test("смена адреса сообщает, что письмо ушло на новый адрес", async () => {
    enableVerification();
    mockApi({ savedEmail: "old@example.com" });
    api.put.mockResolvedValue({
      data: {
        ...buildProfile("new@example.com"),
        email_verified: false,
        email_changed: true,
        email_verification_sent: true,
      },
    });

    renderProfile();

    const emailInput = await screen.findByLabelText("Email");
    await waitFor(() => expect(emailInput).toHaveValue("old@example.com"));

    await userEvent.clear(emailInput);
    await userEvent.type(emailInput, "new@example.com");
    await userEvent.click(
      screen.getByRole("button", { name: /Сохранить изменения/i })
    );

    expect(
      await screen.findByText(
        /Мы отправили ссылку подтверждения на new@example.com/i
      )
    ).toBeInTheDocument();
  });

  test("если почта на инстансе не настроена, баннер честно об этом пишет", async () => {
    enableVerification();
    mockApi({ savedEmail: "old@example.com" });
    api.put.mockResolvedValue({
      data: {
        ...buildProfile("new@example.com"),
        email_verified: false,
        email_changed: true,
        email_verification_sent: false,
      },
    });

    renderProfile();

    const emailInput = await screen.findByLabelText("Email");
    await waitFor(() => expect(emailInput).toHaveValue("old@example.com"));

    await userEvent.clear(emailInput);
    await userEvent.type(emailInput, "new@example.com");
    await userEvent.click(
      screen.getByRole("button", { name: /Сохранить изменения/i })
    );

    expect(
      await screen.findByText(/письмо не отправлено/i)
    ).toBeInTheDocument();
  });

  test("при выключенной проверке баннера нет", async () => {
    mockApi({ savedEmail: "user@example.com" });
    renderProfile();

    await screen.findByText("user@example.com");
    expect(screen.queryByText("Email не подтверждён")).not.toBeInTheDocument();
  });
});



describe("Profile — двухфакторная защита (TOTP)", () => {
  test("«Включить» отправляет только /totp/setup/ и показывает QR", async () => {
    mockApi();
    api.put.mockResolvedValue({ data: buildProfile("") });
    api.post.mockResolvedValue({
      data: {
        secret: "ABCDEF",
        provisioning_uri: "otpauth://totp/Photochem:admin?secret=ABCDEF",
        qr: "data:image/png;base64,AAA",
      },
    });

    renderProfile();

    const passwordInput = await screen.findByPlaceholderText("Текущий пароль");
    await userEvent.type(passwordInput, "StrongPass!234");
    await userEvent.click(screen.getByRole("button", { name: "Включить" }));

    expect(await screen.findByText("ABCDEF")).toBeInTheDocument();
    expect(
      screen.getByAltText("QR-код для приложения-аутентификатора")
    ).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith(
      "/totp/setup/",
      { password: "StrongPass!234" },
      expect.anything()
    );
    // Регрессия: TOTP-форма не должна быть вложена в общую форму профиля,
    // иначе тот же клик отправляет ещё и сохранение профиля.
    expect(api.put).not.toHaveBeenCalled();
  });
});

