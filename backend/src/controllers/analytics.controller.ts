import type { SuperAdminAnalyticsDrilldownQueryDto, SuperAdminAnalyticsQueryDto } from "@rental/contracts";
import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import {
  getSuperAdminAnalyticsBookingsDrilldown,
  getSuperAdminAnalyticsSummary,
} from "../services/analytics.service.js";
import { successEnvelope } from "../utils/envelopes.js";

/** Aggregate-only platform analytics — no participant identity data, safe behind `requireSuperAdmin` alone. */
export const summary: RequestHandler = asyncHandler(async (request, response) => {
  const query = response.locals.validatedQuery as SuperAdminAnalyticsQueryDto;
  const result = await getSuperAdminAnalyticsSummary(query);
  response.json(successEnvelope(result));
});

/** Paginated identity/financial booking drill-down — Super Admin only. */
export const bookingsDrilldown: RequestHandler = asyncHandler(async (request, response) => {
  const query = response.locals.validatedQuery as SuperAdminAnalyticsDrilldownQueryDto;
  const result = await getSuperAdminAnalyticsBookingsDrilldown(query);
  response.json(successEnvelope(result));
});
