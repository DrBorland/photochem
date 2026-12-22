// frontend/src/hooks/useRecoverFromInvalidPage.js
import { useEffect } from "react";

// DRF отвечает 404 «Invalid page», если запрошенная страница больше, чем есть
// в выборке. Так бывает, когда страница пришла из localStorage или из адреса,
// а фильтр сузил результат (например, ссылка из «Техники»: /catalog?camera=…).
// Вместо экрана ошибки возвращаемся на первую страницу.
export const isInvalidPageError = (error) => error?.response?.status === 404;

export const useRecoverFromInvalidPage = (page, error, resetPage) => {
  useEffect(() => {
    if (Number(page) > 1 && isInvalidPageError(error)) resetPage();
  }, [page, error, resetPage]);
};

export default useRecoverFromInvalidPage;
