// frontend/src/api/api.test.js
import { AxiosError, CanceledError } from "axios";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("react-toastify", () => ({
  toast: { warning: vi.fn(), error: vi.fn() },
}));

import api from "./api";
import { getServerAvailable, setServerAvailable } from "./serverStatus";

const rejectWith = (error) => {
  api.defaults.adapter = () => Promise.reject(error);
};

describe("api — баннер доступности сервера", () => {
  beforeEach(() => {
    localStorage.clear();
    setServerAvailable(true);
    vi.clearAllMocks();
  });

  // Отмена приходит из React Query (AbortSignal): при выходе из админки
  // syncWithSession очищает кэш и обрывает запросы «в полёте». Это не сбой
  // сети — баннер «Сервер временно недоступен» появляться не должен.
  test("отменённый запрос не помечает сервер недоступным", async () => {
    rejectWith(new CanceledError("canceled"));

    await expect(
      api.get("/films/", { signal: new AbortController().signal })
    ).rejects.toBeTruthy();

    expect(getServerAvailable()).toBe(true);
  });

  test("сетевой сбой без ответа помечает сервер недоступным", async () => {
    const networkError = new Error("Network Error");
    networkError.code = "ERR_NETWORK";
    rejectWith(networkError);

    await expect(api.get("/films/")).rejects.toBeTruthy();

    expect(getServerAvailable()).toBe(false);
  });

  test("ответ с ошибкой сервера оставляет сервер доступным", async () => {
    rejectWith(
      new AxiosError("Request failed", "ERR_BAD_RESPONSE", { url: "/films/" }, null, {
        data: {},
        status: 500,
        statusText: "",
        headers: {},
        config: {},
      })
    );

    await expect(api.get("/films/")).rejects.toBeTruthy();

    expect(getServerAvailable()).toBe(true);
  });
});
