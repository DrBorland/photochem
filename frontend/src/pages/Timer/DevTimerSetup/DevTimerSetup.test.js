// frontend/src/pages/Timer/DevTimerSetup/DevTimerSetup.test.js
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../../api/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { toast } from "react-toastify";
import api from "../../../api/api";
import AuthContext from "../../../contexts/AuthContext";
import {
  loadTimerRun,
  saveTimerRun,
} from "../../../utils/timerRunStorage";
import DevTimerSetup from "./DevTimerSetup";

const STAGES = [
  {
    key: "developer",
    name: "Проявитель",
    description: "Основной этап проявки",
    enabled: true,
    minutes: 5,
    seconds: 0,
    agitationType: "standard",
    agitation: { interval: 60, duration: 10, firstMinute: 30, lastMinute: 15 },
  },
  {
    key: "fixer",
    name: "Фиксаж",
    description: "Закрепление изображения",
    enabled: true,
    minutes: 3,
    seconds: 0,
    agitationType: "none",
    agitation: null,
  },
];

const renderSetup = (state, { authenticated = true } = {}) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={{ isAuthenticated: authenticated }}>
        <MemoryRouter
          initialEntries={[{ pathname: "/timer-setup", state }]}
        >
          <Routes>
            <Route path="/timer-setup" element={<DevTimerSetup />} />
            <Route path="/timer" element={<div>timer page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
};

const openSaveModal = () => {
  fireEvent.click(screen.getByRole("button", { name: /Сохранить как/ }));
};

const openPresetsModal = () => {
  fireEvent.click(screen.getByRole("button", { name: /Мои пресеты/ }));
};

describe("DevTimerSetup — «Сохранить как...» в run-режиме", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.removeItem("photochem_devtimer_setup_v1");
    window.sessionStorage.clear();
    api.get.mockResolvedValue({ data: [] });
    api.post.mockResolvedValue({ data: { id: 1 } });
    api.put.mockResolvedValue({ data: {} });
    api.patch.mockResolvedValue({ data: {} });
    api.delete.mockResolvedValue({ data: {} });
  });

  test("создаёт новый личный пресет без recipe и остаётся на странице", async () => {
    renderSetup({ stages: STAGES, processType: "bw" });

    openSaveModal();

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Название пресета")).toHaveValue("Мой пресет");
    expect(
      screen.queryByRole("radio", { name: /Обновить пресет рецепта/ })
    ).toBeNull();

    fireEvent.change(screen.getByLabelText("Название пресета"), {
      target: { value: "  Мой Tri-X  " },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    });

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));

    const [url, payload] = api.post.mock.calls[0];
    expect(url).toBe("/timer-presets/");
    expect(payload.name).toBe("Мой Tri-X");
    expect(payload.process_type).toBe("bw");
    expect(payload.stages.map((stage) => stage.key)).toEqual([
      "developer",
      "fixer",
    ]);
    expect(payload).not.toHaveProperty("recipe");

    expect(toast.success).toHaveBeenCalledWith("Пресет сохранён");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("timer page")).toBeNull();
  });

  test("обновляет пресет рецепта через PUT, когда известен presetId", async () => {
    renderSetup({
      stages: STAGES,
      processType: "bw",
      recipeName: "Tri-X + D-76",
      fromRecipeId: 7,
      presetId: 42,
    });

    openSaveModal();

    const updateOption = screen.getByRole("radio", {
      name: /Обновить пресет рецепта/,
    });
    expect(updateOption).not.toBeChecked();

    fireEvent.click(updateOption);

    expect(screen.queryByLabelText("Название пресета")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    });

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));

    const [url, payload] = api.put.mock.calls[0];
    expect(url).toBe("/timer-presets/42/");
    expect(payload.name).toBe("Tri-X + D-76");
    expect(payload.stages.map((stage) => stage.key)).toEqual([
      "developer",
      "fixer",
    ]);
    expect(payload).not.toHaveProperty("recipe");

    expect(api.post).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Пресет сохранён");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("не отправляет личный пресет с пустым названием", async () => {
    renderSetup({ stages: STAGES, processType: "bw" });

    openSaveModal();
    fireEvent.change(screen.getByLabelText("Название пресета"), {
      target: { value: "   " },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    });

    expect(api.post).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Укажите название пресета");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  test("показывает только личные пресеты и загружает выбранный", async () => {
    api.get.mockResolvedValue({
      data: [
        {
          id: 5,
          name: "Мой C-41",
          recipe: null,
          process_type: "c41",
          stages: [
            {
              key: "developer",
              enabled: true,
              minutes: 7,
              seconds: 30,
              agitationType: "rotary",
              agitation: { duration: 10 },
            },
          ],
          auto_advance: true,
          advance_delay: 3,
        },
        {
          id: 6,
          name: "Рецептный",
          recipe: 7,
          process_type: "bw",
          stages: STAGES,
        },
      ],
    });

    renderSetup({ stages: STAGES, processType: "bw" });

    openPresetsModal();

    expect(await screen.findByText("Мой C-41")).toBeInTheDocument();
    expect(screen.queryByText("Рецептный")).toBeNull();
    expect(screen.getAllByText("7:30").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Ротационная (постоянная)").length
    ).toBeGreaterThan(0);
    expect(screen.getByText("Автопереход: 3с")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Загрузить" }));

    expect(toast.success).toHaveBeenCalledWith("Пресет «Мой C-41» загружен");
    expect(
      screen.getByRole("button", { name: "C-41 (Негатив)" })
    ).toHaveClass("btn-primary");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("быстро переименовывает личный пресет в модалке", async () => {
    let presets = [
      {
        id: 5,
        name: "Старое имя",
        recipe: null,
        process_type: "bw",
        stages: STAGES,
      },
    ];
    api.get.mockImplementation(() =>
      Promise.resolve({ data: presets.map((preset) => ({ ...preset })) })
    );
    api.patch.mockImplementation((url, payload) => {
      presets = presets.map((preset) =>
        preset.id === 5 ? { ...preset, name: payload.name } : preset
      );
      return Promise.resolve({ data: presets[0] });
    });

    renderSetup({ stages: STAGES, processType: "bw" });

    openPresetsModal();
    expect(await screen.findByText("Старое имя")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Переименовать пресет «Старое имя»",
      })
    );

    const input = screen.getByLabelText("Название пресета");
    expect(input).toHaveValue("Старое имя");

    fireEvent.change(input, { target: { value: "  Новое имя  " } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    });

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith("/timer-presets/5/", {
        name: "Новое имя",
      })
    );
    expect(toast.success).toHaveBeenCalledWith("Название пресета сохранено");
    expect(await screen.findByText("Новое имя")).toBeInTheDocument();
    expect(screen.queryByLabelText("Название пресета")).toBeNull();
  });

  test("удаляет личный пресет после подтверждения", async () => {
    api.get.mockResolvedValue({
      data: [
        {
          id: 5,
          name: "Мой пресет",
          recipe: null,
          process_type: "bw",
          stages: STAGES,
        },
      ],
    });

    renderSetup({ stages: STAGES, processType: "bw" });

    openPresetsModal();

    expect(await screen.findByText("Мой пресет")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Удалить пресет «Мой пресет»" })
    );
    expect(screen.getByText("Удалить пресет?")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
    });

    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith("/timer-presets/5/")
    );
    expect(toast.success).toHaveBeenCalledWith("Пресет удалён");
  });

  test("старт нового процесса очищает старый сохранённый run", async () => {
    saveTimerRun({
      stages: STAGES,
      processType: "bw",
      activeStageIndex: 0,
      startTimestamp: Date.now() - 10_000,
      pauseTimestamp: null,
      totalPausedTime: 0,
      isRunning: true,
    });

    renderSetup({ stages: STAGES, processType: "bw" });

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Запуск процесса" })
      );
    });

    expect(await screen.findByText("timer page")).toBeInTheDocument();
    expect(loadTimerRun()).toBeNull();
  });

  test("гостю не показывает сохранение и личные пресеты", () => {
    renderSetup(
      { stages: STAGES, processType: "bw" },
      { authenticated: false }
    );

    expect(
      screen.queryByRole("button", { name: /Сохранить как/ })
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Мои пресеты/ })
    ).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });
});
