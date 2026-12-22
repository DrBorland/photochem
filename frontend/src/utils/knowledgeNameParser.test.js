// frontend/src/utils/knowledgeNameParser.test.js
import { describe, expect, test } from "vitest";
import {
  fillEmptyFields,
  parseCameraName,
  parseGearName,
  parseLensName,
} from "./knowledgeNameParser";

describe("parseLensName", () => {
  test("распознаёт «Nikkor 85 1.8» (фокусное и диафрагма без единиц)", () => {
    expect(parseLensName("Nikkor 85 1.8")).toEqual({
      focal_min: 85,
      focal_max: 85,
      aperture_max: 1.8,
      lens_type: "prime",
    });
  });

  test("распознаёт «Nikon Nikkor 85mm f/1.8»", () => {
    expect(parseLensName("Nikon Nikkor 85mm f/1.8")).toEqual({
      focal_min: 85,
      focal_max: 85,
      aperture_max: 1.8,
      lens_type: "prime",
    });
  });

  test("не принимает индекс модели за фокусное («Helios 44-2 58mm f/2»)", () => {
    expect(parseLensName("Helios 44-2 58mm f/2")).toEqual({
      focal_min: 58,
      focal_max: 58,
      aperture_max: 2,
      lens_type: "prime",
    });
  });

  test("понимает форму «фокусное/диафрагма» («Юпитер-37А 135/3.5»)", () => {
    expect(parseLensName("Юпитер-37А 135/3.5")).toEqual({
      focal_min: 135,
      focal_max: 135,
      aperture_max: 3.5,
      lens_type: "prime",
    });
  });

  test("понимает зум с диапазоном диафрагм", () => {
    expect(parseLensName("Canon FD 28-70mm 3.5-4.5")).toEqual({
      focal_min: 28,
      focal_max: 70,
      aperture_min: 3.5,
      aperture_max: 4.5,
      lens_type: "zoom",
    });
  });

  test("понимает диапазон после f/ («Nikkor 28-105mm f/3.5-4.5»)", () => {
    expect(parseLensName("Nikkor 28-105mm f/3.5-4.5")).toEqual({
      focal_min: 28,
      focal_max: 105,
      aperture_min: 3.5,
      aperture_max: 4.5,
      lens_type: "zoom",
    });
  });

  // Регрессия: «f/3.3-4.5» раньше давало только 3.3 (первое число), и оно
  // попадало в «до», а «от» оставалось пустым.
  test("диапазон с пробелом в единицах и суффиксом в скобках", () => {
    expect(parseLensName("Nikkor 35-70 mm f/3.3-4.5 (MKII)")).toEqual({
      focal_min: 35,
      focal_max: 70,
      aperture_min: 3.3,
      aperture_max: 4.5,
      lens_type: "zoom",
    });
  });

  test("понимает зум без единиц («Nikkor 24-70 2.8»)", () => {
    expect(parseLensName("Nikkor 24-70 2.8")).toEqual({
      focal_min: 24,
      focal_max: 70,
      aperture_max: 2.8,
      lens_type: "zoom",
    });
  });

  test("запятая как десятичный разделитель", () => {
    expect(parseLensName("Nikkor 85 1,8")).toMatchObject({
      focal_min: 85,
      aperture_max: 1.8,
    });
  });

  test("ничего не выдумывает, если чисел нет или они неоднозначны", () => {
    expect(parseLensName("Helios 44-2")).toEqual({});
    expect(parseLensName("Nikkor")).toEqual({});
    expect(parseLensName("")).toEqual({});
  });
});

describe("parseCameraName", () => {
  test("бренд — первое слово названия", () => {
    expect(parseCameraName("Nikon FM2")).toEqual({ brand: "Nikon" });
    expect(parseCameraName("Зенит 12")).toEqual({ brand: "Зенит" });
    expect(parseCameraName("ЛОМО Компакт Автомат")).toEqual({ brand: "ЛОМО" });
  });

  test("однословное название бренда не даёт", () => {
    expect(parseCameraName("Москва-5")).toEqual({});
    expect(parseCameraName("Smena")).toEqual({});
  });
});

describe("parseGearName", () => {
  test("выбирает правила по типу техники", () => {
    expect(parseGearName("camera", "Nikon FM2")).toEqual({ brand: "Nikon" });
    expect(parseGearName("lens", "Nikkor 85 1.8")).toMatchObject({
      focal_min: 85,
    });
  });
});

describe("fillEmptyFields", () => {
  test("заполняет только пустые поля и не затирает введённое", () => {
    const form = {
      brand: "Nikon",
      focal_min: "",
      focal_max: null,
      aperture_max: undefined,
      lens_type: "",
    };
    const { next, changed } = fillEmptyFields(form, {
      brand: "Nikon",
      focal_min: 85,
      focal_max: 85,
      aperture_max: 1.8,
      lens_type: "prime",
    });

    expect(next).toEqual({
      brand: "Nikon",
      focal_min: "85",
      focal_max: "85",
      aperture_max: "1.8",
      lens_type: "prime",
    });
    expect(changed).toEqual([
      "focal_min",
      "focal_max",
      "aperture_max",
      "lens_type",
    ]);
  });

  test("не трогает непустые значения и игнорирует пустой разбор", () => {
    const form = { focal_min: "50", aperture_max: "2" };
    const { next, changed } = fillEmptyFields(form, {});

    expect(next).toEqual(form);
    expect(changed).toEqual([]);
  });

  // Кнопка «Заполнить поля из названия» работает с overwrite: пользователь
  // мог поменять название, и старое значение уже неактуально.
  test("overwrite переписывает уже заполненные поля", () => {
    const form = {
      focal_min: "50",
      focal_max: "50",
      aperture_max: "2",
      lens_type: "prime",
    };
    const { next, changed } = fillEmptyFields(
      form,
      { focal_min: 28, focal_max: 105, aperture_max: 4.5, lens_type: "zoom" },
      { overwrite: true }
    );

    expect(next).toEqual({
      focal_min: "28",
      focal_max: "105",
      aperture_max: "4.5",
      lens_type: "zoom",
    });
    expect(changed).toEqual([
      "focal_min",
      "focal_max",
      "aperture_max",
      "lens_type",
    ]);
  });

  test("overwrite не трогает поля, которых нет в разборе", () => {
    const form = { brand: "Nikon", focal_min: "50" };

    const { next, changed } = fillEmptyFields(
      form,
      { focal_min: 50 },
      { overwrite: true }
    );

    // Значение то же — переписывать нечего, бренд не затронут.
    expect(next).toEqual(form);
    expect(changed).toEqual([]);
  });
});
