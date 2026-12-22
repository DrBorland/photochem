// frontend/src/components/Navbar.js
import { Fragment, useContext, useEffect, useRef, useState } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import AuthContext from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import LanguageSwitcher from "../LanguageSwitcher";
import {
  NAV_ITEMS,
  isNavGroupActive,
  isNavItemActive,
} from "../../config/navigation";

import {
  BiUserCircle,
  BiLogOut,
  BiTachometer,
  BiLogIn,
  BiUserPlus,
  BiChevronDown,
  BiChevronUp,
} from "react-icons/bi";

const ThemeSwitcher = () => {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const label =
    theme === "light" ? t("theme.switchToDark") : t("theme.switchToLight");

  return (
    <button
      type="button"
      className="nav-link theme-switcher mobile-theme-switcher"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
    >
      {theme === "light" ? (
        <i className="bi bi-moon-fill"></i>
      ) : (
        <i className="bi bi-sun-fill"></i>
      )}
    </button>
  );
};

const DesktopNavGroup = ({ item, pathname, onNavigate }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const active = isNavGroupActive(pathname, item);
  const Icon = item.icon;

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const handleMouseDown = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <li className="nav-item dropdown d-none d-xl-block" ref={wrapperRef}>
      <button
        type="button"
        className={`nav-link dropdown-toggle d-flex align-items-center bg-transparent border-0${
          active ? " active" : ""
        }`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
      >
        {Icon && <Icon className="me-1" />}
        {t(item.labelKey)}
      </button>
      <ul
        className={`dropdown-menu navbar-dropdown-menu${open ? " show" : ""}`}
      >
        {item.items.map((child) => {
          const ChildIcon = child.icon;
          return (
            <li key={child.key}>
              <NavLink
                to={child.to}
                className={({ isActive }) =>
                  `dropdown-item${isActive ? " active" : ""}`
                }
                onClick={() => {
                  setOpen(false);
                  onNavigate();
                }}
              >
                {ChildIcon && <ChildIcon className="me-2" />}
                {t(child.labelKey)}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </li>
  );
};

const MobileNavGroup = ({ item, pathname, open, onToggle, onNavigate }) => {
  const { t } = useTranslation();
  const active = isNavGroupActive(pathname, item);
  const Icon = item.icon;

  return (
    <li className="nav-item d-xl-none">
      <button
        type="button"
        className={`nav-link navbar-mobile-group-toggle bg-transparent border-0 w-100${
          active ? " active" : ""
        }`}
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`mobile-nav-group-${item.key}`}
      >
        {Icon && <Icon className="me-1" />}
        {t(item.labelKey)}
        {open ? (
          <BiChevronUp className="ms-2" />
        ) : (
          <BiChevronDown className="ms-2" />
        )}
      </button>
      {open && (
        <ul className="navbar-mobile-subnav" id={`mobile-nav-group-${item.key}`}>
          {item.items.map((child) => {
            const ChildIcon = child.icon;
            return (
              <li key={child.key}>
                <NavLink
                  to={child.to}
                  className={({ isActive }) =>
                    `nav-link d-flex align-items-center${
                      isActive ? " active" : ""
                    }`
                  }
                  onClick={onNavigate}
                >
                  {ChildIcon && <ChildIcon className="me-1" />}
                  {t(child.labelKey)}
                </NavLink>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
};

const Navbar = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const {
    isAuthenticated,
    username,
    first_name,
    last_name,
    isSuperuser,
    logoutUser,
  } = useContext(AuthContext);

  const activeGroupKey =
    NAV_ITEMS.find(
      (item) => item.items && isNavGroupActive(location.pathname, item)
    )?.key || null;
  const [openMobileGroup, setOpenMobileGroup] = useState(null);

  useEffect(() => {
    setOpenMobileGroup(activeGroupKey);
  }, [location.pathname, activeGroupKey]);

  const displayName =
    first_name || last_name ? `${first_name} ${last_name}`.trim() : username;

  const closeNavbar = () => {
    const navbarToggler = document.querySelector(".navbar-toggler");
    const navbarCollapse = document.querySelector(".navbar-collapse");

    if (navbarToggler && navbarCollapse && window.innerWidth < 1200) {
      navbarToggler.setAttribute("aria-expanded", "false");
      navbarCollapse.classList.remove("show");
    }
  };

  const handleNavLinkClick = () => {
    setOpenMobileGroup(null);
    closeNavbar();
  };

  const handleLogout = () => {
    closeNavbar();
    logoutUser();
  };

  const navLinkClass = ({ isActive }) =>
    `nav-link d-flex align-items-center${isActive ? " active" : ""}`;

  return (
    <nav className="navbar navbar-expand-xl navbar-dark bg-dark">
      <div className="container-fluid">
        <Link
          to="/"
          className="navbar-brand d-flex align-items-center"
          onClick={closeNavbar}
        >
          <img
            src="/logo.png"
            alt={t("app.name")}
            className="navbar-logo me-2"
            onError={(e) => {
              e.target.style.display = "none";
            }}
          />
          {t("app.name")}
        </Link>

        <div className="d-xl-none d-flex align-items-center gap-1 ms-auto me-1">
          <ThemeSwitcher />
          <LanguageSwitcher />
        </div>

        <button
          className="navbar-toggler"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#navbarNav"
          aria-controls="navbarNav"
          aria-expanded="false"
          aria-label={t("nav.toggleNavigation")}
        >
          <span className="navbar-toggler-icon"></span>
        </button>

        <div className="collapse navbar-collapse" id="navbarNav">
          <ul className="navbar-nav me-auto">
            {NAV_ITEMS.map((item) => {
              if (item.items) {
                return (
                  <Fragment key={item.key}>
                    <DesktopNavGroup
                      item={item}
                      pathname={location.pathname}
                      onNavigate={handleNavLinkClick}
                    />
                    <MobileNavGroup
                      item={item}
                      pathname={location.pathname}
                      open={openMobileGroup === item.key}
                      onToggle={() =>
                        setOpenMobileGroup((previous) =>
                          previous === item.key ? null : item.key
                        )
                      }
                      onNavigate={handleNavLinkClick}
                    />
                  </Fragment>
                );
              }
              const Icon = item.icon;
              return (
                <li className="nav-item" key={item.key}>
                  <NavLink
                    to={item.to}
                    className={`nav-link d-flex align-items-center${
                      isNavItemActive(location.pathname, item) ? " active" : ""
                    }`}
                    onClick={handleNavLinkClick}
                  >
                    {Icon && <Icon className="me-1" />}
                    {t(item.labelKey)}
                  </NavLink>
                </li>
              );
            })}
          </ul>

          {/* Правая часть */}
          <ul className="navbar-nav ms-auto text-center text-xl-start">
            {/* Переключатель языка RU/EN (на десктопе; на мобильных — до бургера) */}
            <li className="nav-item d-none d-xl-flex align-items-center justify-content-center px-2 py-1">
              <LanguageSwitcher />
            </li>

            {/* Переключатель темы (только для десктопа) */}
            <li className="nav-item d-none d-xl-block">
              <ThemeSwitcher />
            </li>

            {isAuthenticated ? (
              <>
                {/* --- ДЕСКТОП: Дропдаун --- */}
                <li className="nav-item dropdown d-none d-xl-block">
                  <button
                    className="nav-link dropdown-toggle d-flex align-items-center bg-transparent border-0"
                    id="userDropdown"
                    data-bs-toggle="dropdown"
                    aria-expanded="false"
                  >
                    <BiUserCircle className="me-2" />
                    {displayName}
                  </button>
                  <ul className="dropdown-menu dropdown-menu-end text-start">
                    {isSuperuser && (
                      <li>
                        <Link to="/admin/" className="dropdown-item" target="_blank" rel="noopener noreferrer" onClick={handleNavLinkClick}>
                          <BiTachometer className="me-2" />
                          {t("nav.admin")}
                        </Link>
                      </li>
                    )}
                    <li>
                      <Link to="/profile" className="dropdown-item" onClick={handleNavLinkClick}>
                        <i className="bi bi-person me-2"></i>
                        {t("nav.profile")}
                      </Link>
                    </li>
                    <li><hr className="dropdown-divider" /></li>
                    <li>
                      <button className="dropdown-item" onClick={handleLogout}>
                        <BiLogOut className="me-2" />
                        {t("nav.logout")}
                      </button>
                    </li>
                  </ul>
                </li>

                {/* --- МОБИЛКА: Плоский список --- */}
                {isSuperuser && (
                  <li className="nav-item d-xl-none w-100">
                    <Link to="/admin/" className="nav-link d-flex align-items-center justify-content-center" target="_blank" rel="noopener noreferrer" onClick={handleNavLinkClick}>
                      <BiTachometer className="me-2" size="1.2em" />
                      {t("nav.admin")}
                    </Link>
                  </li>
                )}
                
                {/* Профиль */}
                <li className="nav-item d-xl-none w-100">
                  <Link to="/profile" className="nav-link d-flex align-items-center justify-content-center" onClick={handleNavLinkClick}>
                    <BiUserCircle className="me-2" size="1.2em" />
                    {t("nav.profile")}
                  </Link>
                </li>

                
                {/* Выход */}
                <li className="nav-item d-xl-none w-100">
                  <button className="nav-link d-flex align-items-center justify-content-center w-100 bg-transparent border-0" onClick={handleLogout}>
                    <BiLogOut className="me-2" size="1.2em" />
                    {t("nav.logout")}
                  </button>
                </li>
              </>
            ) : (
              <>
                <li className="nav-item">
                  <NavLink to="/login" className={navLinkClass} title={t("nav.login")} onClick={handleNavLinkClick}>
                    <BiLogIn className="me-2" />
                    <span className="d-none d-xl-inline">{t("nav.login")}</span>
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink to="/register" className={navLinkClass} title={t("nav.register")} onClick={handleNavLinkClick}>
                    <BiUserPlus className="me-2" />
                    <span className="d-none d-xl-inline">{t("nav.register")}</span>
                  </NavLink>
                </li>
              </>
            )}
          </ul>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;