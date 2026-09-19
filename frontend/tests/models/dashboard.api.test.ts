import { afterEach, describe, expect, it, vi } from "vitest";

import { getDashboardOverview } from "../../src/models/api/dashboard.api";

describe("dashboard API transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the authenticated dashboard projection", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { role: "CLIENT", metrics: [], recentNotifications: [] } }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getDashboardOverview()).resolves.toMatchObject({ role: "CLIENT" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/dashboard$/),
      expect.objectContaining({ credentials: "include" }),
    );
  });
});
