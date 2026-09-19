import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiRequestError } from "../../models/api/api-client";
import {
  confirmVisitTime,
  getMyVisits,
  recordClientBookingIntent,
  updateVisitAvailability,
  type VisitRecord,
  withdrawVisit,
} from "../../models/api/visit.api";
import { queryKeys } from "../../models/query-keys";

export type { VisitRecord };

/** Coordinates participant-scoped visit history and the Client-only pending withdrawal action. */
export function useMyVisitsController() {
  const queryClient = useQueryClient();
  const visits = useQuery({
    queryKey: queryKeys.visits.mine(),
    queryFn: ({ signal }) => getMyVisits(signal),
  });
  const withdraw = useMutation({
    mutationFn: withdrawVisit,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.visits.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
  });

  const submitAvailability = useMutation({
    mutationFn: updateVisitAvailability,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.visits.mine() });
    },
  });

  const confirmTime = useMutation({
    mutationFn: confirmVisitTime,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.visits.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
    // A stale or rejected confirmation means the Owner's offer changed; reload it so the Client sees the latest times.
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.visits.mine() }),
  });

  const requestBookingIntent = useMutation({
    mutationFn: recordClientBookingIntent,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.visits.mine() });
    },
  });

  return {
    visits,
    withdraw,
    submitAvailability,
    confirmTime,
    requestBookingIntent,
    withdrawError: withdraw.isError ? visitErrorMessage(withdraw.error) : null,
    availabilityError: submitAvailability.isError ? visitErrorMessage(submitAvailability.error) : null,
    /** Visit the last availability submission targeted, so its outcome renders on that card only. */
    availabilityTarget: submitAvailability.variables?.visitId ?? null,
    availabilitySaved: submitAvailability.isSuccess,
    confirmTimeError: confirmTime.isError ? visitErrorMessage(confirmTime.error) : null,
    confirmTimeTarget: confirmTime.variables?.visitId ?? null,
    bookingIntentError: requestBookingIntent.isError ? visitErrorMessage(requestBookingIntent.error) : null,
  };
}

export function visitErrorMessage(error: unknown) {
  if (!(error instanceof ApiRequestError)) return "The visit action could not be completed. Please try again.";
  switch (error.error.code) {
    case "VISIT_LIMIT_REACHED":
      return "Your monthly visit-request limit has been reached.";
    case "VISIT_ALREADY_ACTIVE":
      return "You already have an active request for this property.";
    case "PROPERTY_UNAVAILABLE":
      return "This property is already reserved or no longer available.";
    case "VERIFICATION_REQUIRED":
      return "Approved Client verification is required before requesting a visit.";
    case "VISIT_TRANSITION_CONFLICT":
    case "VISIT_NOT_WITHDRAWABLE":
      return "The visit status changed. Refresh the page before trying again.";
    case "VISIT_BOOKING_INTENT_LOCKED":
      return "Booking intent can be recorded only after the visit occurred and before an outcome is recorded.";
    case "PROPERTY_ALREADY_BOOKED":
      return "Sorry, this property is no longer available. Another client has already booked it.";
    case "VISIT_AVAILABILITY_INVALID":
      // The server names the exact problem (for example which window is under the 24-hour notice) — keep it.
      return error.error.message || "One or more availability windows are invalid. Check times and timezone.";
    case "VISIT_AVAILABILITY_STALE":
      return "Availability was updated by another participant. Refresh and try again.";
    case "VISIT_AVAILABILITY_LOCKED":
    case "VIEWING_SLOT_SELECTION_LOCKED":
      return "Availability can no longer be changed for this visit.";
    case "VISIT_OWNER_AVAILABILITY_REQUIRED":
      return "The Owner has not shared any available times yet.";
    case "VISIT_TIME_NOT_OFFERED":
      return "That time is no longer inside the Owner's availability. The list has been refreshed — choose another time.";
    case "VISIT_AVAILABILITY_REQUIRED":
      return "Both participants must submit availability before the date can be confirmed.";
    case "VISIT_TIME_NOT_MUTUAL":
      return "The selected time is not in the current mutual overlap. Refresh candidates.";
    case "FORBIDDEN":
      return "Your account does not have permission for this visit action.";
    default:
      return error.error.message;
  }
}
