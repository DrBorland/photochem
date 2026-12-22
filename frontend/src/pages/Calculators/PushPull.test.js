// frontend/src/pages/Calculators/PushPull.test.js
import { describe, test, expect, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import i18n from "../../i18n";
import Calculators from "./Calculators";

// Регрессия: результат push/pull падал на `data.ratio.toFixed` — калькулятор
// не передавал коэффициент, и нажатие «Рассчитать время» роняло страницу.
const renderPushPull = () =>
  render(
    <MemoryRouter initialEntries={["/calc/pushPull"]}>
      <Routes>
        <Route path="/calc/:calculator" element={<Calculators />} />
      </Routes>
    </MemoryRouter>
  );

describe("Calculators — push/pull", () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  test("расчёт показывает время и коэффициент, не роняя страницу", async () => {
    renderPushPull();

    // По умолчанию ISO 400 и EI 800 — push +1, время 10:00 × 1.4 = 14:00.
    expect(screen.getByText(/От номинала: \+1 стопов/)).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Рассчитать время" })
    );

    expect(
      screen.getByText(/Время проявки с коррекцией \+1/)
    ).toBeInTheDocument();
    expect(screen.getByText("14:00")).toBeInTheDocument();
    expect(screen.getByText(/1\.4\^стопов = ×1\.40/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Сохранить как рецепт" })
    ).toBeInTheDocument();
  });

  test("EI равен ISO — время не меняется", async () => {
    renderPushPull();

    const ei = screen.getByLabelText(
      "EI съёмки (на какой чувствительности снимали)"
    );
    await userEvent.clear(ei);
    await userEvent.type(ei, "400");

    await userEvent.click(
      screen.getByRole("button", { name: "Рассчитать время" })
    );

    expect(screen.getByText("10:00")).toBeInTheDocument();
    expect(screen.getByText(/×1\.00/)).toBeInTheDocument();
    // Предупреждений о тенях при нуле стопов нет.
    expect(screen.queryByText(/Push съедает тени/)).not.toBeInTheDocument();
  });
});
