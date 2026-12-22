// frontend/src/components/TagsInput/TagsInput.js
// Чипсы тегов в том же стиле, что объективы в форме скана.
import { useEffect, useRef, useState } from "react";
import { Typeahead } from "react-bootstrap-typeahead";
import "react-bootstrap-typeahead/css/Typeahead.css";

const splitTags = (value) => {
  const raw = Array.isArray(value) ? value : String(value || "").split(",");
  const result = [];
  const seen = new Set();
  raw.forEach((item) => {
    const label = String(item || "").trim().slice(0, 50);
    if (!label) return;
    const key = label.toLocaleLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(label);
  });
  return result;
};

const TagsInput = ({
  id = "tags-typeahead",
  value = "",
  onChange,
  placeholder,
  options = [],
}) => {
  const [selected, setSelected] = useState([]);
  const typeaheadRef = useRef(null);
  const pendingTextRef = useRef("");

  useEffect(() => {
    const labels = splitTags(value);
    setSelected((previous) => {
      const previousLabels = previous.map((item) => item.label);
      if (
        previousLabels.length === labels.length &&
        previousLabels.every((label, index) => label === labels[index])
      ) {
        return previous;
      }
      return labels.map((label) => ({ label }));
    });
  }, [value]);

  const emit = (items) => {
    const next = [];
    const seen = new Set();
    items.forEach((item) => {
      const label = String(item?.label ?? item ?? "").trim().slice(0, 50);
      if (!label) return;
      const key = label.toLocaleLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      next.push({ label });
    });
    setSelected(next);
    if (onChange) onChange(next.map((item) => item.label).join(", "));
  };

  const addLabels = (labels) => {
    const fresh = splitTags(labels);
    if (!fresh.length) return;
    emit([...selected, ...fresh.map((label) => ({ label }))]);
  };

  const clearAndFocus = () => {
    pendingTextRef.current = "";
    typeaheadRef.current?.clear();
    typeaheadRef.current?.focus();
  };

  const handleInputChange = (text) => {
    pendingTextRef.current = String(text || "");
    if (String(text).includes(",")) {
      addLabels(text);
      clearAndFocus();
      return "";
    }
    return text;
  };

  const handleKeyDown = (event) => {
    if (event.key !== "Enter") return;
    const text = (event.target.value || pendingTextRef.current).trim();
    if (!text) return;
    // Если открыт список подсказок, Enter выбирает подсказку штатно.
    if (options.length > 0 && typeaheadRef.current?.state?.showMenu) return;
    event.preventDefault();
    addLabels([text]);
    clearAndFocus();
  };

  const handleBlur = (event) => {
    const text = (event.target.value || pendingTextRef.current).trim();
    if (!text) return;
    addLabels([text]);
    clearAndFocus();
  };

  return (
    <div onKeyDown={handleKeyDown}>
      <Typeahead
        ref={typeaheadRef}
        id={id}
        multiple
        allowNew={options.length > 0}
        newSelectionPrefix=""
        options={options.map((option) => ({ label: option }))}
        selected={selected}
        onChange={emit}
        onInputChange={handleInputChange}
        placeholder={placeholder}
        labelKey="label"
        inputProps={{
          id,
          onBlur: handleBlur,
        }}
      />
    </div>
  );
};

export default TagsInput;
