import { afterEach, describe, expect, it, vi } from "vitest";

import { getMyNotifications, markNotificationRead } from "../../src/models/api/notification.api";

describe("notification API transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses recipient-scoped list and mark-read routes", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: url.endsWith("/read")
              ? { notification: { id: "notification-1" } }
              : { notifications: [], unreadCount: 0 },
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await getMyNotifications();
    await markNotificationRead("notification-1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/notifications\/mine$/),
      expect.objectContaining({ credentials: "include" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/notifications\/notification-1\/read$/),
      expect.objectContaining({ method: "POST" }),
    );
  });
});
