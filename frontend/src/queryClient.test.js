// frontend/src/queryClient.test.js
import { render, screen } from "@testing-library/react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("./api/api", () => ({ default: { get: vi.fn() } }));

import api from "./api/api";
import { queryClient, queryKeys } from "./queryClient";

const Probe = () => {
  const { data } = useQuery({
    queryKey: [...queryKeys.films, "probe"],
    queryFn: async () => (await api.get("/films/")).data,
  });

  return <span data-testid="probe">{JSON.stringify(data ?? null)}</span>;
};

const renderProbe = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <Probe />
    </QueryClientProvider>
  );

describe("queryClient", () => {
  beforeEach(() => {
    queryClient.clear();
    vi.clearAllMocks();
    api.get.mockResolvedValue({ data: ["HP5"] });
  });

  test("настройки кэша: свежесть минута, без refetch на фокус", () => {
    const { queries } = queryClient.getDefaultOptions();

    expect(queries.staleTime).toBe(60 * 1000);
    expect(queries.gcTime).toBe(5 * 60 * 1000);
    expect(queries.refetchOnWindowFocus).toBe(false);
  });

  test("возврат на страницу берёт данные из кэша, без второго запроса", async () => {
    const first = renderProbe();
    await screen.findByText('["HP5"]');
    first.unmount();

    renderProbe();
    await screen.findByText('["HP5"]');

    expect(api.get).toHaveBeenCalledTimes(1);
  });

  // 429 («слишком много запросов») не должен повторяться: повторы выбирают
  // лимит до нуля и приложение выглядит сломанным. Сеть и 5xx — один повтор.
  test("4xx не повторяются, сетевые ошибки — один повтор", () => {
    const { retry } = queryClient.getDefaultOptions().queries;

    expect(retry(0, { response: { status: 429 } })).toBe(false);
    expect(retry(0, { response: { status: 404 } })).toBe(false);
    expect(retry(0, new Error("Network Error"))).toBe(true);
    expect(retry(1, new Error("Network Error"))).toBe(false);
    expect(retry(0, { response: { status: 500 } })).toBe(true);
    expect(retry(1, { response: { status: 500 } })).toBe(false);
  });
});
