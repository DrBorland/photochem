import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import MarkdownNote from "./MarkdownNote";

describe("MarkdownNote", () => {
  test("рендерит Markdown: жирный текст, ссылки, списки", () => {
    render(
      <MarkdownNote source={"**важно**\n\n- один\n- два\n\n[сайт](https://example.com)"} />
    );

    expect(screen.getByText("важно").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "сайт" })).toHaveAttribute(
      "href",
      "https://example.com"
    );
    expect(screen.getByRole("link", { name: "сайт" })).toHaveAttribute(
      "target",
      "_blank"
    );
    expect(screen.getByText("один")).toBeInTheDocument();
    expect(screen.getByText("два")).toBeInTheDocument();
  });

  test("пустая заметка ничего не рендерит", () => {
    const { container } = render(<MarkdownNote source="   " />);
    expect(container).toBeEmptyDOMElement();
  });
});
