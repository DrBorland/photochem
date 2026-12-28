// frontend/src/components/Navbar.test.js
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

import AuthContext from "../../contexts/AuthContext";
import { ThemeProvider } from "../../contexts/ThemeContext";
import Navbar from "./Navbar";

vi.mock("../../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "ru",
    locale: "ru-RU",
    changeLanguage: vi.fn(),
    languages: ["ru", "en"],
  }),
}));

const renderNavbar = (entry = "/", auth = {}) =>
  render(
    <ThemeProvider>
      <AuthContext.Provider
        value={{
          isAuthenticated: false,
          username: "",
          first_name: "",
          last_name: "",
          isStaff: false,
          logoutUser: vi.fn(),
          ...auth,
        }}
      >
        <MemoryRouter initialEntries={[entry]}>
          <Navbar />
        </MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>
  );

const findDesktopToggle = (name) =>
  screen
    .getAllByRole("button", { name })
    .find((button) => button.classList.contains("dropdown-toggle"));

const findMobileToggle = (name) =>
  screen
    .getAllByRole("button", { name })
    .find((button) => button.classList.contains("navbar-mobile-group-toggle"));

describe("Navbar", () => {
  test("десктопные группы — выпадающие списки с новыми путями", () => {
    renderNavbar("/");

    const knowledgeToggle = findDesktopToggle(/База знаний/);
    expect(knowledgeToggle).toHaveClass("dropdown-toggle");
    expect(knowledgeToggle).toHaveAttribute("aria-expanded", "false");

    const knowledgeMenu = knowledgeToggle.parentElement.querySelector(
      ".navbar-dropdown-menu"
    );
    expect(
      within(knowledgeMenu).getByRole("link", { name: "Камеры" })
    ).toHaveAttribute("href", "/knowledge/cameras");
    expect(
      within(knowledgeMenu).getByRole("link", { name: "Объективы" })
    ).toHaveAttribute("href", "/knowledge/lenses");

    fireEvent.click(knowledgeToggle);
    expect(knowledgeToggle).toHaveAttribute("aria-expanded", "true");
    expect(knowledgeMenu).toHaveClass("show");

    const calculatorsToggle = findDesktopToggle(/Калькуляторы/);
    const calculatorsMenu = calculatorsToggle.parentElement.querySelector(
      ".navbar-dropdown-menu"
    );
    expect(
      within(calculatorsMenu).getByRole("link", { name: "Время проявки" })
    ).toHaveAttribute("href", "/calc/development");
    expect(
      within(calculatorsMenu).getByRole("link", { name: "Push/pull" })
    ).toHaveAttribute("href", "/calc/pushPull");

    expect(
      screen.getByRole("link", { name: "Таймер" })
    ).toHaveAttribute("href", "/timer-setup");
  });

  test("родительская группа подсвечивается на дочернем маршруте", async () => {
    renderNavbar("/knowledge/lenses");

    expect(findDesktopToggle(/База знаний/)).toHaveClass("active");
    expect(findDesktopToggle(/Калькуляторы/)).not.toHaveClass("active");

    const mobileGearToggle = findMobileToggle(/База знаний/);
    await waitFor(() =>
      expect(mobileGearToggle).toHaveAttribute("aria-expanded", "true")
    );
    expect(
      within(mobileGearToggle.closest("li")).getByRole("link", {
        name: "Объективы",
      })
    ).toHaveAttribute("href", "/knowledge/lenses");
  });

  test("на мобильных переключатель языка стоит рядом с темой до бургера", () => {
    renderNavbar("/");

    const toggler = screen.getByRole("button", {
      name: "Переключить навигацию",
    });
    const mobileControls = toggler.previousElementSibling;

    expect(mobileControls).toHaveClass("d-xl-none");
    expect(
      within(mobileControls).getByRole("group", { name: "Язык интерфейса" })
    ).toBeInTheDocument();
    expect(
      within(mobileControls).getByRole("button", {
        name: /Переключить на .*тему/,
      })
    ).toBeInTheDocument();

    const collapse = document.querySelector("#navbarNav");
    const desktopLanguage = collapse.querySelector(".language-switcher");
    expect(desktopLanguage.closest("li")).toHaveClass("d-none", "d-xl-flex");
  });

  test("на мобильных группы сворачиваются, чтобы меню не раздувалось", () => {
    renderNavbar("/");

    const mobileMaterials = findMobileToggle(/Материалы/);
    const mobileMaterialsItem = mobileMaterials.closest("li");
    expect(mobileMaterials).toHaveAttribute("aria-expanded", "false");
    expect(
      within(mobileMaterialsItem).queryByRole("link", { name: "Фотоплёнки" })
    ).not.toBeInTheDocument();

    fireEvent.click(mobileMaterials);
    expect(mobileMaterials).toHaveAttribute("aria-expanded", "true");
    expect(
      within(mobileMaterialsItem).getByRole("link", { name: "Фотоплёнки" })
    ).toHaveAttribute("href", "/films");
    expect(
      within(mobileMaterialsItem).getByRole("link", { name: "Фотохимия" })
    ).toHaveAttribute("href", "/chemicals");

    fireEvent.click(mobileMaterials);
    expect(mobileMaterials).toHaveAttribute("aria-expanded", "false");
  });

  // Вход в /admin/ разрешён staff-пользователям (суперпользователь — частный
  // случай), поэтому ссылка показывается по isStaff, а не is_superuser.
  test("ссылка на админку видна staff-пользователю и скрыта для обычного", () => {
    const { unmount } = renderNavbar("/", {
      isAuthenticated: true,
      username: "boss",
      isStaff: true,
    });
    const adminLinks = screen.getAllByRole("link", {
      name: "Администрирование",
    });
    expect(adminLinks.length).toBeGreaterThan(0);
    expect(adminLinks[0]).toHaveAttribute("href", "/admin/");
    unmount();

    renderNavbar("/", {
      isAuthenticated: true,
      username: "alice",
      isStaff: false,
    });
    expect(
      screen.queryByRole("link", { name: "Администрирование" })
    ).not.toBeInTheDocument();
  });
});
