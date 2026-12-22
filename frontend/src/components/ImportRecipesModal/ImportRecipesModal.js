// frontend\src\components\ImportRecipesModal.js
import { useState, useRef, useCallback } from "react";
import {
  BiUpload,
  BiX,
  BiCheck,
  BiDownload,
  BiError,
  BiErrorCircle,
  BiInfoCircle,
  BiChevronLeft,
} from "react-icons/bi";
import { toast } from "react-toastify";
import { Trans, useTranslation } from "react-i18next";

import api from "../../api/api";

// English column names from export/templates. The service "Stages (do not edit)"
// column is present only in export files.
export const COLUMN_MAP = {
  Name: "name",
  Film: "film_name",
  Developer: "developer_name",
  Dilution: "dilution",
  ISO: "iso",
  "Process type": "process_type",
  "Time 135": "time_135",
  "Time 120": "time_120",
  "Time sheet": "time_sheet",
  Temperature: "temp_c",
  Notes: "notes",
  "Stages (do not edit)": "stages_json",
};

// name — опционально (генерируется на бэке), остальные обязательны.
const REQUIRED_FIELDS = ["film_name", "developer_name", "process_type"];
const REQUIRED_LABELS = {
  film_name: "Плёнка",
  developer_name: "Проявитель",
  process_type: "Тип процесса",
};

// xlsx (≈860 КБ) грузим только в момент разбора файла, а не вместе с бандлом.
const parseWorkbook = async (buffer) => {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const raw = XLSX.utils.sheet_to_json(sheet, { defval: "" });

  return raw
    .map((row) => {
      const normalized = {};
      Object.entries(row).forEach(([key, value]) => {
        const targetKey = COLUMN_MAP[String(key).trim()];
        if (targetKey) {
          normalized[targetKey] = value === "" ? null : value;
        }
      });
      return normalized;
    })
    .filter((row) =>
      Object.values(row).some((v) => v !== null && v !== undefined)
    );
};

const ImportRecipesModal = ({ isOpen, onClose, onSuccess }) => {
  const { t } = useTranslation();
  const [step, setStep] = useState("upload");
  const [mode, setMode] = useState("append");
  const [fileName, setFileName] = useState("");
  const [parsedRows, setParsedRows] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [dryRunResult, setDryRunResult] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [parseErrors, setParseErrors] = useState([]);
  const fileInputRef = useRef(null);

  const resetState = useCallback(() => {
    setStep("upload");
    setMode("append");
    setFileName("");
    setParsedRows([]);
    setDryRunResult(null);
    setImportResult(null);
    setConfirmReplace(false);
    setParseErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleClose = () => {
    if (isProcessing) return;
    resetState();
    onClose();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setParseErrors([]);
    setIsProcessing(true);
    try {
      const buffer = await file.arrayBuffer();
      const rows = await parseWorkbook(buffer);

      if (rows.length === 0) {
        toast.error(t("importModal.common.emptyFile"));
        setFileName("");
        return;
      }

      // Локальная проверка обязательных полей
      const errors = [];
      rows.forEach((row, idx) => {
        const missing = REQUIRED_FIELDS.filter((f) => !row[f]);
        if (missing.length) {
          errors.push({
            row: idx + 1,
            message: t("importModal.common.missingFields", {
              fields: missing.map((f) => REQUIRED_LABELS[f]).join(", "),
            }),
          });
        }
      });
      setParseErrors(errors);
      setParsedRows(rows);

      await runDryRun(rows, mode);
    } catch (err) {
      console.error("Ошибка парсинга XLSX:", err);
      toast.error(t("importModal.common.readFailedCorrupt"));
      setFileName("");
    } finally {
      setIsProcessing(false);
    }
  };

  const runDryRun = async (rows, currentMode) => {
    try {
      const { data } = await api.post("/recipes/import_excel/", {
        recipes: rows,
        mode: currentMode,
        dry_run: true,
      });
      setDryRunResult(data);
      setStep("preview");
    } catch (err) {
      console.error("Ошибка dry-run импорта:", err);
      const msg = err.response?.data?.error || t("importModal.common.validationFailed");
      toast.error(msg);
      setFileName("");
    }
  };

  const handleModeChange = (newMode) => {
    setMode(newMode);
    setConfirmReplace(false);
    if (parsedRows.length > 0) {
      setIsProcessing(true);
      runDryRun(parsedRows, newMode).finally(() => setIsProcessing(false));
    }
  };

  const handleConfirmImport = async () => {
    setIsProcessing(true);
    try {
      const { data } = await api.post("/recipes/import_excel/", {
        recipes: parsedRows,
        mode,
        dry_run: false,
      });
      setImportResult(data);
      setStep("result");
      if (data.created > 0) {
        toast.success(
          t("importModal.recipes.imported", { count: data.created })
        );
      } else {
        toast.info(t("importModal.recipes.nothingNewToast"));
      }
      if (onSuccess) onSuccess();
    } catch (err) {
      console.error("Ошибка импорта:", err);
      toast.error(err.response?.data?.error || t("importModal.common.importFailed"));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadTemplate = () => {
    api
      .get("/recipes/import_template/", { responseType: "blob" })
      .then((res) => {
        const url = window.URL.createObjectURL(new Blob([res.data]));
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", "photochem_recipes_template.xlsx");
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
        toast.success(t("importModal.common.templateDownloaded"));
      })
      .catch((err) => {
        console.error("Ошибка скачивания шаблона:", err);
        toast.error(t("importModal.common.templateFailed"));
      });
  };

  if (!isOpen) return null;

  const renderStagesSummary = (result) => {
    if (!result) return null;
    const { custom_stages, generated_stages, no_timer_preset } = result;
    const total = (custom_stages || 0) + (generated_stages || 0) + (no_timer_preset || 0);
    if (total === 0) return null;
    return (
      <div className="border rounded p-2 mb-3 small">
        <div className="fw-semibold mb-1">
          {t("importModal.recipes.stagesTitle")}
        </div>
        {(custom_stages || 0) > 0 && (
          <div>
            {t("importModal.recipes.stagesCustom")}{" "}
            <strong>{custom_stages}</strong>
          </div>
        )}
        {(generated_stages || 0) > 0 && (
          <div>
            {t("importModal.recipes.stagesGenerated")}{" "}
            <strong>{generated_stages}</strong>
          </div>
        )}
        {(no_timer_preset || 0) > 0 && (
          <div className="text-muted">
            {t("importModal.recipes.stagesNone")}{" "}
            <strong>{no_timer_preset}</strong>
          </div>
        )}
      </div>
    );
  };

  const renderUploadStep = () => (
    <>
      <div className="modal-body">
        <div className="alert alert-info d-flex align-items-start mb-3 small">
          <BiInfoCircle className="me-2 mt-1 flex-shrink-0" />
          <div>
            {t("importModal.recipes.introPrefix")}{" "}
            <button
              type="button"
              className="btn btn-link btn-sm p-0 align-baseline"
              onClick={handleDownloadTemplate}
            >
              <BiDownload className="me-1" />
              {t("importModal.recipes.templateLink")}
            </button>
            {t("importModal.recipes.introSuffix")}
            <div className="mt-1">
              <strong>{t("importModal.recipes.nameStrong")}</strong>
              {t("importModal.recipes.nameHint")}
            </div>
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label fw-semibold">{t("importModal.common.fileLabel")}</label>
          <input
            ref={fileInputRef}
            type="file"
            className="form-control"
            accept=".xlsx,.xls"
            onChange={handleFileChange}
            disabled={isProcessing}
          />
          {fileName && <div className="form-text">{t("importModal.common.fileChosen", { name: fileName })}</div>}
        </div>

        <div className="mb-2">
          <label className="form-label fw-semibold">{t("importModal.common.modeLabel")}</label>
          <div className="form-check">
            <input
              className="form-check-input"
              type="radio"
              id="mode-append"
              value="append"
              checked={mode === "append"}
              onChange={() => handleModeChange("append")}
              disabled={isProcessing}
            />
            <label className="form-check-label" htmlFor="mode-append">
              <strong>{t("importModal.common.appendStrong")}</strong>
              {t("importModal.recipes.append")}
            </label>
          </div>
          <div className="form-check">
            <input
              className="form-check-input"
              type="radio"
              id="mode-replace"
              value="replace"
              checked={mode === "replace"}
              onChange={() => handleModeChange("replace")}
              disabled={isProcessing}
            />
            <label className="form-check-label" htmlFor="mode-replace">
              <strong>{t("importModal.common.replaceStrong")}</strong>
              {t("importModal.recipes.replace")}
            </label>
          </div>
        </div>
      </div>
      <div className="modal-footer">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleClose}
          disabled={isProcessing}
        >
          <BiX className="me-1" /> {t("importModal.common.cancel")}
        </button>
      </div>
    </>
  );

  const renderPreviewStep = () => {
    const allErrors = [
      ...parseErrors.map((e) => ({ ...e, source: "frontend" })),
      ...((dryRunResult?.errors || []).map((e) => ({ ...e, source: "backend" }))),
    ];
    const hasErrors = allErrors.length > 0;
    const canImport =
      !hasErrors &&
      (dryRunResult?.created || 0) > 0 &&
      (mode !== "replace" || confirmReplace);

    return (
      <>
        <div className="modal-body">
          <div className="mb-3">
            <div className="text-muted small mb-1">{t("importModal.common.file")}</div>
            <div className="fw-semibold">{fileName}</div>
          </div>

          <div className="row g-2 mb-3">
            <div className="col-6">
              <div className="border rounded p-2 text-center">
                <div className="text-muted small">{t("importModal.common.willCreate")}</div>
                <div className="fs-4 fw-bold text-success">
                  {dryRunResult?.created || 0}
                </div>
              </div>
            </div>
            <div className="col-6">
              <div className="border rounded p-2 text-center">
                <div className="text-muted small">{t("importModal.common.skipped")}</div>
                <div className="fs-4 fw-bold text-secondary">
                  {dryRunResult?.skipped || 0}
                </div>
              </div>
            </div>
          </div>

          {renderStagesSummary(dryRunResult)}

          {mode === "replace" && (
            <div className="alert alert-danger small">
              <BiError className="me-2" />
              <Trans
                i18nKey="importModal.recipes.willDelete"
                values={{ count: dryRunResult?.will_delete || 0 }}
                components={{ strong: <strong />, count: <strong /> }}
              />
              <div className="form-check mt-2">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="confirm-replace"
                  checked={confirmReplace}
                  onChange={(e) => setConfirmReplace(e.target.checked)}
                />
                <label
                  className="form-check-label fw-semibold"
                  htmlFor="confirm-replace"
                >
                  {t("importModal.recipes.understood")}
                </label>
              </div>
            </div>
          )}

          {hasErrors && (
            <div className="alert alert-warning">
              <div className="d-flex align-items-center mb-2">
                <BiErrorCircle className="me-2" />
                <strong>
                  {t("importModal.common.errorsCount", {
                    count: allErrors.length,
                  })}
                </strong>
              </div>
              <div
                style={{ maxHeight: "200px", overflowY: "auto" }}
                className="small"
              >
                <table className="table table-sm table-borderless mb-0">
                  <tbody>
                    {allErrors.map((err, idx) => (
                      <tr key={idx}>
                        <td style={{ width: "70px" }} className="text-muted">
                          {t("importModal.common.row", { row: err.row })}
                        </td>
                        <td>{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="small mt-2 text-muted">
                {t("importModal.common.errorsSkipped")}
              </div>
            </div>
          )}

          {!hasErrors && (dryRunResult?.created || 0) === 0 && (
            <div className="alert alert-info small mb-0">
              {t("importModal.recipes.nothingNew")}
            </div>
          )}
        </div>
        <div className="modal-footer flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => {
              resetState();
            }}
            disabled={isProcessing}
          >
            <BiChevronLeft className="me-1" /> {t("importModal.common.anotherFile")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleConfirmImport}
            disabled={!canImport || isProcessing}
          >
            {isProcessing ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" />
                {t("importModal.common.importing")}
              </>
            ) : (
              <>
                <BiUpload className="me-1" />
                {t("importModal.common.importButton", {
                  count: dryRunResult?.created || 0,
                })}
              </>
            )}
          </button>
        </div>
      </>
    );
  };

  const renderResultStep = () => (
    <>
      <div className="modal-body">
        <div className="alert alert-success">
          <BiCheck className="me-2" />
          <strong>{t("importModal.common.completed")}</strong>
        </div>

        <table className="table table-sm mb-3">
          <tbody>
            <tr>
              <td>{t("importModal.common.created")}</td>
              <td className="text-end fw-bold text-success">
                {importResult?.created || 0}
              </td>
            </tr>
            <tr>
              <td>{t("importModal.common.skippedLabel")}</td>
              <td className="text-end fw-bold text-secondary">
                {importResult?.skipped || 0}
              </td>
            </tr>
            {mode === "replace" && (
              <tr>
                <td>{t("importModal.common.deletedLabel")}</td>
                <td className="text-end fw-bold text-danger">
                  {importResult?.deleted || 0}
                </td>
              </tr>
            )}
            <tr>
              <td>{t("importModal.common.errorsLabel")}</td>
              <td className="text-end fw-bold text-warning">
                {importResult?.errors?.length || 0}
              </td>
            </tr>
          </tbody>
        </table>

        {renderStagesSummary(importResult)}
      </div>
      <div className="modal-footer">
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleClose}
        >
          <BiCheck className="me-1" /> {t("importModal.common.done")}
        </button>
      </div>
    </>
  );

  return (
    <div
      className="modal show d-block"
      tabIndex="-1"
      style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
    >
      <div className="modal-dialog modal-dialog-centered modal-lg">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <BiUpload className="me-2" />
              {t("importModal.recipes.title")}
            </h5>
            <button
              type="button"
              className="btn-close"
              onClick={handleClose}
              disabled={isProcessing}
            ></button>
          </div>

          {step === "upload" && (
            <>
              {isProcessing && (
                <div className="modal-body text-center py-4">
                  <div className="spinner-border text-primary" role="status" />
                  <p className="mt-2 mb-0">{t("importModal.common.readingFile")}</p>
                </div>
              )}
              {!isProcessing && renderUploadStep()}
            </>
          )}
          {step === "preview" && renderPreviewStep()}
          {step === "result" && renderResultStep()}
        </div>
      </div>
    </div>
  );
};

export default ImportRecipesModal;