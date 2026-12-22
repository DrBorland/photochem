// frontend/src/components/KnowledgeIndex/KnowledgeIndex.js
import { createContext, useContext, useMemo } from "react";
import { useKnowledgeIndex } from "../../hooks/useKnowledgeIndex";

const KnowledgeIndexContext = createContext(null);

/**
 * Провайдер индекса базы знаний для ссылок и ховер-заметок.
 * `value` позволяет подставить готовый индекс в тестах без запроса.
 */
export const KnowledgeIndexProvider = ({
  kinds,
  value = null,
  children,
}) => {
  if (value) {
    return (
      <KnowledgeIndexContext.Provider value={{ index: value, ready: true }}>
        {children}
      </KnowledgeIndexContext.Provider>
    );
  }
  return <LiveKnowledgeIndexProvider kinds={kinds}>{children}</LiveKnowledgeIndexProvider>;
};

const LiveKnowledgeIndexProvider = ({ kinds, children }) => {
  const loaded = useKnowledgeIndex(kinds);
  const contextValue = useMemo(
    () => ({
      index: loaded.index,
      ready: loaded.ready,
    }),
    [loaded.index, loaded.ready]
  );

  return (
    <KnowledgeIndexContext.Provider value={contextValue}>
      {children}
    </KnowledgeIndexContext.Provider>
  );
};

export const useKnowledgeIndexContext = () =>
  useContext(KnowledgeIndexContext) || {
    index: null,
    ready: false,
  };

export default KnowledgeIndexProvider;
