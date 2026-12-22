// frontend/src/pages/Calculators/CalculatorsUrl.test.js
import { describe, expect, test, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import i18n from "../../i18n";
import Calculators from "./Calculators";

// Вкладка калькулятора живёт в адресе: после перезагрузки (/calc/pushPull)
// и по ссылке открывается она же, а не первая по умолчанию.
const LocationProbe = () => {
  const location = useLocation();
  return <div data-testid="path">{location.pathname}</div>;
};

const renderAt = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/calc" element={<Calculators />} />
        <Route path="/calc/:calculator" element={<Calculators />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );

describe("Calculators — вкладка в адресе", () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  test("прямой заход на /calc/pushPull открывает Push/pull", () => {
    renderAt("/calc/pushPull");

    expect(screen.getByText("Калькулятор push/pull")).toBeInTheDocument();
    expect(screen.getByTestId("path").textContent).toBe("/calc/pushPull");
  });

  test("прямой заход на /calc/volume открывает смешивание растворов", () => {
    renderAt("/calc/volume");

    expect(
      screen.getByText("Калькулятор смешивания растворов")
    ).toBeInTheDocument();
    expect(screen.getByTestId("path").textContent).toBe("/calc/volume");
  });

  test("неизвестный сегмент адреса даёт вкладку по умолчанию", () => {
    renderAt("/calc/nonsense");

    expect(screen.getByText("Калькулятор времени проявки")).toBeInTheDocument();
  });
});
