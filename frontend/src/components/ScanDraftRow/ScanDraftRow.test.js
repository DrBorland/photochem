// frontend/src/components/ScanDraftRow.test.js
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

import { KnowledgeIndexProvider } from "../KnowledgeIndex";
import { ScanDraftCard, ScanDraftTableRow } from "./ScanDraftRow";

const knowledgeIndex = () => ({
  camera: new Map([["nikon fm2", { id: 11, notes: "" }]]),
  lens: new Map([
    ["nikkor 50 mm", { id: 21, notes: "" }],
    ["nikkor 85 mm", { id: 22, notes: "" }],
  ]),
  film: new Map([["hp5", { id: 31, notes: "" }]]),
  developer: new Map([["d-76", { id: 41, notes: "" }]]),
  lab: new Map([["максилаб", { id: 51, notes: "" }]]),
});

const DRAFT = {
  id: 7,
  scan_date: "2024-05-01",
  film: "HP5",
  camera: "Nikon FM2",
  lenses: "Nikkor 50 mm, Nikkor 85 mm",
  location: "Park",
  comments: "проверить уплотнитель",
  development_type: "home",
  developer: "D-76",
  dilution: "1+1",
};

const renderRow = (props = {}) =>
  render(
    <MemoryRouter>
      <KnowledgeIndexProvider value={knowledgeIndex()}>
        <table>
          <tbody>
            <ScanDraftTableRow draft={DRAFT} {...props} />
          </tbody>
        </table>
      </KnowledgeIndexProvider>
    </MemoryRouter>
  );

describe("ScanDraftTableRow", () => {
  test("черновик — обычная строка с пометкой вместо номера", () => {
    renderRow({ onOpen: vi.fn(), onDelete: vi.fn() });

    expect(screen.getByText("Черновик")).toBeInTheDocument();
    expect(screen.getByText("HP5")).toBeInTheDocument();
    expect(screen.getByText("Nikkor 50 mm")).toBeInTheDocument();
    expect(screen.getByText("Nikkor 85 mm")).toBeInTheDocument();
    expect(screen.getByText("Park")).toBeInTheDocument();
    expect(screen.getByText(/01\.05\.2024/)).toBeInTheDocument();
  });

  test("кнопки как в обычной строке: оформить, копировать, удалить", () => {
    const onOpen = vi.fn();
    const onCopy = vi.fn();
    const onDelete = vi.fn();
    renderRow({ onOpen, onCopy, onDelete });

    fireEvent.click(screen.getByTitle("Оформить"));
    fireEvent.click(screen.getByTitle("Копировать"));
    fireEvent.click(screen.getByTitle("Удалить"));

    expect(onOpen).toHaveBeenCalledWith(DRAFT);
    expect(onCopy).toHaveBeenCalledWith(DRAFT);
    expect(onDelete).toHaveBeenCalledWith(DRAFT);
  });

  test("в строке столько же колонок, сколько в таблице каталога", () => {
    const { container } = renderRow({ onOpen: vi.fn(), onDelete: vi.fn() });

    expect(container.querySelectorAll("td")).toHaveLength(12);
  });

  test("названия в черновике ведут на карточки справочника", () => {
    renderRow({ onOpen: vi.fn(), onDelete: vi.fn() });

    const expectLink = (name, path) => {
      const link = screen.getByRole("link", { name });
      const url = new URL(link.getAttribute("href"), "http://localhost");
      expect(url.pathname).toBe(path);
    };

    expectLink("HP5", "/knowledge/films/31");
    expectLink("Nikon FM2", "/knowledge/cameras/11");
    expectLink("Nikkor 50 mm", "/knowledge/lenses/21");
    expectLink("Nikkor 85 mm", "/knowledge/lenses/22");
    expectLink("D-76", "/knowledge/developers/41");
  });

  test("лаборатория из черновика ведёт на свою карточку", () => {
    renderRow({
      draft: {
        ...DRAFT,
        development_type: "lab",
        developer: "",
        dilution: "",
        lab_name: "Максилаб",
      },
      onOpen: vi.fn(),
      onDelete: vi.fn(),
    });

    const link = screen.getByRole("link", { name: "Максилаб" });
    expect(link).toHaveAttribute("href", "/knowledge/labs/51");
  });
});

describe("ScanDraftCard", () => {
  test("мобильная карточка: пометка, плёнка и кнопка «Оформить»", () => {
    const onOpen = vi.fn();

    render(
      <MemoryRouter>
        <KnowledgeIndexProvider value={knowledgeIndex()}>
          <ScanDraftCard
            draft={DRAFT}
            onOpen={onOpen}
            onCopy={vi.fn()}
            onDelete={vi.fn()}
          />
        </KnowledgeIndexProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("Черновик")).toBeInTheDocument();
    expect(screen.getByText("HP5")).toBeInTheDocument();
    expect(screen.getByText("проверить уплотнитель")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Оформить" }));

    expect(onOpen).toHaveBeenCalledWith(DRAFT);
  });
});
