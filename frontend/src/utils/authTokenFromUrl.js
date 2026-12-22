// frontend/src/utils/authTokenFromUrl.js
// Токен подтверждения/сброса приходит во фрагменте ссылки (`#token=...`):
// фрагмент не уходит на сервер, поэтому не попадает в access-логи и Referer.
// Параметр `?token=` поддерживаем как запасной путь для локальной отладки.
export const readTokenFromUrl = (location) => {
  const hash = location?.hash || "";
  if (hash) {
    const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
    const fromHash = hashParams.get("token");
    if (fromHash) return fromHash.trim();
  }

  const search = location?.search || "";
  if (search) {
    const searchParams = new URLSearchParams(search);
    const fromQuery = searchParams.get("token");
    if (fromQuery) return fromQuery.trim();
  }

  return "";
};
