// frontend/src/components/ScanDraftRow.js
import { useTranslation } from "react-i18next";
import { BiDuplicate, BiEdit, BiLinkExternal, BiTrash } from "react-icons/bi";
import { currentLocale } from "../../i18n";
import FilmCell from "../FilmCell";
import KnowledgeLink from "../KnowledgeLink";
import DeveloperLabCell from "../DeveloperLabCell";
import {
  developmentTimeText,
  developmentTypeText,
  eiText,
} from "../../utils/scanDisplay";
import { splitLensNames } from "../../utils/knowledgeLinks";

/**
 * Черновик скана в общем списке каталога.
 *
 * Для пользователя это обычный скан, который ещё не дозаполнен: он стоит
 * строкой сверху таблицы с пометкой «Черновик» (без номера листа).
 */
export const formatDraftDate = (value) =>
  value ? new Date(value).toLocaleDateString(currentLocale()) : "—";

export const ScanDraftTableRow = ({ draft, onOpen, onCopy, onDelete }) => {
  const { t } = useTranslation();
  const lenses = splitLensNames(draft.lenses);

  return (
    <tr className="scan-draft-row">
      <td className="text-center">
        <span className="badge badge-soft-warning">
          {t("scans.drafts.badge")}
        </span>
      </td>
      <td>{formatDraftDate(draft.scan_date)}</td>
      <td>{draft.location || "—"}</td>
      <td>
        {draft.camera ? (
          <KnowledgeLink kind="camera" name={draft.camera} />
        ) : (
          "—"
        )}
      </td>
      <td>
        {lenses.length > 0 ? (
          <div className="d-flex flex-wrap gap-1">
            {lenses.map((lens, index) => (
              <KnowledgeLink
                key={`${lens}-${index}`}
                kind="lens"
                name={lens}
                className="badge badge-soft text-decoration-none"
              />
            ))}
          </div>
        ) : (
          "—"
        )}
      </td>
      <td>
        <FilmCell
          film={draft.film}
          filmFormat={draft.film_format}
          frames={draft.frames}
        />
      </td>
      <td>
        {developmentTypeText(draft, t)}
        {eiText(draft) ? (
          <div className="small text-muted">{eiText(draft)}</div>
        ) : null}
      </td>
      <td>
        <DeveloperLabCell item={draft} />
      </td>
      <td>{developmentTimeText(draft)}</td>
      <td className="small">{draft.comments || "—"}</td>
      <td>
        {draft.link ? (
          <a
            href={draft.link}
            target="_blank"
            rel="noopener noreferrer"
            className="text-decoration-none"
          >
            <BiLinkExternal />
          </a>
        ) : (
          "—"
        )}
      </td>
      <td>
        <div className="d-flex gap-2">
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            onClick={() => onOpen(draft)}
            title={t("scans.drafts.open")}
          >
            <BiEdit />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => onCopy(draft)}
            title={t("scans.catalog.actions.copy")}
          >
            <BiDuplicate />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-danger"
            onClick={() => onDelete(draft)}
            title={t("actions.delete")}
          >
            <BiTrash />
          </button>
        </div>
      </td>
    </tr>
  );
};

export const ScanDraftCard = ({ draft, onOpen, onCopy, onDelete }) => {
  const { t } = useTranslation();
  const lenses = splitLensNames(draft.lenses);

  return (
    <div className="card mb-3 border-warning">
      <div className="card-body">
        <h6 className="card-title mb-2">
          <span className="badge badge-soft-warning me-2">
            {t("scans.drafts.badge")}
          </span>
          {formatDraftDate(draft.scan_date)}
        </h6>
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.film")}:</strong>{" "}
          <FilmCell
            film={draft.film}
            filmFormat={draft.film_format}
            frames={draft.frames}
          />
        </div>
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.camera")}:</strong>{" "}
          {draft.camera ? (
            <KnowledgeLink kind="camera" name={draft.camera} />
          ) : (
            "—"
          )}
        </div>
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.lenses")}:</strong>{" "}
          {lenses.length > 0 ? (
            lenses.map((lens, index) => (
              <KnowledgeLink
                key={`${lens}-${index}`}
                kind="lens"
                name={lens}
                className="badge badge-soft text-decoration-none me-1"
              />
            ))
          ) : (
            "—"
          )}
        </div>
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.location")}:</strong>{" "}
          {draft.location || "—"}
        </div>
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.developmentType")}:</strong>{" "}
          {developmentTypeText(draft, t)}
          {eiText(draft) ? (
            <div className="small text-muted">{eiText(draft)}</div>
          ) : null}
        </div>
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.developerLab")}:</strong>{" "}
          <DeveloperLabCell item={draft} />
        </div>
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.time")}:</strong>{" "}
          {developmentTimeText(draft)}
        </div>
        {draft.comments && (
          <p className="small text-muted fst-italic mb-2">{draft.comments}</p>
        )}
        <div className="small text-muted mb-2">
          <strong>{t("scans.catalog.table.link")}:</strong>{" "}
          {draft.link ? (
            <a
              href={draft.link}
              target="_blank"
              rel="noopener noreferrer"
              className="text-decoration-none"
            >
              <BiLinkExternal className="me-1" />
              {t("scans.catalog.actions.open")}
            </a>
          ) : (
            "—"
          )}
        </div>
        <div className="mobile-card-actions d-flex gap-2">
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            onClick={() => onOpen(draft)}
          >
            <BiEdit className="me-1" />
            {t("scans.drafts.open")}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => onCopy(draft)}
            title={t("scans.catalog.actions.copy")}
          >
            <BiDuplicate />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-danger"
            onClick={() => onDelete(draft)}
            title={t("actions.delete")}
          >
            <BiTrash />
          </button>
        </div>
      </div>
    </div>
  );
};
