// frontend/src/hooks/useInvalidateQueries.test.js
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, test } from "vitest";

import { useInvalidateQueries } from "./useInvalidateQueries";
import { queryKeys } from "../queryClient";

const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

// Обёртка для renderHook: хуку нужен QueryClientProvider.
const wrapperFor = (client) =>
  function Wrapper({ children }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

describe("useInvalidateQueries", () => {
  test("помечает устаревшими все запросы группы и не трогает чужие", () => {
    const client = makeClient();
    const filmsListKey = [...queryKeys.films, "list"];
    const filmsStatsKey = [...queryKeys.films, "stats"];
    const scansListKey = [...queryKeys.scans, "list"];
    client.setQueryData(filmsListKey, []);
    client.setQueryData(filmsStatsKey, {});
    client.setQueryData(scansListKey, []);

    const { result } = renderHook(() => useInvalidateQueries(), {
      wrapper: wrapperFor(client),
    });
    result.current(queryKeys.films);

    expect(client.getQueryState(filmsListKey).isInvalidated).toBe(true);
    expect(client.getQueryState(filmsStatsKey).isInvalidated).toBe(true);
    expect(client.getQueryState(scansListKey).isInvalidated).toBe(false);
  });

  test("принимает несколько групп сразу", () => {
    const client = makeClient();
    const knowledgeKey = [...queryKeys.knowledge, "overview", "camera"];
    const scansKey = [...queryKeys.scans, "list"];
    client.setQueryData(knowledgeKey, { rows: [] });
    client.setQueryData(scansKey, []);

    const { result } = renderHook(() => useInvalidateQueries(), {
      wrapper: wrapperFor(client),
    });
    result.current(queryKeys.knowledge, queryKeys.scans);

    expect(client.getQueryState(knowledgeKey).isInvalidated).toBe(true);
    expect(client.getQueryState(scansKey).isInvalidated).toBe(true);
  });
});
