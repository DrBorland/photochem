// frontend/src/components/MultiSelectPills.js
// Мультивыбор для коротких списков (формат, EI): чекбоксы-пилюли на btn-check.
import { Fragment } from "react";

const MultiSelectPills = ({
  id,
  label,
  options,
  selected = [],
  onChange,
  clearLabel,
}) => {
  const selectedSet = new Set(selected);

  const toggle = (value) => {
    const next = selectedSet.has(value)
      ? selected.filter((item) => item !== value)
      : [...selected, value];
    onChange(next);
  };

  return (
    <fieldset className="filter-group border-0 p-0 m-0">
      <legend className="form-label d-flex align-items-center gap-2 mb-2">
        <span>
          {label}
          {selected.length > 0 ? ` (${selected.length})` : ""}
        </span>
        {selected.length > 0 && clearLabel && (
          <button
            type="button"
            className="filter-clear-btn"
            onClick={() => onChange([])}
          >
            {clearLabel}
          </button>
        )}
      </legend>
      <div className="d-flex flex-wrap gap-1 filter-pill-row">
        {options.map(({ value, label: optionLabel }) => {
          const inputId = `${id}-${value}`;
          return (
            <Fragment key={value}>
              <input
                type="checkbox"
                className="btn-check"
                id={inputId}
                checked={selectedSet.has(value)}
                onChange={() => toggle(value)}
                autoComplete="off"
              />
              <label
                className="btn btn-outline-secondary btn-sm filter-pill"
                htmlFor={inputId}
              >
                {optionLabel}
              </label>
            </Fragment>
          );
        })}
      </div>
    </fieldset>
  );
};

export default MultiSelectPills;
