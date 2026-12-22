// frontend/src/queryClient.js
import { QueryClient } from "@tanstack/react-query";
// Списки меняются нечасто: минута «свежести» даёт мгновенный возврат на
// страницу (назад/вперёд) без запроса к серверу, а после мутаций данные
// обновляются явно (invalidate/refetch). Окно в фокусе не дёргаем — на
// мобильных это лишний трафик.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      // 4xx повторять бессмысленно — особенно 429 («слишком много запросов»):
      // повторы только добивают лимит. Один повтор оставляем для сети и 5xx.
      retry: (failureCount, error) => {
        const status = error?.response?.status;
        if (status >= 400 && status < 500) return false;
        return failureCount < 1;
      },
    },
    mutations: {
      retry: 0,
    },
  },
});

// Ключи запросов: общий префикс на страницу, чтобы инвалидировать пачкой.
export const queryKeys = {
  films: ["films"],
  chemicals: ["chemicals"],
  recipes: ["recipes"],
  scans: ["scans"],
  scanDrafts: ["scans", "drafts"],
  knowledge: ["knowledge"],
  profile: ["profile"],
  timerPresets: ["timerPresets"],
};

// Один и тот же ключ у провайдера авторизации и у страницы профиля: данные
// профиля не запрашиваются дважды и живут в общем кэше.
export const PROFILE_QUERY_KEY = ["profile", "me"];
