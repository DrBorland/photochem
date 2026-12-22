// frontend/src/components/AppliedFilterChips.js
// Чипы применённых фильтров с крестиком: снятие чипа сразу меняет выборку.
import { BiX } from "react-icons/bi";

const AppliedFilterChips = ({ chips = [], onRemove, removeLabel }) => {
  if (chips.length === 0) return null;

  return (
    <div className="d-flex flex-wrap gap-2">
      {chips.map((chip) => (
        <span
          key={`${chip.key}:${chip.value ?? "range"}`}
          className={`badge ${chip.className || "badge-soft"} d-inline-flex align-items-center gap-1`}
        >
          <span>{chip.label}</span>
          <button
            type="button"
            className="filter-chip-remove"
            aria-label={removeLabel}
            onClick={() => onRemove(chip.key, chip.value)}
          >
            <BiX />
          </button>
        </span>
      ))}
    </div>
  );
};

export default AppliedFilterChips;
