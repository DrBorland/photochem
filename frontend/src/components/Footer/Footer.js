// frontend/src/components/Footer.js
import { useTranslation } from "react-i18next";
import { APP_VERSION } from "../../constants";

const Footer = () => {
  const { t } = useTranslation();

  return (
    <footer className="bg-dark text-light text-center py-3 mt-auto">
      <div className="container">
        <p className="mb-0">
          {t("app.name")} &copy; {new Date().getFullYear()} |{" "}
          {t("footer.version", { version: APP_VERSION })}
        </p>
      </div>
    </footer>
  );
};

export default Footer;
