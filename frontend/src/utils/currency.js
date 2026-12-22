// frontend/src/utils/currency.js
// Валюта — только отображение: суммы в БД хранятся числами.
export const DEFAULT_CURRENCY = "RUB";

export const CURRENCY_OPTIONS = ["RUB", "USD", "EUR"];

export const normalizeCurrency = (currency) =>
  CURRENCY_OPTIONS.includes(currency) ? currency : DEFAULT_CURRENCY;

export const formatCurrency = (
  value,
  currency = DEFAULT_CURRENCY,
  locale = undefined,
  digits = 2
) => {
  const code = normalizeCurrency(currency);
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "symbol",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${amount.toFixed(digits)} ${code}`;
  }
};
