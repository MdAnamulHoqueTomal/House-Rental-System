import { afterEach, describe, expect, it, vi } from "vitest";

import { createAgent, getManagedAgents, updateAgent } from "../../src/models/api/agent.api";

describe("Agent management API transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses encoded permission-scoped Agent endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ data: { agents: [], agent: {} } }), { status: 200 })),
      );
    vi.stubGlobal("fetch", fetchMock);

    await getManagedAgents();
    await createAgent({
      displayName: "Field Agent",
      email: "agent@example.com",
      phone: "+8801712345678",
      whatsappPhone: "+8801812345678",
      reason: "Field coverage",
    });
    await updateAgent({
      agentId: "agent/unsafe",
      available: false,
      expectedRevision: 2,
      reason: "Agent unavailable",
    });

    expect(fetchMock).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/agent-management$/), expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      expect.stringMatching(/\/agent-management\/agent%2Funsafe$/),
      expect.objectContaining({ method: "PATCH", body: expect.stringContaining('"expectedRevision":2') }),
    );
  });
});
