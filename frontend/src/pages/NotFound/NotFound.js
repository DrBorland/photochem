// frontend/src/pages/NotFound.js
import { useNavigate, isRouteErrorResponse, Link, useRouteError } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BiArrowBack,
  BiErrorCircle,
  BiHomeAlt,
  BiRefresh,
  BiSearchAlt,
} from "react-icons/bi";

import { usePageTitle } from "../../hooks/usePageTitle";

// Один экран на два случая: неизвестный адрес (path="*") и падение при
// рендере (errorElement). Без него data-router показывает служебную страницу
// «Unexpected Application Error» с подсказками для разработчика.
const NotFound = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const error = useRouteError();

  const isNotFound = isRouteErrorResponse(error) && error.status === 404;
  const isError = Boolean(error) && !isNotFound;

  usePageTitle(isError ? "notFound.errorTitle" : "notFound.title");

  return (
    <div className="container py-5" style={{ maxWidth: "640px" }}>
      <div className="card shadow-sm border-0 text-center">
        <div className="card-body p-4 p-md-5">
          {isError ? (
            <BiErrorCircle size="3.5em" className="text-danger mb-3" />
          ) : (
            <BiSearchAlt size="3.5em" className="text-primary mb-3" />
          )}

          <h1 className="h3 mb-3">
            {isError ? t("notFound.errorTitle") : t("notFound.title")}
          </h1>
          <p className="text-muted mb-4">
            {isError ? t("notFound.errorText") : t("notFound.text")}
          </p>

          <div className="d-grid gap-2 d-md-flex justify-content-md-center">
            <Link to="/" className="btn btn-primary px-4">
              <BiHomeAlt className="me-2" />
              {t("notFound.home")}
            </Link>

            {isError ? (
              <button
                type="button"
                className="btn btn-outline-primary px-4"
                onClick={() => window.location.reload()}
              >
                <BiRefresh className="me-2" />
                {t("notFound.reload")}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline-primary px-4"
                onClick={() => navigate(-1)}
              >
                <BiArrowBack className="me-2" />
                {t("notFound.back")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
