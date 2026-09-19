import { useQuery } from "@tanstack/react-query";

import { getMyDeals } from "../../models/api/visit.api";
import { queryKeys } from "../../models/query-keys";

/** Loads only Deals belonging to the authenticated Client or House Owner. */
export function useMyDealsController() {
  return useQuery({
    queryKey: queryKeys.deals.mine(),
    queryFn: ({ signal }) => getMyDeals(signal),
  });
}
