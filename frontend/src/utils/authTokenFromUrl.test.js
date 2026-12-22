// frontend/src/utils/authTokenFromUrl.test.js
import { describe, expect, test } from "vitest";
import { readTokenFromUrl } from "./authTokenFromUrl";

describe("readTokenFromUrl", () => {
  test("берёт токен из hash-фрагмента", () => {
    expect(readTokenFromUrl({ hash: "#token=abc-123", search: "" })).toBe(
      "abc-123"
    );
  });

  test("понимает запасной ?token= для отладки", () => {
    expect(readTokenFromUrl({ hash: "", search: "?token=xyz_789" })).toBe(
      "xyz_789"
    );
  });

  test("hash приоритетнее query", () => {
    const location = { hash: "#token=from-hash", search: "?token=from-query" };
    expect(readTokenFromUrl(location)).toBe("from-hash");
  });

  test("возвращает пустую строку, если токена нет", () => {
    expect(readTokenFromUrl({ hash: "", search: "" })).toBe("");
    expect(readTokenFromUrl({ hash: "#something=else" })).toBe("");
  });

  test("не падает без location", () => {
    expect(readTokenFromUrl(undefined)).toBe("");
    expect(readTokenFromUrl({})).toBe("");
  });

  test("обрезает пробелы вокруг токена", () => {
    expect(readTokenFromUrl({ hash: "#token=%20abc%20" })).toBe("abc");
  });
});
