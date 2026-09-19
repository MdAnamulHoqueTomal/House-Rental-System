import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getDashboardOverview: vi.fn() }));
vi.mock("../../src/models/api/dashboard.api", () => mocks);

import { useDashboardController } from "../../src/controllers/dashboard/use-dashboard-controller";

describe("useDashboardController", () => {
  it("loads the overview under the centralized dashboard key", async () => {
    mocks.getDashboardOverview.mockResolvedValue({ role: "CLIENT", metrics: [], recentNotifications: [] });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useDashboardController(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryData(["dashboard", "overview"])).toMatchObject({ role: "CLIENT" });
  });
});
