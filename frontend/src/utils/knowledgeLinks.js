// frontend/src/utils/knowledgeLinks.js
// Ссылки из каталога сканов и других разделов в базу знаний: имя подставляется
// в поиск нужного раздела, чтобы открыть уже отфильтрованный список.

const SECTION_PATHS = {
  camera: "/knowledge/cameras",
  lens: "/knowledge/lenses",
  developer: "/knowledge/developers",
  film: "/knowledge/films",
  lab: "/knowledge/labs",
};

export const knowledgeSectionPath = (kind) => SECTION_PATHS[kind] || null;

export const normalizeKnowledgeKey = (value) =>
  String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

export const knowledgeSearchLink = (kind, name) => {
  const base = knowledgeSectionPath(kind);
  if (!base) return null;
  const query = String(name || "").trim();
  if (!query) return base;
  return `${base}?${new URLSearchParams({ search: query }).toString()}`;
};

export const knowledgeDetailLink = (kind, id) =>
  id == null ? null : `${knowledgeSectionPath(kind) || ""}/${id}`;

export const knowledgeEditLink = (kind, id) =>
  id == null ? null : `${knowledgeSectionPath(kind) || ""}/edit/${id}`;

export const knowledgeNewLink = (kind, name) => {
  const base = knowledgeSectionPath(kind);
  if (!base) return null;
  const query = String(name || "").trim();
  return query
    ? `${base}/new?${new URLSearchParams({ name: query }).toString()}`
    : `${base}/new`;
};

export const splitLensNames = (value) =>
  String(value || "")
    .split(",")
    .map((lens) => lens.trim())
    .filter(Boolean);
