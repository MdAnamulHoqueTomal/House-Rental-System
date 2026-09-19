import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import { useAuthContext } from "../../app/AuthContext";
import { getPublicProperty } from "../../models/api/property.api";
import type { PublicViewingSlotDto } from "@rental/contracts";
import { ApiRequestError } from "../../models/api/api-client";
import { getMyVisits, requestPropertyVisit } from "../../models/api/visit.api";
import { queryKeys } from "../../models/query-keys";
import { visitErrorMessage } from "../visits/use-my-visits-controller";

/** Loads one backend-authorized public listing from the route identifier. */
export function usePublicPropertyController() {
  const { propertyId = "" } = useParams<{ propertyId: string }>();
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const property = useQuery({
    queryKey: queryKeys.properties.publicDetail(propertyId),
    queryFn: ({ signal }) => getPublicProperty(propertyId, signal),
    enabled: propertyId.length > 0,
    staleTime: 30_000,
  });
  const errorState = property.isError
    ? property.error instanceof ApiRequestError && property.error.status !== 404
      ? { kind: "recoverable" as const, message: property.error.error.message }
      : { kind: "unavailable" as const }
    : null;
  const myVisits = useQuery({
    queryKey: queryKeys.visits.mine(),
    queryFn: ({ signal }) => getMyVisits(signal),
    enabled: user?.role === "CLIENT",
  });
  const requestVisit = useMutation({
    mutationFn: (slot?: PublicViewingSlotDto) =>
      requestPropertyVisit(propertyId, slot ? { slotId: slot.id, expectedSlotRevision: slot.revision } : undefined),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.visits.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
  });
  const hasActiveRequest =
    requestVisit.isSuccess ||
    myVisits.data?.visits.some(
      (visit) =>
        visit.propertyId === propertyId &&
        ["PENDING", "DATE_CONFIRMED", "AGENT_ASSIGNED", "VISITED"].includes(visit.status),
    ) === true;

  return {
    user,
    propertyId,
    property,
    errorState,
    myVisits,
    requestVisit,
    hasActiveRequest,
    requestError: requestVisit.isError ? visitErrorMessage(requestVisit.error) : null,
  };
}
