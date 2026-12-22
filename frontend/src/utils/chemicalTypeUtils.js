/**
 * Название типа химиката на языке интерфейса.
 * В БД `name` — русское название, `name_en` — необязательное английское.
 */
export const getChemicalTypeName = (type, language) => {
  if (!type) return "";
  if (language === "en" && type.name_en) return type.name_en;
  return type.name;
};
