// frontend\src\contexts\AuthContext.test.js
import { useContext } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("axios", () => ({
  default: { post: vi.fn() },
}));

import api from "../api/api";
import axios from "axios";
import AuthContext, { AuthProvider } from "./AuthContext";
import { AUTH_TOKEN_STORAGE_KEY } from "../utils/authStorage";
import i18n from "../i18n";

// Неподписанный JWT: jwtDecode читает payload без проверки подписи.
// base64url + UTF-8, иначе btoa падает на кириллице.
const makeToken = (payload) => {
  const encode = (value) =>
    btoa(
      String.fromCharCode(
        ...new TextEncoder().encode(JSON.stringify(value))
      )
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return `${encode({ alg: "none", typ: "JWT" })}.${encode(payload)}.signature`;
};

const storeStaleToken = (firstName, lastName, claims = {}) => {
  const access = makeToken({
    username: "admin",
    first_name: firstName,
    last_name: lastName,
    is_staff: false,
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  });
  localStorage.setItem(
    AUTH_TOKEN_STORAGE_KEY,
    JSON.stringify({ access, refresh: "refresh-token" })
  );
};

const profilePayload = (overrides = {}) => ({
  username: "admin",
  email: "admin@example.com",
  first_name: "Иван",
  last_name: "Петров",
  timezone: "Europe/Moscow",
  currency: "RUB",
  language: i18n.resolvedLanguage,
  is_staff: false,
  ...overrides,
});

// Навбар показывает имя так же, как Navbar.js.
const NameProbe = () => {
  const { username, first_name, last_name } = useContext(AuthContext);
  const displayName =
    first_name || last_name ? `${first_name} ${last_name}`.trim() : username;
  return <span data-testid="display-name">{displayName}</span>;
};

const StaffProbe = () => {
  const { isStaff } = useContext(AuthContext);
  return <span data-testid="is-staff">{String(Boolean(isStaff))}</span>;
};

const renderProvider = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AuthProvider>
          <NameProbe />
          <StaffProbe />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("AuthProvider — имя пользователя", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    localStorage.setItem("auth_last_check", String(Date.now()));
  });

  // Токен выдаётся при входе: имя в его claims стареет после переименования,
  // а профиль всегда отдаёт актуальные значения. Навбар должен показывать их.
  test("после переименования показывает имя из профиля, а не из токена", async () => {
    storeStaleToken("Одмэн", "Препрода");
    api.get.mockResolvedValue({ data: profilePayload() });

    renderProvider();

    expect(await screen.findByText("Иван Петров")).toBeInTheDocument();
    expect(screen.queryByText("Одмэн Препрода")).toBeNull();
    expect(api.get).toHaveBeenCalledWith("/profile/", expect.anything());
  });

  test("если имя в профиле пустое — показывает логин", async () => {
    storeStaleToken("Одмэн", "Препрода");
    api.get.mockResolvedValue({
      data: profilePayload({ first_name: "", last_name: "" }),
    });

    renderProvider();

    expect(await screen.findByText("admin")).toBeInTheDocument();
    expect(screen.queryByText("Одмэн Препрода")).toBeNull();
  });

  // Признак staff (право на /admin/) тоже сверяется с профилем: в токене он
  // мог устареть после смены роли администратором.
  test("признак staff в профиле важнее claims токена", async () => {
    storeStaleToken("Одмэн", "Препрода", { is_staff: true });
    api.get.mockResolvedValue({
      data: profilePayload({ is_staff: false }),
    });

    renderProvider();

    // До ответа профиля действует claim токена (true), после — профиль.
    await waitFor(() =>
      expect(screen.getByTestId("is-staff")).toHaveTextContent("false")
    );
    expect(localStorage.getItem("isStaff")).toBe("false");
  });
});


describe("AuthProvider — единая сессия браузера (SSO с админкой)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    localStorage.setItem("auth_last_check", String(Date.now()));
  });

  const sessionPayload = (username) => ({
    data: {
      access: makeToken({
        username,
        first_name: "",
        last_name: "",
        is_staff: false,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
      username,
      email: `${username}@example.com`,
      first_name: "",
      last_name: "",
      is_staff: false,
    },
  });

  test("без токенов входит по активной сессии (вход через админку)", async () => {
    // Refresh-токена нет, вход был через /admin/ — сессия браузера активна.
    axios.post.mockRejectedValue({ response: { status: 401 } });
    api.post.mockResolvedValue(sessionPayload("boss"));
    api.get.mockResolvedValue({
      data: profilePayload({ username: "boss", first_name: "", last_name: "" }),
    });

    renderProvider();

    expect(await screen.findByText("boss")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith(
      "/token/session/",
      {},
      expect.anything()
    );
    expect(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toContain("access");
  });

  test("сессии нет — остаётся без входа и без токенов", async () => {
    axios.post.mockRejectedValue({ response: { status: 401 } });
    api.post.mockRejectedValue({
      response: { status: 401, data: { code: "no_session" } },
    });

    renderProvider();

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/token/session/",
        {},
        expect.anything()
      )
    );
    expect(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  test("событие photochem:unauthorized запускает пересинхронизацию", async () => {
    storeStaleToken("Одмэн", "Препрода");
    api.get.mockResolvedValue({ data: profilePayload() });
    api.post.mockResolvedValue(sessionPayload("boss"));

    renderProvider();
    expect(await screen.findByText("Иван Петров")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("photochem:unauthorized"));
    });

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/token/session/",
        {},
        expect.anything()
      )
    );
  });
});

