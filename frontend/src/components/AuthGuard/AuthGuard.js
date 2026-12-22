// frontend/src/components/AuthGuard.js
import { Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/useAuth";
import Loader from "../Loader";
import AuthPrompt from "../AuthPrompt";
import { findSectionConfig } from "../../config/protectedSections";

const AuthGuard = () => {
  const { isAuthenticated, loading } = useAuth();
  const { t } = useTranslation();
  const location = useLocation();

  if (loading) {
    return <Loader />;
  }

  if (isAuthenticated) {
    return <Outlet />;
  }

  const config = findSectionConfig(location.pathname, t);
  return <AuthPrompt config={config} />;
};

export default AuthGuard;
