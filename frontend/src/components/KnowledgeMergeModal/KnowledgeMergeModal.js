// frontend/src/components/KnowledgeMergeModal/KnowledgeMergeModal.js
// Ручное слияние двух строк базы знаний: пользователь выбирает строку-цель
// из списка. Нужно, когда названия не вложены друг в друга («Nikkor 85 1.8»
// и «Nikon 85/1.8») и автоматическая подсказка их не ловит.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BiCheck, BiX } from "react-icons/bi";

const KnowledgeMergeModal = ({
  isOpen,
  source,
  rows = [],
  isSaving = false,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const [targetKey, setTargetKey] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (isOpen) {
      setTargetKey("");
      setFilter("");
    }
  }, [isOpen, source]);

  const candidates = useMemo(() => {
    if (!source) return [];
    const query = filter.trim().toLowerCase();
    return rows.filter((row) => {
      if (row.name_key === source.name_key) return false;
      return !query || row.name.toLowerCase().includes(query);
    });
  }, [rows, source, filter]);

  const target = candidates.find((row) => row.name_key === targetKey) || null;

  if (!isOpen || !source) return null;

  return (
    <div
      className="modal show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">{t("knowledge.merge.title")}</h5>
            <button
              type="button"
              className="btn-close"
              onClick={onClose}
              aria-label={t("actions.cancel")}
            ></button>
          </div>
          <div className="modal-body">
            <p>{t("knowledge.merge.intro", { source: source.name })}</p>

            <input
              type="search"
              className="form-control mb-2"
              placeholder={t("knowledge.merge.searchPlaceholder")}
              aria-label={t("knowledge.merge.searchPlaceholder")}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />

            <label className="form-label" htmlFor="mergeTargetSelect">
              {t("knowledge.merge.targetLabel")}
            </label>
            <select
              id="mergeTargetSelect"
              className="form-select"
              size={Math.min(Math.max(candidates.length, 2), 8)}
              value={targetKey}
              onChange={(event) => setTargetKey(event.target.value)}
            >
              {candidates.map((row) => (
                <option key={row.name_key} value={row.name_key}>
                  {row.name}
                </option>
              ))}
            </select>

            {candidates.length === 0 && (
              <div className="form-text">{t("knowledge.merge.noTargets")}</div>
            )}

            {target && (
              <div className="alert alert-warning small mt-3 mb-0">
                <div>
                  {t("knowledge.merge.warning", {
                    source: source.name,
                    target: target.name,
                  })}
                </div>
                <div className="mt-1">{t("knowledge.merge.cardHint")}</div>
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isSaving}
            >
              <BiX className="me-1" /> {t("actions.cancel")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!target || isSaving}
              onClick={() => onConfirm(target)}
            >
              <BiCheck className="me-1" /> {t("knowledge.merge.confirm")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default KnowledgeMergeModal;
