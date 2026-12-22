// frontend/src/hooks/useInvalidateQueries.js
import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

// Помечает кэш списков устаревшим после мутаций: активные запросы перечитаются
// сразу, неактивные — при возврате на страницу. Без этого staleTime в 60 секунд
// показывал бы старые данные после сохранения или удаления.
export const useInvalidateQueries = () => {
  const queryClient = useQueryClient();

  return useCallback(
    (...queryKeysToReset) => {
      queryKeysToReset.forEach((queryKey) => {
        queryClient.invalidateQueries({ queryKey });
      });
    },
    [queryClient]
  );
};

export default useInvalidateQueries;
