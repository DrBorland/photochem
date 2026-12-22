// frontend\src\utils\recipeUtils.test.js
import {
  getFormatOptions,
  FORMAT_LABEL_KEYS,
  openTimerWithFormat,
} from "./recipeUtils";
import i18n from "../i18n";

describe("getFormatOptions", () => {
  test("оставляет только форматы с заполненным временем", () => {
    const { formats } = getFormatOptions({
      time_135: "6:45",
      time_120: "",
      time_sheet: "   ",
    });

    expect(formats).toEqual([
      { key: "135", time: "6:45", labelKey: "recipes.formats.135" },
    ]);
  });

  test("помечает универсальный рецепт, когда времена совпадают", () => {
    const { isUniversal, hasAnyTime } = getFormatOptions({
      time_135: "6:45",
      time_120: "6:45",
      time_sheet: "6:45",
    });

    expect(hasAnyTime).toBe(true);
    expect(isUniversal).toBe(true);
  });

  test("разные времена — не универсальный рецепт", () => {
    const { isUniversal } = getFormatOptions({
      time_135: "9:00",
      time_120: "11:00",
      time_sheet: "9:00",
    });

    expect(isUniversal).toBe(false);
  });

  test("без времён возвращает пустой список", () => {
    const { formats, isUniversal, hasAnyTime } = getFormatOptions({});

    expect(formats).toEqual([]);
    expect(isUniversal).toBe(false);
    expect(hasAnyTime).toBe(false);
  });

  // Модалка выбора формата и карточка рецепта выводят подпись через t(labelKey):
  // ключи должны существовать в обоих словарях, иначе в интерфейсе появится
  // сырой ключ вместо названия формата.
  test.each(Object.entries(FORMAT_LABEL_KEYS))(
    "подпись формата %s переведена на RU и EN",
    (_formatKey, translationKey) => {
      expect(i18n.t(translationKey, { lng: "ru" })).not.toBe(translationKey);
      expect(i18n.t(translationKey, { lng: "en" })).not.toBe(translationKey);
    }
  );

  test("английские подписи форматов", () => {
    expect(i18n.t(FORMAT_LABEL_KEYS["135"], { lng: "en" })).toBe("35 mm");
    expect(i18n.t(FORMAT_LABEL_KEYS["120"], { lng: "en" })).toBe(
      "Medium format"
    );
    expect(i18n.t(FORMAT_LABEL_KEYS.sheet, { lng: "en" })).toBe("Sheet film");
  });
});

describe("openTimerWithFormat", () => {
  test("передаёт id рецепта и пресета для «Сохранить как…»", () => {
    const navigate = vi.fn();
    const recipe = {
      id: 7,
      name: "Tri-X + D-76",
      temp_c: 20,
      time_135: "6:45",
      timer_preset: {
        id: 42,
        process_type: "bw",
        auto_advance: true,
        advance_delay: 3,
        stages: [
          {
            key: "developer",
            name: "Проявитель",
            enabled: true,
            minutes: 6,
            seconds: 45,
            agitationType: "standard",
            agitation: { interval: 60, duration: 10 },
          },
        ],
      },
    };

    openTimerWithFormat(navigate, recipe, { key: "135", time: "8:00" });

    expect(navigate).toHaveBeenCalledWith(
      "/timer-setup",
      expect.objectContaining({
        state: expect.objectContaining({
          recipeName: "Tri-X + D-76",
          fromRecipeId: 7,
          presetId: 42,
          processType: "bw",
          autoAdvance: true,
          advanceDelay: 3,
        }),
      })
    );

    const { state } = navigate.mock.calls[0][1];
    expect(state.stages.find((stage) => stage.key === "developer")).toMatchObject(
      { minutes: 8, seconds: 0 }
    );
  });
});
