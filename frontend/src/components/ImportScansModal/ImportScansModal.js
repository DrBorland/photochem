// frontend\src\components\ImportScansModal.js
import { useState, useRef, useCallback } from "react";
import {
  BiUpload, BiX, BiCheck, BiDownload, BiError, BiErrorCircle,
  BiInfoCircle, BiChevronLeft, BiErrorAlt,
} from "react-icons/bi";
import { toast } from "react-toastify";
import { Trans, useTranslation } from "react-i18next";
import api from "../../api/api";

export const COLUMN_MAP = {
  Date: "scan_date",
  Location: "location",
  Film: "film",
  "Film format": "film_format",
  Frames: "frames",
  "Development type": "development_type",
  Camera: "camera",
  Lenses: "lenses",
  Developer: "developer",
  Dilution: "dilution",
  "Time (MM:SS)": "development_time",
  "Lab name": "lab_name",
  Comments: "comments",
  Link: "link",
};

const REQUIRED = ["scan_date", "location", "film", "development_type"];
const REQUIRED_LABELS = {
  scan_date: "Дата", location: "Локация", film: "Плёнка",
  development_type: "Тип проявки",
};

// xlsx (≈860 КБ) грузим только в момент разбора файла, а не вместе с бандлом.
const parseWorkbook = async (buffer) => {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const raw = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true });

  return raw
    .map((row) => {
      const normalized = {};
      Object.entries(row).forEach(([key, value]) => {
        const target = COLUMN_MAP[String(key).trim()];
        if (target) {
          if (value instanceof Date) {
            normalized[target] = value.toISOString();
          } else {
            normalized[target] = value === "" ? null : value;
          }
        }
      });
      return normalized;
    })
    .filter((row) =>
      Object.values(row).some((v) => v !== null && v !== undefined)
    );
};

const ImportScansModal = ({ isOpen, onClose, onSuccess }) => {
  const { t } = useTranslation();
  const [step, setStep] = useState("upload");
  // Для каталога сканов разумнее по умолчанию «Заменить всё»,
  // потому что каталог — это единый журнал, а не набор справочников.
  const [mode, setMode] = useState("replace");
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
    setMode("replace");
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
      const errors = [];
      rows.forEach((row, idx) => {
        const missing = REQUIRED.filter((f) => !row[f]);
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
      toast.error(t("importModal.common.readFailed"));
      setFileName("");
    } finally {
      setIsProcessing(false);
    }
  };

  const runDryRun = async (rows, currentMode) => {
    try {
      const { data } = await api.post("/scans/import_excel/", {
        items: rows, mode: currentMode, dry_run: true,
      });
      setDryRunResult(data);
      setStep("preview");
    } catch (err) {
      toast.error(err.response?.data?.error || t("importModal.common.validationFailed"));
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
      const { data } = await api.post("/scans/import_excel/", {
        items: parsedRows, mode, dry_run: false,
      });
      setImportResult(data);
      setStep("result");
      if (data.created > 0) {
        toast.success(
          t("importModal.scans.imported", { count: data.created })
        );
      } else {
        toast.info(t("importModal.scans.nothingNewToast"));
      }
      if (onSuccess) onSuccess();
    } catch (err) {
      toast.error(err.response?.data?.error || t("importModal.common.importFailed"));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadTemplate = () => {
    api.get("/scans/import_template/", { responseType: "blob" })
      .then((res) => {
        const url = window.URL.createObjectURL(new Blob([res.data]));
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", "photochem_scans_template.xlsx");
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
        toast.success(t("importModal.common.templateDownloaded"));
      })
      .catch(() => toast.error(t("importModal.common.templateFailed")));
  };

  if (!isOpen) return null;

  const renderUploadStep = () => (
    <>
      <div className="modal-body">
        <div className="alert alert-info d-flex align-items-start mb-3 small">
          <BiInfoCircle className="me-2 mt-1 flex-shrink-0" />
          <div>
            {t("importModal.scans.intro")}{" "}
            <button
              type="button"
              className="btn btn-link btn-sm p-0 align-baseline"
              onClick={handleDownloadTemplate}
            >
              <BiDownload className="me-1" />
              {t("importModal.common.template")}
            </button>
            <div className="mt-1">
              {t("importModal.scans.note")}
            </div>
            <div className="mt-1">
              {t("importModal.scans.draftsNote")}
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
              id="scan-mode-replace"
              checked={mode === "replace"}
              onChange={() => handleModeChange("replace")}
              disabled={isProcessing}
            />
            <label className="form-check-label" htmlFor="scan-mode-replace">
              <strong>{t("importModal.common.replaceStrong")}</strong>
              {t("importModal.scans.replace")}
            </label>
          </div>
          <div className="form-check">
            <input
              className="form-check-input"
              type="radio"
              id="scan-mode-append"
              checked={mode === "append"}
              onChange={() => handleModeChange("append")}
              disabled={isProcessing}
            />
            <label className="form-check-label" htmlFor="scan-mode-append">
              <strong>{t("importModal.common.appendStrong")}</strong>
              {t("importModal.scans.append")}
            </label>
          </div>
        </div>

        {mode === "append" && (
          <div className="alert alert-warning d-flex align-items-start mb-0 mt-3 small">
            <BiErrorAlt className="me-2 mt-1 flex-shrink-0" />
            <div>
              <strong>{t("importModal.scans.warningStrong")}</strong>
              {t("importModal.scans.warning1")}
              <strong>{t("importModal.scans.warningStrong2")}</strong>
              {t("importModal.scans.warning2")}
            </div>
          </div>
        )}
      </div>
      <div className="modal-footer">
        <button className="btn btn-secondary" onClick={handleClose} disabled={isProcessing}>
          <BiX className="me-1" /> {t("importModal.common.cancel")}
        </button>
      </div>
    </>
  );

  const renderPreviewStep = () => {
    const allErrors = [...parseErrors, ...((dryRunResult?.errors || []))];
    const canImport =
      allErrors.length === 0 &&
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
                <div className="fs-4 fw-bold text-success">{dryRunResult?.created || 0}</div>
              </div>
            </div>
            <div className="col-6">
              <div className="border rounded p-2 text-center">
                <div className="text-muted small">{t("importModal.common.errorsShort")}</div>
                <div className="fs-4 fw-bold text-warning">{allErrors.length}</div>
              </div>
            </div>
          </div>
          {mode === "replace" && (
            <div className="alert alert-danger small">
              <BiError className="me-2" />
              <Trans
                i18nKey="importModal.scans.willDelete"
                values={{ count: dryRunResult?.will_delete || 0 }}
                components={{ strong: <strong />, count: <strong /> }}
              />
              <div className="small mt-1">
                {t("importModal.scans.draftsSafe")}
              </div>
              <div className="form-check mt-2">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="scan-confirm-replace"
                  checked={confirmReplace}
                  onChange={(e) => setConfirmReplace(e.target.checked)}
                />
                <label className="form-check-label fw-semibold" htmlFor="scan-confirm-replace">
                  {t("importModal.scans.understood")}
                </label>
              </div>
            </div>
          )}
          {allErrors.length > 0 && (
            <div className="alert alert-warning">
              <div className="d-flex align-items-center mb-2">
                <BiErrorCircle className="me-2" />
                <strong>
                  {t("importModal.common.errorsCount", {
                    count: allErrors.length,
                  })}
                </strong>
              </div>
              <div style={{ maxHeight: "200px", overflowY: "auto" }} className="small">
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
          {allErrors.length === 0 && (dryRunResult?.created || 0) === 0 && (
            <div className="alert alert-info small mb-0">
              {t("importModal.scans.noValid")}
            </div>
          )}
        </div>
        <div className="modal-footer flex-wrap gap-2">
          <button className="btn btn-outline-secondary" onClick={resetState} disabled={isProcessing}>
            <BiChevronLeft className="me-1" /> {t("importModal.common.anotherFile")}
          </button>
          <button
            className="btn btn-primary"
            onClick={handleConfirmImport}
            disabled={!canImport || isProcessing}
          >
            {isProcessing ? (
              <><span className="spinner-border spinner-border-sm me-2" />{t("importModal.common.importing")}</>
            ) : (
              <><BiUpload className="me-1" />
                {t("importModal.common.importButton", {
                  count: dryRunResult?.created || 0,
                })}</>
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
        <table className="table table-sm mb-0">
          <tbody>
            <tr><td>{t("importModal.common.created")}</td><td className="text-end fw-bold text-success">{importResult?.created || 0}</td></tr>
            {mode === "replace" && (
              <tr><td>{t("importModal.common.deletedLabel")}</td><td className="text-end fw-bold text-danger">{importResult?.deleted || 0}</td></tr>
            )}
            <tr><td>{t("importModal.common.errorsLabel")}</td><td className="text-end fw-bold text-warning">{importResult?.errors?.length || 0}</td></tr>
          </tbody>
        </table>
        <div className="text-muted small mt-2">
          {t("importModal.scans.renumbered")}
        </div>
      </div>
      <div className="modal-footer">
        <button className="btn btn-primary" onClick={handleClose}>
          <BiCheck className="me-1" /> {t("importModal.common.done")}
        </button>
      </div>
    </>
  );

  return (
    <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: "rgba(0,0,0,0.5)" }}>
      <div className="modal-dialog modal-dialog-centered modal-lg">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <BiUpload className="me-2" />
              {t("importModal.scans.title")}
            </h5>
            <button className="btn-close" onClick={handleClose} disabled={isProcessing}></button>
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

export default ImportScansModal;