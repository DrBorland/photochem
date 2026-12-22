// frontend/src/components/importHeaders.test.js
import { describe, expect, test } from "vitest";
import { COLUMN_MAP as films } from "./ImportFilmsModal";
import { COLUMN_MAP as chemicals } from "../ImportChemicalsModal";
import { COLUMN_MAP as recipes } from "../ImportRecipesModal";
import { COLUMN_MAP as scans } from "../ImportScansModal";
import {
  CAMERA_COLUMN_MAP as knowledgeCameras,
  DEVELOPER_COLUMN_MAP as knowledgeDevelopers,
  FILM_COLUMN_MAP as knowledgeFilms,
  LENS_COLUMN_MAP as knowledgeLenses,
} from "../ImportKnowledgeModal";

// Английские заголовки должны совпадать с тем, что отдаёт xlsx_service
// при активном en; старые русские заголовки остаются для обратной совместимости.
describe("Excel column aliases", () => {
  test("films", () => {
    expect(films.Name).toBe("name");
    expect(films.Format).toBe("format");
    expect(films.Frames).toBe("frames");
    expect(films["Film type"]).toBe("film_type");
    expect(films["Color type"]).toBe("color_type");
    expect(films["Expiry date"]).toBe("expiry_date");
  });

  test("chemicals", () => {
    expect(chemicals["Chemical type"]).toBe("chemical_type");
    expect(chemicals["Accounting type"]).toBe("accounting_type");
    expect(chemicals["Manufacturer recommendation"]).toBe(
      "manufacturer_recommendation"
    );
    expect(chemicals["Working solution"]).toBe("is_working_solution");
  });

  test("recipes", () => {
    expect(recipes.Film).toBe("film_name");
    expect(recipes.Developer).toBe("developer_name");
    expect(recipes["Process type"]).toBe("process_type");
    expect(recipes["Stages (do not edit)"]).toBe("stages_json");
  });

  test("scans", () => {
    expect(scans.Date).toBe("scan_date");
    expect(scans["Film format"]).toBe("film_format");
    expect(scans.Frames).toBe("frames");
    expect(scans["Development type"]).toBe("development_type");
    expect(scans["Time (MM:SS)"]).toBe("development_time");
    expect(scans["Lab name"]).toBe("lab_name");
  });

  // База знаний: заголовки совпадают с knowledge/xlsx_service.py.
  test("knowledge cameras", () => {
    expect(knowledgeCameras.Name).toBe("name");
    expect(knowledgeCameras.Format).toBe("format");
    expect(knowledgeCameras.Years).toBe("years");
    expect(knowledgeCameras["Year from"]).toBeUndefined();
  });

  test("knowledge lenses", () => {
    expect(knowledgeLenses.Years).toBe("years");
    expect(knowledgeLenses["Lens type"]).toBe("lens_type");
    expect(knowledgeLenses["Focal min (mm)"]).toBe("focal_min");
    expect(knowledgeLenses["Aperture from"]).toBe("aperture_min");
    expect(knowledgeLenses["Max aperture"]).toBe("aperture_max");
  });

  test("knowledge developers", () => {
    expect(knowledgeDevelopers.Name).toBe("name");
    expect(knowledgeDevelopers.Rating).toBe("rating");
    expect(knowledgeDevelopers.Tags).toBe("tags");
    expect(knowledgeDevelopers.Notes).toBe("notes");
  });

  test("knowledge films", () => {
    expect(knowledgeFilms.Name).toBe("name");
    expect(knowledgeFilms.ISO).toBe("iso");
    expect(knowledgeFilms["Color type"]).toBe("color_type");
    expect(knowledgeFilms["Film type"]).toBe("film_type");
    expect(knowledgeFilms.Rating).toBe("rating");
    expect(knowledgeFilms.Tags).toBe("tags");
    expect(knowledgeFilms.Notes).toBe("notes");
  });
});
