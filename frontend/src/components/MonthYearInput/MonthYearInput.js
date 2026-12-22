// frontend/src/components/MonthYearInput.js
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../hooks/useLanguage";

// Нативные <input type="month"> подписывают месяцы по локали браузера/ОС, а не
// по языку интерфейса: при английском UI список оставался русским. Поэтому
// месяц и год выбираются двумя полями, а названия месяцев берём из Intl по
// текущей локали приложения.

const capitalize = (value) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : value;

const splitValue = (value) => {
  const raw = String(value || "").slice(0, 7);
  if (raw.length < 7) return { month: "", year: "" };
  const [year, month] = raw.split("-");
  return { month, year };
};

const buildValue = ({ month, year }) => {
  // Половина срока годности смысла не имеет: значение появляется, только
  // когда выбраны и месяц, и год.
  const rawYear = String(year || "");
  if (!month || rawYear.length !== 4) return "";
  return `${rawYear}-${month}`;
};

/**
 * Поле «месяц и год» (срок годности плёнки).
 *
 * @param {object} props
 * @param {string} props.value значение в формате 'YYYY-MM' (или '')
 * @param {(value: string) => void} props.onChange пустая строка, если месяц/год не заданы
 * @param {string} [props.name] префикс для id полей
 * @param {boolean} [props.isInvalid] подсветка ошибки
 */
const MonthYearInput = ({ value, onChange, name = "month", isInvalid }) => {
  const { t } = useTranslation();
  const { locale } = useLanguage();
  // Локальная копия нужна, чтобы можно было выбрать месяц и только потом
  // ввести год: наружу значение уходит, лишь когда готовы оба поля.
  const [parts, setParts] = useState(() => splitValue(value));
  const lastEmitted = useRef(value || "");

  useEffect(() => {
    // Внешнее значение изменилось (загрузка карточки, сброс фильтров) —
    // подхватываем его, не затирая то, что пользователь уже выбрал сам.
    if ((value || "") !== lastEmitted.current) {
      setParts(splitValue(value));
      lastEmitted.current = value || "";
    }
  }, [value]);

  const monthNames = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { month: "long" });
    return Array.from({ length: 12 }, (unused, index) =>
      capitalize(formatter.format(new Date(2024, index, 1)))
    );
  }, [locale]);

  const update = (patch) => {
    const next = { ...parts, ...patch };
    setParts(next);
    const full = buildValue(next);
    lastEmitted.current = full;
    onChange(full);
  };

  return (
    <div className="input-group">
      <select
        id={`${name}-month`}
        className={`form-select ${isInvalid ? "is-invalid" : ""}`}
        aria-label={t("films.form.monthPlaceholder")}
        value={parts.month}
        onChange={(event) => update({ month: event.target.value })}
      >
        <option value="">{t("films.form.monthPlaceholder")}</option>
        {monthNames.map((label, index) => {
          const monthValue = String(index + 1).padStart(2, "0");
          return (
            <option key={monthValue} value={monthValue}>
              {label}
            </option>
          );
        })}
      </select>
      <input
        id={`${name}-year`}
        type="number"
        className={`form-control ${isInvalid ? "is-invalid" : ""}`}
        aria-label={t("films.form.yearPlaceholder")}
        placeholder={t("films.form.yearPlaceholder")}
        min="1900"
        max="2100"
        step="1"
        value={parts.year}
        onChange={(event) => update({ year: event.target.value.slice(0, 4) })}
      />
    </div>
  );
};

export default MonthYearInput;
