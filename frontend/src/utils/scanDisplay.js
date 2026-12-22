// frontend/src/utils/scanDisplay.js
// Общие подписи полей записи/черновика: каталог, строка и карточка черновика
// показывают одни и те же значения, поэтому форматирование живёт здесь.
import { formatDuration } from "./timeUtils";
import { formatDilution } from "./dilutionUtils";

export const developmentTypeText = (item, t) =>
  item?.development_type === "lab"
    ? t("scans.catalog.filters.lab")
    : t("scans.catalog.filters.home");

export const eiText = (item) => (item?.ei ? `EI ${item.ei}` : "");

export const developerLabParts = (item) => {
  if (item?.development_type !== "home") {
    return { developer: "", dilution: "", labName: item?.lab_name || "—" };
  }
  const developer = (item?.developer || "").trim();
  const dilution = item?.dilution
    ? `(${formatDilution(item.dilution, item.dilution)})`
    : "";
  return { developer, dilution, labName: "" };
};

export const developerLabText = (item) => {
  const { developer, dilution, labName } = developerLabParts(item);
  if (developer || dilution) {
    return `${developer} ${dilution}`.trim();
  }
  return labName || "—";
};

export const developmentTimeText = (item) =>
  item?.development_type === "home" && item?.development_time != null
    ? formatDuration(item.development_time, "—")
    : "—";
