import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ApiRequestError } from "../../models/api/api-client";
import { verifyDealPayment } from "../../models/api/payment.api";
import { queryKeys } from "../../models/query-keys";

/**
 * Checks a Deal's payment with the gateway and refreshes every view that shows the Deal's state.
 *
 * The browser redirect after paying is never trusted; only the server's own check with SSLCommerz can complete a Deal.
 */
export function useVerifyPaymentController() {
  const queryClient = useQueryClient();
  const verify = useMutation({
    mutationFn: (dealId: string) => verifyDealPayment(dealId),
    onSuccess: async (result) => {
      if (!result.confirmed) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.deals.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.visits.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
  });

  return { verify, verifyMessage: verifyMessage(verify.data, verify.isError ? verify.error : null) };
}

export function verifyMessage(
  result: { confirmed: boolean; providerStatus: string | null } | undefined,
  error: unknown,
): string | null {
  if (error) {
    if (error instanceof ApiRequestError && error.error.code === "PAYMENT_VALIDATION_UNAVAILABLE") {
      return "The payment provider could not be reached to check your payment. Please try again shortly.";
    }
    return "Your payment status could not be checked. Please try again.";
  }
  if (!result || result.confirmed) return null;
  if (result.providerStatus === "MISMATCH") {
    return "A payment was found but it does not match this Deal's agreed rent, so it was not applied. Please contact support.";
  }
  return "No completed payment was found for this Deal yet. If you just paid, wait a moment and check again.";
}
