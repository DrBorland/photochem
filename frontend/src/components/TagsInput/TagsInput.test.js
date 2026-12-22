// frontend/src/components/TagsInput/TagsInput.test.js
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import TagsInput from "./TagsInput";

const Harness = () => {
  const [value, setValue] = useState("");
  return (
    <>
      <TagsInput
        id="tags"
        value={value}
        onChange={setValue}
        placeholder="Добавить тег"
      />
      <output data-testid="value">{value}</output>
    </>
  );
};

describe("TagsInput", () => {
  test("добавляет теги по Enter и запятой и показывает чипсы", () => {
    render(<Harness />);
    const input = screen.getByPlaceholderText("Добавить тег");

    fireEvent.change(input, { target: { value: "ч/б" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByTestId("value")).toHaveTextContent("ч/б");
    expect(screen.getAllByText("ч/б").length).toBeGreaterThan(0);

    fireEvent.change(input, { target: { value: "репортаж, пуш" } });
    expect(screen.getByTestId("value")).toHaveTextContent(
      "ч/б, репортаж, пуш"
    );
  });

  test("не добавляет дубликаты без учёта регистра", () => {
    render(<Harness />);
    const input = screen.getByPlaceholderText("Добавить тег");

    fireEvent.change(input, { target: { value: "B&W" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "b&w" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(screen.getByTestId("value")).toHaveTextContent(/^B&W$/);
  });
});
