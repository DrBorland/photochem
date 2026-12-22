// frontend/src/api/scanOptions.js
import api from "./api";
import { SCANS_API } from "../constants";

// Справочники для выбора камеры/объективов в скане. Ключ общий у каталога и
// формы записи: сервер отдаёт одни и те же значения, поэтому кэш один.
export const SCAN_OPTIONS_QUERY_KEY = ["scans", "options"];
export const SCAN_OPTIONS_STALE_TIME = 5 * 60 * 1000;

export const fetchScanOptions = async (signal) => {
  const [filmsRes, camerasRes, lensesRes] = await Promise.all([
    api.get(`${SCANS_API}films/`, { signal }),
    api.get(`${SCANS_API}cameras/`, { signal }),
    api.get(`${SCANS_API}lenses/`, { signal }),
  ]);

  return {
    films: filmsRes.data ?? [],
    cameras: camerasRes.data ?? [],
    lenses: lensesRes.data ?? [],
  };
};

export const scanOptionsQuery = {
  queryKey: SCAN_OPTIONS_QUERY_KEY,
  staleTime: SCAN_OPTIONS_STALE_TIME,
  queryFn: ({ signal }) => fetchScanOptions(signal),
};

// Значения фильтров каталога (сканы + черновики). Отдельный ключ от
// справочников формы: форма не тянет лишний запрос, а каталог не зависит
// от подсказок техники.
export const SCAN_FILTER_OPTIONS_QUERY_KEY = ["scans", "filterOptions"];

export const fetchScanFilterOptions = async (signal) => {
  const { data } = await api.get(`${SCANS_API}filter_options/`, { signal });
  return {
    films: data?.films ?? [],
    cameras: data?.cameras ?? [],
    lenses: data?.lenses ?? [],
    filmFormats: data?.film_formats ?? [],
    eiValues: data?.ei_values ?? [],
    hasUnsetFormat: data?.has_unset_format ?? false,
    hasUnsetEi: data?.has_unset_ei ?? false,
    catalogCount: data?.catalog_count,
  };
};

export const scanFilterOptionsQuery = {
  queryKey: SCAN_FILTER_OPTIONS_QUERY_KEY,
  staleTime: SCAN_OPTIONS_STALE_TIME,
  queryFn: ({ signal }) => fetchScanFilterOptions(signal),
};
