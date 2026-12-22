// frontend/src/components/Loader.js
import { useTranslation } from "react-i18next";

const Loader = () => {
  const { t } = useTranslation();

  return (
    <div className="container mt-5 text-center">
      <div className="spinner-border text-primary" role="status"></div>
      <p className="mt-2">{t("status.loading")}</p>
    </div>
  );
};

export default Loader;
