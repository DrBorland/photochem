// frontend/src/components/AuthPrompt.js
import { Link, useLocation } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import {
  BiBook,
  BiFilm,
  BiSolidFlask,
  BiCollection,
  BiUserCircle,
  BiCamera,
  BiLogIn,
  BiUserPlus,
  BiInfoCircle,
  BiCheckCircle,
} from "react-icons/bi";
import ScrollToTopButton from "../ScrollToTopButton";

const ICONS = {
  book: BiBook,
  film: BiFilm,
  flask: BiSolidFlask,
  collection: BiCollection,
  user: BiUserCircle,
  camera: BiCamera,
};

const AuthPrompt = ({ config }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const Icon = ICONS[config.icon] || BiInfoCircle;

  // Сохраняем текущий путь, чтобы после логина вернуться обратно
  const from = location.pathname;

  return (
    <div className="container py-4" style={{ maxWidth: "800px" }}>
      <div className="card shadow-sm border-0">
        <div className="card-body p-4 p-md-5">
          <div className="text-center mb-4">
            <Icon size="4em" className="text-primary mb-3" />
            <h1 className="mb-3">{config.title}</h1>
            <p className="lead text-muted">{config.description}</p>
          </div>

          <div className="mb-4">
            <h5 className="mb-3">{t("authPrompt.whatYouCan")}</h5>
            <ul className="list-unstyled">
              {config.features.map((feature, idx) => (
                <li key={idx} className="mb-2 d-flex align-items-start">
                  <BiCheckCircle
                    className="text-success me-2 flex-shrink-0 mt-1"
                    size="1.2em"
                  />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <hr className="my-4" />

          <div className="d-grid gap-2 d-md-flex justify-content-md-center">
            <Link
              to="/login"
              state={{ from: { pathname: from } }}
              className="btn btn-primary btn-lg px-4"
            >
              <BiLogIn className="me-2" />
              {t("authPrompt.login")}
            </Link>
            <Link
              to="/register"
              className="btn btn-outline-primary btn-lg px-4"
            >
              <BiUserPlus className="me-2" />
              {t("authPrompt.register")}
            </Link>
          </div>

          <div className="text-center mt-4">
            <Link
              to={config.helpPath || "/about"}
              className="small text-muted"
            >
              <BiInfoCircle className="me-1" />
              {t("authPrompt.moreInHelp")}
            </Link>
          </div>

          <div className="alert alert-info mt-4 mb-0 small">
            <Trans
              i18nKey="authPrompt.freeAccess"
              components={{
                strong: <strong />,
                calcLink: <Link to="/calc/development" />,
                timerLink: <Link to="/timer-setup" />,
                aboutLink: <Link to="/about" />,
              }}
            />
          </div>
        </div>
      </div>

      <ScrollToTopButton />
    </div>
  );
};

export default AuthPrompt;
