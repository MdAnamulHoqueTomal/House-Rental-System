import { afterEach, describe, expect, it, vi } from "vitest";

import { refreshSession, updatePhoneNumber, updateProfile } from "../../src/models/api/auth.api";
import { accessTokenStore } from "../../src/models/auth/access-token.store";

const responseBody = {
  data: {
    tokens: { accessToken: "restored-access-token" },
    user: { id: "user-1" },
  },
};

describe("auth API session restoration", () => {
  afterEach(() => {
    accessTokenStore.clear();
    vi.unstubAllGlobals();
  });

  it("shares one in-flight refresh across concurrent initialization calls", async () => {
    let resolveFetch: ((response: Response) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = refreshSession();
    const duplicate = refreshSession();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch?.(new Response(JSON.stringify(responseBody), { status: 200 }));

    const [firstSession, duplicateSession] = await Promise.all([first, duplicate]);
    expect(firstSession).toEqual(duplicateSession);
    expect(accessTokenStore.get()).toBe("restored-access-token");
  });

  it("clears the single-flight slot after a failed refresh", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "SESSION_INVALID" } }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(responseBody), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(refreshSession()).rejects.toBeDefined();
    await expect(refreshSession()).resolves.toMatchObject(responseBody.data);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends the profile version with the allowlisted display-name update", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { id: "user-1", name: "Updated Name" } }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await updateProfile("Updated Name", "2026-09-04T00:00:00.000Z");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/profile$/),
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          displayName: "Updated Name",
          expectedUpdatedAt: "2026-09-04T00:00:00.000Z",
        }),
      }),
    );
  });

  it("sends the profile version with the phone number update", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ data: { id: "user-1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await updatePhoneNumber("+8801712345678", "2026-09-04T00:00:00.000Z");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/profile\/phone$/),
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ phoneNumber: "+8801712345678", expectedUpdatedAt: "2026-09-04T00:00:00.000Z" }),
      }),
    );
  });
});
