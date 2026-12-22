// frontend/src/utils/filterUrl.js
// Общий механизм «фильтры списка живут в адресе»: каталог сканов, плёнки,
// химия, техника. Так ссылкой можно поделиться, «назад» и возврат из формы
// открывают тот же отфильтрованный список.
//
// Значения фильтров в адресе называются так же, как поля формы; поиск в адресе —
// `search`, в применённых фильтрах — `searchTerm` (историческое имя, его
// используют запросы к API).

export const SEARCH_PARAM = "search";
export const SEARCH_KEY = "searchTerm";

// Пагинация тоже живёт в адресе: `/films?color_type=bw&page=2&per_page=50`.
// Значения по умолчанию в адрес не пишутся — ссылка остаётся короткой.
export const PAGE_PARAM = "page";
export const PER_PAGE_PARAM = "per_page";
export const DEFAULT_PER_PAGE = 20;

// Применённые фильтры из адреса: только непустые значения.
// Ключи из `multiKeys` читаются как массивы (`?film=HP5&film=Tri-X`),
// остальные — как одиночные строки (обратная совместимость).
export const filtersFromSearchParams = (
  searchParams,
  keys,
  multiKeys = []
) => {
  const filters = {};
  keys.forEach((key) => {
    if (multiKeys.includes(key)) {
      const values = searchParams.getAll(key).filter(Boolean);
      if (values.length) filters[key] = values;
      return;
    }
    const value = searchParams.get(key);
    if (value) filters[key] = value;
  });
  const search = searchParams.get(SEARCH_PARAM);
  if (search) filters[SEARCH_KEY] = search;
  return filters;
};

// Применённые фильтры → параметры адреса.
export const searchParamsFromFilters = (filters, keys, multiKeys = []) => {
  const params = new URLSearchParams();
  keys.forEach((key) => {
    if (multiKeys.includes(key)) {
      const raw = filters[key];
      const values = Array.isArray(raw) ? raw : [raw];
      values.filter(Boolean).forEach((value) => params.append(key, value));
    } else if (filters[key]) {
      params.set(key, filters[key]);
    }
  });
  // Поиск пишем без лишних пробелов; пустой — не пишем вовсе.
  const search = (filters[SEARCH_KEY] || "").trim();
  if (search) params.set(SEARCH_PARAM, search);
  return params;
};

// Адрес списка: `/films?format=135`.
export const listUrl = (pathname, search) => {
  const query = typeof search === "string" ? search : search?.toString();
  return query ? `${pathname}?${query}` : pathname;
};

// Адрес возврата из формы: список передаёт свою строку запроса в `state`.
export const urlFromListSearch = (pathname, listSearch) =>
  listSearch ? `${pathname}?${listSearch}` : pathname;

// Страница из адреса: мусор и «0» считаем первой.
export const readPage = (searchParams) => {
  const value = parseInt(searchParams.get(PAGE_PARAM) || "1", 10);
  return Number.isFinite(value) && value > 0 ? value : 1;
};

// Размер страницы из адреса: поддерживает `all`, иначе — число или дефолт.
export const readPerPage = (searchParams, fallback = DEFAULT_PER_PAGE) => {
  const raw = searchParams.get(PER_PAGE_PARAM);
  if (raw === "all") return "all";
  const value = parseInt(raw || "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

// Дописывает `per_page`, если он отличается от значения по умолчанию.
export const withPerPage = (params, perPage, fallback = DEFAULT_PER_PAGE) => {
  if (perPage !== fallback) params.set(PER_PAGE_PARAM, String(perPage));
  return params;
};
