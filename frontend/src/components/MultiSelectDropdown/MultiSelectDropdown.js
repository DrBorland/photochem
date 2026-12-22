// frontend/src/components/MultiSelectDropdown.js
// Мультивыбор для длинных списков (плёнка, камера, объектив): дропдаун с
// поиском и чекбоксами. Закрывается по клику вне и Escape.
import { useEffect, useMemo, useRef, useState } from "react";
import { BiChevronDown, BiSearch } from "react-icons/bi";

const MultiSelectDropdown = ({
  id,
  label,
  options = [],
  selected = [],
  onChange,
  allLabel,
  searchPlaceholder,
  clearLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleMouseDown = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    } else {
      setQuery("");
    }
  }, [open]);

  // Опции могут быть строками или парами {value, label}: «Химия» передаёт
  // типы с человекочитаемыми названиями, остальные фильтры — простые строки.
  const normalizedOptions = useMemo(
    () =>
      options.map((option) => {
        if (option && typeof option === "object") {
          return {
            value: String(option.value),
            label: String(option.label ?? option.value),
          };
        }
        return { value: String(option), label: String(option) };
      }),
    [options]
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return normalizedOptions;
    return normalizedOptions.filter((option) =>
      option.label.toLowerCase().includes(needle)
    );
  }, [normalizedOptions, query]);

  const toggle = (value) => {
    const next = selected.includes(value)
      ? selected.filter((item) => item !== value)
      : [...selected, value];
    onChange(next);
  };

  const labelForValue = (value) =>
    normalizedOptions.find((option) => option.value === value)?.label || value;

  const buttonText =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? labelForValue(selected[0])
        : `${label} (${selected.length})`;

  return (
    <div className="dropdown filter-multiselect" ref={wrapperRef}>
      <div className="form-label">
        {label}
        {selected.length > 0 ? ` (${selected.length})` : ""}
      </div>
      <button
        id={`${id}-button`}
        type="button"
        className="btn btn-outline-secondary w-100 d-flex justify-content-between align-items-center"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="text-truncate">{buttonText}</span>
        <BiChevronDown className="ms-2 flex-shrink-0" />
      </button>

      {open && (
        <div
          className="dropdown-menu show w-100 p-2 filter-multiselect-menu"
          role="listbox"
          aria-multiselectable="true"
        >
          <div className="input-group input-group-sm mb-2">
            <span className="input-group-text">
              <BiSearch />
            </span>
            <input
              ref={inputRef}
              type="text"
              className="form-control"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="filter-multiselect-options">
            {filtered.length === 0 ? (
              <div className="small text-muted px-2 py-1">—</div>
            ) : (
              filtered.map((option) => (
                <label
                  key={option.value}
                  className="dropdown-item d-flex align-items-center gap-2 rounded"
                >
                  <input
                    type="checkbox"
                    className="form-check-input m-0"
                    checked={selected.includes(option.value)}
                    onChange={() => toggle(option.value)}
                  />
                  <span className="text-truncate">{option.label}</span>
                </label>
              ))
            )}
          </div>
          {selected.length > 0 && clearLabel && (
            <div className="border-top mt-2 pt-2 text-end">
              <button
                type="button"
                className="filter-clear-btn"
                onClick={() => onChange([])}
              >
                {clearLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MultiSelectDropdown;
