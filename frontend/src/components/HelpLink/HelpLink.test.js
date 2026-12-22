// frontend/src/components/HelpLink.test.js
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test } from "vitest";
import HelpLink from "./HelpLink";

const renderLink = (props = {}) =>
  render(
    <MemoryRouter>
      <HelpLink article="timer" {...props} />
    </MemoryRouter>
  );

describe("HelpLink", () => {
  test("ведёт на статью справки своего раздела", () => {
    renderLink();

    const link = screen.getByRole("link", {
      name: "Открыть справку по разделу",
    });

    expect(link).toHaveAttribute("href", "/about/features/timer");
    expect(link).toHaveAttribute("title", "Открыть справку по разделу");
  });

  test("без статьи ведёт на главную страницу справки", () => {
    renderLink({ article: undefined });

    expect(
      screen.getByRole("link", { name: "Открыть справку по разделу" })
    ).toHaveAttribute("href", "/about");
  });

  test("дополнительный класс заменяет отступ по умолчанию", () => {
    renderLink({ className: "ms-auto" });

    const link = screen.getByRole("link", {
      name: "Открыть справку по разделу",
    });

    expect(link).toHaveClass("ms-auto");
    expect(link).not.toHaveClass("ms-2");
    expect(link).toHaveClass("text-muted");
  });
});
