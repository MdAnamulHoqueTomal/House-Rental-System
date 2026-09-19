import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getMyNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
}));
vi.mock("../../src/models/api/notification.api", () => mocks);

import { useNotificationsController } from "../../src/controllers/notifications/use-notifications-controller";

describe("useNotificationsController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getMyNotifications.mockResolvedValue({ notifications: [], unreadCount: 0 });
    mocks.markNotificationRead.mockResolvedValue({ notification: { id: "notification-1" } });
  });

  it("reloads the recipient feed after a successful read transition", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderController(queryClient);
    await waitFor(() => expect(result.current.notifications.isSuccess).toBe(true));

    act(() => result.current.readNotification.mutate("notification-1"));

    await waitFor(() => expect(mocks.markNotificationRead).toHaveBeenCalled());
    expect(mocks.markNotificationRead.mock.calls[0]?.[0]).toBe("notification-1");
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["notifications"] }));
  });
});

function renderController(queryClient: QueryClient) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useNotificationsController(), { wrapper });
}
