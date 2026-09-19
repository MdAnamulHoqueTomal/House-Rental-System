import { describe, expect, it, vi } from "vitest";

import { getHealthSnapshot, getReadinessSnapshot } from "../../src/services/health.service";
import { presentHealth } from "../../src/views/health.view";

describe("health MVC layers", () => {
  it("keeps time in the service and serializes it in the presenter", () => {
    const now = new Date("2026-07-30T10:00:00.000Z");

    expect(presentHealth(getHealthSnapshot(now))).toEqual({
      data: {
        application: "Rental Platform",
        service: "api",
        status: "ok",
        timestamp: "2026-07-30T10:00:00.000Z",
        version: "v1",
      },
    });
  });

  it("reports readiness only after the database ping succeeds", async () => {
    const now = new Date("2026-08-14T10:00:00.000Z");
    const ping = vi.fn().mockResolvedValue({ ok: 1 });

    await expect(getReadinessSnapshot(now, ping)).resolves.toEqual(getHealthSnapshot(now));
    expect(ping).toHaveBeenCalledOnce();
  });

  it("fails readiness when the database ping fails", async () => {
    const ping = vi.fn().mockRejectedValue(new Error("database unavailable"));

    await expect(getReadinessSnapshot(new Date(), ping)).rejects.toThrow("database unavailable");
  });
});
