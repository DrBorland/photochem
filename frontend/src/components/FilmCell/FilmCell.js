// frontend/src/components/FilmCell.js
import { useTranslation } from "react-i18next";
import KnowledgeLink from "../KnowledgeLink";
import { filmDetails } from "../../utils/filmDetail";

/**
 * Ячейка «Плёнка» в каталоге сканов и в черновиках.
 *
 * Название — первой строкой, формат и кадры — мелкой подписью под ним.
 */
const FilmCell = ({ film, filmFormat, frames }) => {
  const { t } = useTranslation();
  const details = filmDetails({ film_format: filmFormat, frames }, t);

  return (
    <>
      {String(film || "").trim() ? (
        <KnowledgeLink kind="film" name={film} />
      ) : (
        "—"
      )}
      {details && <div className="small text-muted">{details}</div>}
    </>
  );
};

export default FilmCell;
