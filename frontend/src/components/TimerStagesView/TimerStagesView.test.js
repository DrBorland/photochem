// frontend/src/components/TimerStagesView/TimerStagesView.test.js
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import TimerStagesView from "./TimerStagesView";

const STAGES = [
  {
    key: "developer",
    name: "Проявитель",
    enabled: true,
    minutes: 5,
    seconds: 30,
    agitationType: "standard",
    agitation: {
      firstMinute: 30,
      interval: 60,
      duration: 10,
      lastMinute: 15,
    },
  },
  {
    key: "fixer",
    name: "Фиксаж",
    enabled: false,
    minutes: 3,
    seconds: 0,
    agitationType: "none",
    agitation: null,
  },
];

describe("TimerStagesView", () => {
  test("показывает включённые этапы, время, агитацию и автопереход", () => {
    render(
      <TimerStagesView
        stages={STAGES}
        autoAdvance
        advanceDelay={3}
      />
    );

    expect(screen.getByRole("columnheader", { name: "№" })).toBeInTheDocument();
    expect(screen.getAllByText("Проявитель").length).toBeGreaterThan(0);
    expect(screen.getAllByText("5:30").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Стандартная/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/первая 30с/).length).toBeGreaterThan(0);
    expect(screen.getByText("Автопереход: 3с")).toBeInTheDocument();
    expect(screen.queryByText("Фиксаж")).toBeNull();
  });

  test("без включённых этапов ничего не рендерит", () => {
    const { container } = render(
      <TimerStagesView stages={[{ ...STAGES[1], enabled: false }]} />
    );

    expect(container.firstChild).toBeNull();
  });
});
