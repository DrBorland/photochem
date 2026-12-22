// frontend/src/config/navigation.js
// Единый конфиг навигации: на десктопе группы рендерятся выпадающими
// списками, на мобильных — сворачиваемыми секциями.
import {
  BiBook,
  BiBuilding,
  BiCalculator,
  BiCamera,
  BiCollection,
  BiFilm,
  BiInfoCircle,
  BiLibrary,
  BiSolidFlask,
  BiStopwatch,
} from "react-icons/bi";

export const NAV_ITEMS = [
  {
    key: "recipes",
    to: "/devchart",
    icon: BiBook,
    labelKey: "nav.recipes",
    activePrefixes: ["/devchart", "/recipes"],
  },
  {
    key: "catalog",
    to: "/catalog",
    icon: BiCollection,
    labelKey: "nav.catalog",
    activePrefixes: ["/catalog"],
  },
  {
    key: "materials",
    icon: BiFilm,
    labelKey: "nav.materials",
    activePrefixes: ["/films", "/chemicals"],
    items: [
      {
        key: "films",
        to: "/films",
        icon: BiFilm,
        labelKey: "nav.films",
        activePrefixes: ["/films"],
      },
      {
        key: "chemicals",
        to: "/chemicals",
        icon: BiSolidFlask,
        labelKey: "nav.chemicals",
        activePrefixes: ["/chemicals"],
      },
    ],
  },
  {
    key: "knowledge",
    icon: BiLibrary,
    labelKey: "nav.knowledge",
    activePrefixes: ["/knowledge"],
    items: [
      {
        key: "cameras",
        to: "/knowledge/cameras",
        icon: BiCamera,
        labelKey: "nav.cameras",
        activePrefixes: ["/knowledge/cameras"],
      },
      {
        key: "lenses",
        to: "/knowledge/lenses",
        icon: BiCamera,
        labelKey: "nav.lenses",
        activePrefixes: ["/knowledge/lenses"],
      },
      {
        key: "developers",
        to: "/knowledge/developers",
        icon: BiSolidFlask,
        labelKey: "nav.developers",
        activePrefixes: ["/knowledge/developers"],
      },
      {
        key: "films",
        to: "/knowledge/films",
        icon: BiFilm,
        labelKey: "nav.knowledgeFilms",
        activePrefixes: ["/knowledge/films"],
      },
      {
        key: "labs",
        to: "/knowledge/labs",
        icon: BiBuilding,
        labelKey: "nav.labs",
        activePrefixes: ["/knowledge/labs"],
      },
    ],
  },
  {
    key: "timer",
    to: "/timer-setup",
    icon: BiStopwatch,
    labelKey: "nav.timer",
    activePrefixes: ["/timer-setup", "/timer"],
  },
  {
    key: "calculators",
    icon: BiCalculator,
    labelKey: "nav.calculators",
    activePrefixes: ["/calc"],
    items: [
      {
        key: "development",
        to: "/calc/development",
        labelKey: "calculators.tabs.developmentTime",
        activePrefixes: ["/calc/development"],
      },
      {
        key: "volume",
        to: "/calc/volume",
        labelKey: "calculators.tabs.volume",
        activePrefixes: ["/calc/volume"],
      },
      {
        key: "temperature",
        to: "/calc/temperature",
        labelKey: "calculators.tabs.temperature",
        activePrefixes: ["/calc/temperature"],
      },
      {
        key: "exposure",
        to: "/calc/exposure",
        labelKey: "calculators.tabs.exposure",
        activePrefixes: ["/calc/exposure"],
      },
      {
        key: "pushPull",
        to: "/calc/pushPull",
        labelKey: "calculators.tabs.pushPull",
        activePrefixes: ["/calc/pushPull"],
      },
    ],
  },
  {
    key: "about",
    to: "/about",
    icon: BiInfoCircle,
    labelKey: "nav.about",
    activePrefixes: ["/about"],
  },
];

export const isNavItemActive = (pathname, item) => {
  const prefixes = item.activePrefixes || [item.to];
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
};

export const isNavGroupActive = (pathname, item) =>
  isNavItemActive(pathname, item) ||
  Boolean(item.items?.some((child) => isNavItemActive(pathname, child)));
