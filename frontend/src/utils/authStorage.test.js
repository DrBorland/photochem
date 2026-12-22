// frontend/src/utils/authStorage.test.js
import { describe, test, expect, beforeEach } from "vitest";
import {
  AUTH_TOKEN_STORAGE_KEY,
  getStoredAuthTokens,
  hasStoredAuth,
} from "./authStorage";
import {
  clearPendingLanguage,
  getPendingLanguage,
  setPendingLanguage,
} from "./languageSync";

describe("authStorage / languageSync", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test("токен читается из единого ключа", () => {
    expect(hasStoredAuth()).toBe(false);

    const tokens = { access: "access", refresh: "refresh" };
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, JSON.stringify(tokens));

    expect(getStoredAuthTokens()).toEqual(tokens);
    expect(hasStoredAuth()).toBe(true);
  });

  test("несохранённый язык хранится только из списка поддерживаемых", () => {
    expect(getPendingLanguage()).toBeNull();

    setPendingLanguage("es");
    expect(getPendingLanguage()).toBeNull();

    setPendingLanguage("en");
    expect(getPendingLanguage()).toBe("en");

    clearPendingLanguage();
    expect(getPendingLanguage()).toBeNull();
  });
});
