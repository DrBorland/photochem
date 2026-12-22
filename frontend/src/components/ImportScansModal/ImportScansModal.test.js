// frontend/src/components/ImportScansModal.test.js
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

vi.mock("../../api/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

import ImportScansModal from "./ImportScansModal";

describe("ImportScansModal", () => {
  test("предупреждает, что черновики не входят в экспорт и импорт", () => {
    render(
      <ImportScansModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />
    );

    expect(
      screen.getByText(/Черновики не попадают в Excel/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Импорт работает только с записями каталога/)
    ).toBeInTheDocument();
  });
});
