import type { PublicNotificationDto } from "@rental/contracts";

import { apiRequest } from "./api-client";

export interface MyNotificationsResponse {
  notifications: PublicNotificationDto[];
  unreadCount: number;
}

/** Lists only notifications owned by the authenticated user. */
export const getMyNotifications = (signal: AbortSignal | null = null) =>
  apiRequest<MyNotificationsResponse>("/notifications/mine", { signal });

/** Idempotently marks one recipient-owned notification as read. */
export const markNotificationRead = (notificationId: string) =>
  apiRequest<{ notification: PublicNotificationDto }>(`/notifications/${notificationId}/read`, {
    method: "POST",
  });
