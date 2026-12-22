// frontend/src/pages/Calculators/Calculators.test.js
import { describe, test, expect, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import i18n from "../../i18n";
import Calculators from "./Calculators";

// Регрессия: результат расчёта раньше хранился как готовый JSX
// и оставался на старом языке до перезагрузки страницы.
describe("Calculators — язык результата", () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  test("после смены языка результат пересчитывается без перезагрузки", async () => {
    render(
      <MemoryRouter initialEntries={["/calc/temperature"]}>
        <Routes>
          <Route path="/calc/:calculator" element={<Calculators />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Пересчитать время" })
    );

    expect(
      screen.getByText(/Время проявки при температуре/i)
    ).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage("en");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(
      screen.getByText(/The development time at/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Время проявки при температуре/i)
    ).not.toBeInTheDocument();
  });
});
