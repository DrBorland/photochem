// frontend/src/components/UnsavedChangesGuard.js
import { createContext, useContext, useEffect } from "react";
import { useBlocker } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ConfirmModal from "../ConfirmModal";

// Флаг «вокруг data-router». В тестах страницы рендерятся через MemoryRouter,
// и useBlocker там недоступен — тогда защита просто не включается.
const NavigationGuardContext = createContext(false);

export const NavigationGuardProvider = ({ children }) => (
  <NavigationGuardContext.Provider value>
    {children}
  </NavigationGuardContext.Provider>
);

const Blocker = ({ shouldBlock, title, message, confirmText, onConfirm }) => {
  const { t } = useTranslation();
  const blocker = useBlocker(shouldBlock);

  const isBlocked = blocker.state === "blocked";

  // Esc = «остаться»: случайное нажатие не должно выбрасывать со страницы.
  useEffect(() => {
    if (!isBlocked) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        blocker.reset();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isBlocked, blocker]);

  if (!isBlocked) {
    return null;
  }

  return (
    <ConfirmModal
      isOpen
      type="warning"
      title={title ?? t("unsaved.title")}
      message={message ?? t("unsaved.message")}
      confirmText={confirmText ?? t("unsaved.leave")}
      cancelText={t("unsaved.stay")}
      onConfirm={() => {
        onConfirm?.();
        blocker.proceed();
      }}
      onClose={() => blocker.reset()}
    />
  );
};

/**
 * Спрашивает подтверждение, когда в форме есть несохранённые изменения, а
 * пользователь уходит со страницы (ссылка, кнопка «Назад», история браузера).
 *
 * Тексты по умолчанию — про несохранённые данные; там, где потеря другая (идёт
 * процесс проявки), заголовок и сообщение передаются своими.
 *
 * @param {{shouldBlock: () => boolean, title?: string, message?: string,
 *          confirmText?: string}} props shouldBlock — из useFormDirty
 */
const UnsavedChangesGuard = ({
  shouldBlock,
  title,
  message,
  confirmText,
  onConfirm,
}) => {
  const enabled = useContext(NavigationGuardContext);

  if (!enabled) {
    return null;
  }

  return (
    <Blocker
      shouldBlock={shouldBlock}
      title={title}
      message={message}
      confirmText={confirmText}
      onConfirm={onConfirm}
    />
  );
};

export default UnsavedChangesGuard;
