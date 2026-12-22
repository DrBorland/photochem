// frontend/src/hooks/useUnsavedChanges.js
import { useEffect, useRef, useState } from "react";

/**
 * Предупреждение при закрытии или перезагрузке вкладки, если есть что терять.
 *
 * Свой текст браузеры игнорируют (показывают стандартный вопрос), но без
 * `preventDefault` + `returnValue` диалог не появится вообще.
 *
 * @param {boolean} active есть несохранённые данные
 */
export const useBeforeUnload = (active) => {
  useEffect(() => {
    if (!active) return undefined;

    const handler = (event) => {
      event.preventDefault();
      // Chrome требует вернуть непустую строку, Safari — выставить свойство.
      event.returnValue = "";
      return "";
    };

    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [active]);
};

/**
 * Отслеживает изменения формы и отдаёт условие для блокировки переходов.
 *
 * Снимок берётся, когда данные готовы (`enabled`): загруженная с сервера
 * карточка не должна сразу считаться изменённой.
 *
 * `shouldBlock` — функция, а не флаг: блокировщик вызывает её в момент
 * перехода, поэтому «разрешение уйти» (после сохранения) действует сразу, не
 * дожидаясь перерисовки.
 *
 * @param {object} values значения формы
 * @param {{enabled?: boolean}} [options]
 * @returns {{isDirty: boolean, resetDirty: () => void,
 *            shouldBlock: () => boolean}}
 *   resetDirty — принять текущие значения за исходные (после сохранения)
 */
export const useFormDirty = (values, { enabled = true } = {}) => {
  const serialized = JSON.stringify(values);
  // Снимок в состоянии, а не в ref: после resetDirty компонент должен
  // перерисоваться, иначе isDirty осталась бы прежней.
  const [snapshot, setSnapshot] = useState(null);
  const dirtyRef = useRef(false);
  // Пользователь уже подтвердил уход (например, сохранил) — следующий переход
  // блокировать не нужно.
  const allowLeaveRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      // Данные ещё грузятся — исходного состояния пока нет.
      setSnapshot(null);
      return;
    }
    setSnapshot((previous) => (previous === null ? serialized : previous));
    // Новое изменение снова включает защиту.
    allowLeaveRef.current = false;
  }, [enabled, serialized]);

  const isDirty = enabled && snapshot !== null && snapshot !== serialized;
  dirtyRef.current = isDirty;

  const resetDirty = () => {
    allowLeaveRef.current = true;
    setSnapshot(serialized);
  };

  const shouldBlock = () => dirtyRef.current && !allowLeaveRef.current;

  return { isDirty, resetDirty, shouldBlock };
};
