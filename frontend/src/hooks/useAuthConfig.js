// frontend/src/hooks/useAuthConfig.js
// Режим входа на инстансе: нужен страницам Login/Register.
import { useEffect, useState } from "react";
import { authConfigDefaults, loadAuthConfig } from "../api/authConfig";

export const useAuthConfig = () => {
  const [config, setConfig] = useState(authConfigDefaults);

  useEffect(() => {
    let active = true;
    loadAuthConfig().then((value) => {
      if (active) setConfig(value);
    });
    return () => {
      active = false;
    };
  }, []);

  return config;
};
