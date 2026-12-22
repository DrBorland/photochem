// frontend/src/pages/DevTimer.test.js
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Link, RouterProvider } from "react-router-dom";

import i18n from "../../i18n";
import { NavigationGuardProvider } from "../../components/UnsavedChangesGuard";
import {
  loadTimerRun,
  saveTimerRun,
} from "../../utils/timerRunStorage";
import DevTimer from "./DevTimer";

const t = (key, options) => i18n.t(key, options);

const stage = (overrides = {}) => ({
  key: "developer",
  name: "Проявитель",
  description: "Основной этап проявки",
  enabled: true,
  minutes: 3,
  seconds: 0,
  agitationType: "standard",
  agitation: { interval: 60, duration: 10, firstMinute: 30, lastMinute: 15 },
  ...overrides,
});

const STOP_STAGE = {
  key: "stopBath",
  name: "Стоп-ванна",
  description: "Остановка проявления",
  enabled: true,
  minutes: 1,
  seconds: 0,
  agitationType: "rotary",
  agitation: { duration: 60 },
};

// jsdom не умеет проигрывать звук, поэтому перехватываем вызовы.
// Агитация стартует с volume = 1, а разблокировка аудио идёт с volume = 0 —
// так в тестах видно, какой именно звук запустился.
let audioCalls = [];

const playsOf = (file) =>
  audioCalls.filter((call) => call.src.includes(file) && call.volume === 1)
    .length;

const agitationStarts = () => playsOf("agit-start");
const agitationStops = () => playsOf("agit-stop");

const advance = async (ms) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// rAF тикает каждые ~16 мс, поэтому «круглые» секунды ловим по факту,
// а не по фиксированному шагу: иначе проверка зависит от фазы кадров.
const advanceUntil = async (predicate, { step = 250, max = 120_000 } = {}) => {
  for (let waited = 0; waited < max; waited += step) {
    if (predicate()) return true;
    await advance(step);
  }

  return predicate();
};

// Провайдер делает защиту от ухода «настоящей»: без него data-router в тестах
// молча выключает useBlocker, и проверять подтверждение было бы не на чем.
const renderTimerPage = (initialEntry) => {
  const router = createMemoryRouter(
    [
      {
        path: "/timer",
        element: (
          <>
            <DevTimer />
            <Link to="/next">уйти</Link>
          </>
        ),
      },
      { path: "/timer-setup", element: <div>настройка таймера</div> },
      { path: "/next", element: <div>другая страница</div> },
    ],
    {
      initialEntries: [initialEntry],
    }
  );

  const view = render(
    <NavigationGuardProvider>
      <RouterProvider router={router} />
    </NavigationGuardProvider>
  );

  return {
    ...view,
    timerText: () =>
      view.container.querySelector(".display-2 span")?.textContent,
    isAgitating: () =>
      Boolean(view.container.querySelector(".agitation-active")),
    mainButton: () => view.container.querySelector(".btn-primary"),
  };
};

const renderTimer = (stages, state = {}) =>
  renderTimerPage({
    pathname: "/timer",
    state: { stages, processType: "bw", ...state },
  });

// Имитация reload/восстановления вкладки: location.state пропал, всё берётся
// из sessionStorage.
const renderTimerFromStorage = () =>
  renderTimerPage({ pathname: "/timer" });

const clickMain = async (view) => {
  await act(async () => {
    fireEvent.click(view.mainButton());
  });
};

const clickLeave = async () => {
  await act(async () => {
    fireEvent.click(screen.getByText("уйти"));
  });
};

const clickButton = async (name) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};


beforeEach(() => {
  audioCalls = [];
  window.sessionStorage.clear();

  vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(
    function play() {
      audioCalls.push({
        src: this.getAttribute("src") || "",
        volume: this.volume,
      });
      return Promise.resolve();
    }
  );
  vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(
    () => {}
  );
  vi.spyOn(window.HTMLMediaElement.prototype, "load").mockImplementation(
    () => {}
  );

  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "setInterval",
      "clearTimeout",
      "clearInterval",
      "Date",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
  vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("DevTimer", () => {
  it("старт запускает первую агитацию и отсчёт", async () => {
    const view = renderTimer([stage()]);

    expect(view.timerText()).toBe("3:00");
    expect(view.isAgitating()).toBe(false);

    await clickMain(view);

    // firstMinute: 30 → агитация сразу после старта
    expect(view.isAgitating()).toBe(true);
    expect(agitationStarts()).toBe(1);
    expect(screen.getByText(t("timer.run.agitate"))).toBeTruthy();

    await advanceUntil(() => view.timerText() === "2:30");

    expect(view.isAgitating()).toBe(false);
    expect(agitationStops()).toBe(1);
  });

  it("стандартная агитация идёт по расписанию: 30 с, каждые 60 с, последняя минута", async () => {
    const view = renderTimer([stage({ minutes: 3 })]);

    await clickMain(view);
    expect(agitationStarts()).toBe(1); // firstMinute на старте

    await advanceUntil(() => view.timerText() === "2:30"); // прошло 30 с
    expect(agitationStarts()).toBe(1);
    expect(view.isAgitating()).toBe(false);

    await advanceUntil(() => view.timerText() === "1:30"); // прошло 90 с
    expect(agitationStarts()).toBe(2);
    expect(view.isAgitating()).toBe(true);

    await advanceUntil(() => view.timerText() === "0:30"); // осталось 30 с
    expect(agitationStarts()).toBe(3);

    await advanceUntil(() => view.timerText() === "0:15"); // осталось 15 с
    expect(agitationStarts()).toBe(4);

    await advanceUntil(() => view.timerText() === "0:00");
    expect(view.isAgitating()).toBe(false);
  });

  it("ротационная агитация не прерывается до конца этапа", async () => {
    const view = renderTimer([
      stage({
        minutes: 2,
        seconds: 0,
        agitationType: "rotary",
        agitation: { duration: 600 },
      }),
    ]);

    await clickMain(view);
    expect(view.isAgitating()).toBe(true);
    expect(screen.getByText(t("timer.run.constantAgitation"))).toBeTruthy();

    await advanceUntil(() => view.timerText() === "1:00");
    expect(view.isAgitating()).toBe(true);

    await advanceUntil(() => view.timerText() === "0:00");
    expect(view.isAgitating()).toBe(false);
  });

  it("пауза замораживает отсчёт и агитацию, продолжение не теряет время", async () => {
    const view = renderTimer([stage()]);

    await clickMain(view);
    await advanceUntil(() => view.timerText() === "2:40");

    await clickMain(view); // пауза
    expect(view.mainButton().textContent).toContain(t("timer.run.start"));

    await advance(60_000); // на паузе время не идёт
    expect(view.timerText()).toBe("2:40");

    await clickMain(view); // продолжить
    await advanceUntil(() => view.timerText() === "2:30");
  });

  it("без автоперехода этап просто доходит до нуля", async () => {
    const view = renderTimer([
      stage({
        minutes: 0,
        seconds: 5,
        agitationType: "stand",
        agitation: null,
      }),
    ]);

    await clickMain(view);
    expect(view.isAgitating()).toBe(false);
    expect(agitationStarts()).toBe(0); // stand development — агитации нет вовсе

    await advanceUntil(() => view.timerText() === "0:00");

    expect(view.mainButton().textContent).toContain(t("timer.run.finish"));
    // никуда не ушли: экран таймера на месте
    expect(view.container.querySelector(".display-2 span")).toBeTruthy();
  });

  it("автопереход сам стартует этап и переключает на следующий", async () => {
    const view = renderTimer(
      [
        stage({
          minutes: 0,
          seconds: 2,
          agitationType: "stand",
          agitation: null,
        }),
        { ...STOP_STAGE, minutes: 0, seconds: 3 },
      ],
      { autoAdvance: true, advanceDelay: 2 }
    );

    expect(view.timerText()).toBe("0:02");
    expect(
      screen.getByText(t("timer.run.autoStartIn", { count: 2 }))
    ).toBeTruthy();

    await advance(2_000); // отсчёт автоперехода → старт
    expect(view.mainButton().textContent).toContain(t("timer.run.pause"));

    await advanceUntil(() => view.timerText() === "0:00"); // этап закончился
    expect(view.mainButton().textContent).toContain(t("timer.run.nextStage"));

    // ждём отсчёт перехода и второй этап
    await advanceUntil(
      () => screen.queryByText("Стоп-ванна") !== null,
      { step: 500, max: 10_000 }
    );
    expect(screen.getByText("Стоп-ванна")).toBeTruthy();
    expect(view.timerText()).toBe("0:03");
  });

  it("после последнего этапа кнопка «Завершить» возвращает к настройке без вопросов", async () => {
    const view = renderTimer([
      stage({
        minutes: 0,
        seconds: 2,
        agitationType: "stand",
        agitation: null,
      }),
    ]);

    await clickMain(view);
    await advanceUntil(() => view.timerText() === "0:00");

    await clickMain(view);

    // findByText использует таймеры, а они поддельные — ждём вручную.
    await advanceUntil(() => screen.queryByText("настройка таймера") !== null, {
      step: 100,
      max: 5_000,
    });
    expect(screen.getByText("настройка таймера")).toBeTruthy();
    // Процесс закончен — подтверждение не спрашиваем.
    expect(screen.queryByText(t("unsaved.timerTitle"))).toBeNull();
  });

  it("уход с идущего процесса спрашивает и не сбрасывает отсчёт", async () => {
    const view = renderTimer([stage()]);

    await clickMain(view);
    await advanceUntil(() => view.timerText() === "2:50");

    await clickLeave();

    expect(screen.getByText(t("unsaved.timerTitle"))).toBeTruthy();
    expect(screen.queryByText("другая страница")).toBeNull();

    // «Остаться» — процесс продолжается с того же места.
    await clickButton(t("unsaved.stay"));

    expect(screen.queryByText(t("unsaved.timerTitle"))).toBeNull();
    expect(view.timerText()).toBe("2:50");
    expect(view.isAgitating()).toBe(true);
  });

  it("уход на паузе тоже спрашивает, «Прервать и выйти» действительно уводит", async () => {
    const view = renderTimer([stage()]);

    await clickMain(view);
    await advanceUntil(() => view.timerText() === "2:40");
    await clickMain(view); // пауза

    await clickLeave();

    expect(screen.getByText(t("unsaved.timerTitle"))).toBeTruthy();

    await clickButton(t("unsaved.timerLeave"));

    await advanceUntil(() => screen.queryByText("другая страница") !== null, {
      step: 100,
      max: 3_000,
    });
    expect(screen.getByText("другая страница")).toBeTruthy();
  });

  it("уход до старта процесса не спрашивает", async () => {
    renderTimer([stage()]);

    await clickLeave();

    await advanceUntil(() => screen.queryByText("другая страница") !== null, {
      step: 100,
      max: 3_000,
    });
    expect(screen.getByText("другая страница")).toBeTruthy();
    expect(screen.queryByText(t("unsaved.timerTitle"))).toBeNull();
  });

  it("сохраняет процесс в sessionStorage и очищает снимок после завершения", async () => {
    const view = renderTimer([
      stage({
        minutes: 0,
        seconds: 2,
        agitationType: "stand",
        agitation: null,
      }),
    ]);

    await clickMain(view);
    await advanceUntil(() => view.timerText() === "0:01");

    expect(loadTimerRun()).toMatchObject({
      activeStageIndex: 0,
      isRunning: true,
      processType: "bw",
    });

    await advanceUntil(() => view.timerText() === "0:00");
    await clickMain(view);

    await advanceUntil(() => screen.queryByText("настройка таймера") !== null, {
      step: 100,
      max: 5_000,
    });
    expect(loadTimerRun()).toBeNull();
  });

  it("после reload предлагает продолжить процесс и догоняет время", async () => {
    const now = Date.now();
    saveTimerRun({
      stages: [stage()],
      processType: "bw",
      autoAdvance: false,
      advanceDelay: 5,
      activeStageIndex: 0,
      startTimestamp: now - 30_000,
      pauseTimestamp: null,
      totalPausedTime: 0,
      isRunning: true,
      autoAdvancePaused: false,
    });

    const view = renderTimerFromStorage();

    expect(screen.getByText(t("timer.run.resumePrompt.title"))).toBeTruthy();
    expect(
      screen.getByText(t("timer.run.resumePrompt.message", {
        stage: "Проявитель",
        current: 1,
        total: 1,
        time: "2:30",
      }))
    ).toBeTruthy();

    await clickButton(t("timer.run.resumePrompt.continue"));

    expect(screen.queryByText(t("timer.run.resumePrompt.title"))).toBeNull();
    await advanceUntil(() => view.timerText() === "2:29");
    expect(view.timerText()).toBe("2:29");
    expect(screen.getByRole("button", { name: t("timer.run.pause") })).toBeTruthy();
  });

  it("сохраняет паузу в снимке и восстанавливает её без потери времени", async () => {
    const now = Date.now();
    saveTimerRun({
      stages: [stage()],
      processType: "bw",
      autoAdvance: false,
      advanceDelay: 5,
      activeStageIndex: 0,
      startTimestamp: now - 60_000,
      pauseTimestamp: now - 20_000,
      totalPausedTime: 0,
      isRunning: false,
      autoAdvancePaused: false,
    });

    const view = renderTimerFromStorage();

    expect(
      screen.getByText(t("timer.run.resumePrompt.message", {
        stage: "Проявитель",
        current: 1,
        total: 1,
        time: "2:20",
      }))
    ).toBeTruthy();

    await clickButton(t("timer.run.resumePrompt.continue"));

    expect(view.timerText()).toBe("2:20");
    expect(view.mainButton().textContent).toContain(t("timer.run.start"));

    await advance(30_000);
    expect(view.timerText()).toBe("2:20");
  });

  it("«Начать заново» сбрасывает сохранённый этап и очищает снимок", async () => {
    const now = Date.now();
    saveTimerRun({
      stages: [stage(), STOP_STAGE],
      processType: "bw",
      autoAdvance: false,
      advanceDelay: 5,
      activeStageIndex: 1,
      startTimestamp: now - 20_000,
      pauseTimestamp: null,
      totalPausedTime: 0,
      isRunning: true,
      autoAdvancePaused: false,
    });

    const view = renderTimerFromStorage();

    expect(screen.getByText(t("timer.run.resumePrompt.title"))).toBeTruthy();

    await clickButton(t("timer.run.resumePrompt.restart"));

    expect(screen.queryByText(t("timer.run.resumePrompt.title"))).toBeNull();
    expect(screen.getAllByText("Проявитель").length).toBeGreaterThan(0);
    expect(view.timerText()).toBe("3:00");
    expect(view.mainButton().textContent).toContain(t("timer.run.start"));
    expect(loadTimerRun()).toBeNull();
  });

  it("«В настройку» из предложения продолжить очищает снимок", async () => {
    saveTimerRun({
      stages: [stage()],
      processType: "bw",
      activeStageIndex: 0,
      startTimestamp: Date.now() - 5_000,
      pauseTimestamp: null,
      totalPausedTime: 0,
      isRunning: true,
    });

    renderTimerFromStorage();
    expect(screen.getByText(t("timer.run.resumePrompt.title"))).toBeTruthy();

    await clickButton(t("timer.run.resumePrompt.toSetup"));

    await advanceUntil(() => screen.queryByText("настройка таймера") !== null, {
      step: 100,
      max: 3_000,
    });
    expect(screen.getByText("настройка таймера")).toBeTruthy();
    expect(loadTimerRun()).toBeNull();
  });

  it("подтверждённый выход прерывает процесс и очищает снимок", async () => {
    const view = renderTimer([stage()]);

    await clickMain(view);
    await advanceUntil(() => view.timerText() === "2:50");
    await clickLeave();

    await clickButton(t("unsaved.timerLeave"));

    await advanceUntil(() => screen.queryByText("другая страница") !== null, {
      step: 100,
      max: 3_000,
    });
    expect(screen.getByText("другая страница")).toBeTruthy();
    expect(loadTimerRun()).toBeNull();
  });
});
