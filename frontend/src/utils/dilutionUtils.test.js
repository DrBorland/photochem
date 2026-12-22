// frontend\src\utils\dilutionUtils.test.js
import { formatDilution, normalizeDilution } from "./dilutionUtils";

describe("dilutionUtils", () => {
  test("принимает : и +, приводит к +", () => {
    expect(normalizeDilution("1:100")).toBe("1+100");
    expect(normalizeDilution("1 + 50")).toBe("1+50");
    expect(normalizeDilution("1:1:50")).toBe("1+1+50");
  });

  test("поддерживает 3+ компонента", () => {
    expect(normalizeDilution("1 + 1 + 50")).toBe("1+1+50");
    expect(normalizeDilution("1:2:100")).toBe("1+2+100");
  });

  test("не ломает stock и свободный текст", () => {
    expect(normalizeDilution("stock")).toBe("stock");
    expect(normalizeDilution("по инструкции")).toBe("по инструкции");
  });

  test("возвращает fallback для пустого значения", () => {
    expect(formatDilution("", "-")).toBe("-");
    expect(formatDilution(null, "-")).toBe("-");
  });
});