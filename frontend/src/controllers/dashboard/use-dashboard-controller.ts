import { useQuery } from "@tanstack/react-query";

import { getDashboardOverview } from "../../models/api/dashboard.api";
import { queryKeys } from "../../models/query-keys";

/** Loads persisted role-scoped dashboard metrics and recent account activity. */
export function useDashboardController() {
  return useQuery({
    queryKey: queryKeys.dashboard.overview(),
    queryFn: ({ signal }) => getDashboardOverview(signal),
  });
}
