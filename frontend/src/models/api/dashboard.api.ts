import type { DashboardOverviewDto } from "@rental/contracts";

import { apiRequest } from "./api-client";

/** Loads the authenticated user's server-authorized dashboard projection. */
export const getDashboardOverview = (signal: AbortSignal | null = null) =>
  apiRequest<DashboardOverviewDto>("/dashboard", { signal });
