// frontend\src\components\DataUnavailable.test.js
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import DataUnavailable from "./DataUnavailable";

describe("DataUnavailable", () => {
  test("показывает заглушку и вызывает повторную загрузку", async () => {
    const onRetry = vi.fn();

    render(
      <DataUnavailable
        title="Данные временно недоступны"
        message="Попробуйте позже."
        onRetry={onRetry}
      />
    );

    expect(screen.getByText("Данные временно недоступны")).toBeInTheDocument();
    expect(screen.getByText("Попробуйте позже.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Повторить/i }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});