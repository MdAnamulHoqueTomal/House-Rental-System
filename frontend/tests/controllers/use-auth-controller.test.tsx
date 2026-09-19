import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ logoutUser: vi.fn(), refreshSession: vi.fn() }));
vi.mock("../../src/models/api/auth.api", () => mocks);

import { useAuthController } from "../../src/controllers/auth/use-auth-controller";

describe("useAuthController", () => {
  beforeEach(() => vi.clearAllMocks());

  it("restores the user directly from the refresh response without an auth startup waterfall", async () => {
    const user = { id: "user-1", name: "Khalid", role: "CLIENT" };
    mocks.refreshSession.mockResolvedValue({ tokens: { accessToken: "access" }, user });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    );

    const { result } = renderHook(() => useAuthController(), { wrapper });
    await waitFor(() => expect(result.current.isInitializing).toBe(false));

    expect(mocks.refreshSession).toHaveBeenCalledOnce();
    expect(result.current.user).toBe(user);
  });
});
