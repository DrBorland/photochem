// frontend\src\components\ListRefreshStatus.test.js
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import ListRefreshStatus from "./ListRefreshStatus";

describe("ListRefreshStatus", () => {
  test("показывает спиннер при фоновом обновлении", () => {
    render(<ListRefreshStatus isFetching label="Обновляем плёнки..." />);

    expect(screen.getByRole("status")).toHaveTextContent("Обновляем плёнки...");
  });

  test("при ошибке сохраняет данные и предлагает повторить", async () => {
    const onRetry = vi.fn();
    render(<ListRefreshStatus error onRetry={onRetry} />);

    expect(screen.getByText(/Показываем предыдущий результат/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Повторить/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test("ничего не рендерит без обновления и ошибки", () => {
    const { container } = render(<ListRefreshStatus />);
    expect(container).toBeEmptyDOMElement();
  });
});
