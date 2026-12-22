// frontend/src/hooks/useKnowledgeIndex.js
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "../api/api";
import { KNOWLEDGE_API } from "../constants";
import { queryKeys } from "../queryClient";
import { normalizeKnowledgeKey } from "../utils/knowledgeLinks";

const ALL_KINDS = ["camera", "lens", "developer", "film", "lab"];

const emptyIndex = () => ({
  camera: new Map(),
  lens: new Map(),
  developer: new Map(),
  film: new Map(),
  lab: new Map(),
});

export const EMPTY_KNOWLEDGE_INDEX = emptyIndex();

const buildIndex = (entries) => {
  const index = emptyIndex();
  entries.forEach(([kind, rows]) => {
    if (!index[kind]) return;
    (rows || []).forEach((row) => {
      const id = row.card?.id;
      if (!id) return;
      index[kind].set(row.name_key || normalizeKnowledgeKey(row.name), {
        id,
        name: row.name,
        notes: row.card?.notes || "",
        card: row.card || null,
        stock: row.stock || null,
      });
    });
  });
  return index;
};

/**
 * Карта «нормализованное название → карточка» для точных переходов
 * и подсказок. Один запрос на нужные разделы, кэш общий с базой знаний.
 */
export const useKnowledgeIndex = (
  kinds = ALL_KINDS,
  { enabled = true } = {}
) => {
  const normalizedKinds = useMemo(
    () => [...new Set(kinds)].filter(Boolean).sort(),
    [kinds]
  );
  const kindsKey = normalizedKinds.join(",");

  const query = useQuery({
    queryKey: [...queryKeys.knowledge, "index", kindsKey],
    enabled: enabled && Boolean(kindsKey),
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const responses = await Promise.all(
        normalizedKinds.map(async (kind) => {
          const { data } = await api.get(`${KNOWLEDGE_API}overview/?kind=${kind}`, {
            signal,
          });
          return [kind, data?.rows || []];
        })
      );
      return buildIndex(responses);
    },
  });

  return {
    index: query.data || EMPTY_KNOWLEDGE_INDEX,
    ready: !query.isLoading,
  };
};
