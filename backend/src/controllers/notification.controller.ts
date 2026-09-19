import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as notificationService from "../services/notification.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentNotification } from "../views/notification.view.js";

export const mine: RequestHandler = asyncHandler(async (request, response) => {
  const result = await notificationService.listMyNotifications(request.authenticatedUser!);
  response.json(
    successEnvelope({
      notifications: result.notifications.map(presentNotification),
      unreadCount: result.unreadCount,
    }),
  );
});

export const markRead: RequestHandler = asyncHandler(async (request, response) => {
  const notification = await notificationService.readMyNotification(
    request.authenticatedUser!,
    String(request.params.notificationId ?? ""),
  );
  response.json(successEnvelope({ notification: presentNotification(notification) }));
});
