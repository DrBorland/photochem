// frontend/src/config/protectedSections.js
// Конфигурация "заглушек" для неавторизованных пользователей.
// Тексты живут в словаре (locales/<lang>/auth.json → guard.sections.*):
// здесь только ключ раздела, иконка и путь к справке.
// Более длинные префиксы приоритетнее (см. findSectionConfig).

const PROTECTED_SECTIONS = {
  "/recipes": { section: "recipes", icon: "book", helpPath: "/about" },
  "/devchart": { section: "recipes", icon: "book", helpPath: "/about" },
  "/films": { section: "films", icon: "film", helpPath: "/about" },
  "/chemicals": { section: "chemicals", icon: "flask", helpPath: "/about" },
  "/catalog": { section: "catalog", icon: "collection", helpPath: "/about" },
  "/knowledge": { section: "knowledge", icon: "book", helpPath: "/about" },
  "/profile": { section: "profile", icon: "user", helpPath: "/about" },
};

// Fallback — если ничего не нашли (не должно случаться, но на всякий случай)
const FALLBACK = { section: "fallback", icon: "user", helpPath: "/about" };

const buildConfig = (config, t) => ({
  title: t(`guard.sections.${config.section}.title`),
  shortTitle: t(`guard.sections.${config.section}.shortTitle`),
  description: t(`guard.sections.${config.section}.description`),
  features: t(`guard.sections.${config.section}.features`, {
    returnObjects: true,
  }),
  icon: config.icon,
  helpPath: config.helpPath,
});

// Находит конфиг по URL. t передаётся вызывающим компонентом,
// чтобы тексты пересчитывались при смене языка.
export const findSectionConfig = (pathname, t) => {
  const keys = Object.keys(PROTECTED_SECTIONS).sort(
    (a, b) => b.length - a.length
  );
  for (const key of keys) {
    if (pathname === key || pathname.startsWith(key + "/")) {
      return buildConfig(PROTECTED_SECTIONS[key], t);
    }
  }
  return buildConfig(FALLBACK, t);
};
