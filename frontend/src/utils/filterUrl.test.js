// frontend/src/utils/filterUrl.test.js
import { describe, expect, test } from "vitest";

import {
  filtersFromSearchParams,
  listUrl,
  searchParamsFromFilters,
  urlFromListSearch,
} from "./filterUrl";

const KEYS = ["format", "color_type"];

describe("filterUrl", () => {
  test("читает фильтры из адреса, поиск — как searchTerm", () => {
    const params = new URLSearchParams(
      "format=135&color_type=bw&search=HP5&unknown=1"
    );

    expect(filtersFromSearchParams(params, KEYS)).toEqual({
      format: "135",
      color_type: "bw",
      searchTerm: "HP5",
    });
  });

  test("пишет только заполненные фильтры, поиск — в search", () => {
    const params = searchParamsFromFilters(
      { format: "120", color_type: "", searchTerm: "  " , extra: "x" },
      KEYS
    );

    expect(params.toString()).toBe("format=120");
  });

  test("туда-обратно сохраняет состав фильтров", () => {
    const filters = { format: "135", color_type: "color", searchTerm: "Portra" };
    const params = searchParamsFromFilters(filters, KEYS);

    expect(filtersFromSearchParams(params, KEYS)).toEqual(filters);
  });

  test("мульти-ключи читаются и пишутся повторяющимися параметрами", () => {
    const keys = ["film", "format", "camera"];
    const multiKeys = ["film", "format"];
    const filters = {
      film: ["HP5", "Tri-X"],
      format: ["135", "120"],
      camera: "Nikon FM2",
      searchTerm: "Park",
    };

    const params = searchParamsFromFilters(filters, keys, multiKeys);

    expect(params.getAll("film")).toEqual(["HP5", "Tri-X"]);
    expect(params.getAll("format")).toEqual(["135", "120"]);
    expect(params.get("camera")).toBe("Nikon FM2");
    expect(params.get("search")).toBe("Park");
    expect(filtersFromSearchParams(params, keys, multiKeys)).toEqual(filters);
  });

  test("пустые мульти-значения не попадают в адрес", () => {
    const params = searchParamsFromFilters(
      { film: ["HP5", ""], format: [] },
      ["film", "format"],
      ["film", "format"]
    );

    expect(params.toString()).toBe("film=HP5");
    expect(
      filtersFromSearchParams(params, ["film", "format"], ["film", "format"])
    ).toEqual({ film: ["HP5"] });
  });

  test("listUrl добавляет ? только когда есть запрос", () => {
    expect(listUrl("/films")).toBe("/films");
    expect(listUrl("/films", "")).toBe("/films");
    expect(listUrl("/films", "format=135")).toBe("/films?format=135");
    expect(listUrl("/films", new URLSearchParams("format=135"))).toBe(
      "/films?format=135"
    );
  });

  test("urlFromListSearch собирает адрес возврата из формы", () => {
    expect(urlFromListSearch("/chemicals")).toBe("/chemicals");
    expect(urlFromListSearch("/chemicals", "state=liquid")).toBe(
      "/chemicals?state=liquid"
    );
  });
});
