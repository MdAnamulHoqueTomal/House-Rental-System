import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import { getDashboardOverview } from "../services/dashboard.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentNotification } from "../views/notification.view.js";

export const overview: RequestHandler = asyncHandler(async (request, response) => {
  const dashboard = await getDashboardOverview(request.authenticatedUser!);
  response.json(
    successEnvelope({
      role: dashboard.role,
      metrics: dashboard.metrics,
      recentNotifications: dashboard.recentNotifications.map(presentNotification),
    }),
  );
});
