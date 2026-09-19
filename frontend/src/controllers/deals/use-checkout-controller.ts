import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ApiRequestError } from "../../models/api/api-client";
import { initiateDealCheckout } from "../../models/api/payment.api";
import { queryKeys } from "../../models/query-keys";

/** Initiates SSLCommerz checkout for the Client's own Deal and redirects the browser on success. */
export function useCheckoutController() {
  const queryClient = useQueryClient();
  const checkout = useMutation({
    mutationFn: initiateDealCheckout,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.deals.mine() });
      window.location.href = result.redirectUrl;
    },
  });

  return { checkout, checkoutError: checkout.isError ? checkoutErrorMessage(checkout.error) : null };
}

export function checkoutErrorMessage(error: unknown) {
  if (!(error instanceof ApiRequestError)) return "The payment could not be started. Please try again.";
  switch (error.error.code) {
    case "DEAL_NOT_PAYABLE":
      return "This Deal is no longer awaiting payment. Refresh and try again.";
    case "DEAL_ALREADY_PAID":
      return "This Deal's rent payment has already been confirmed.";
    case "PAYMENT_NOT_RETRYABLE":
      return "This payment attempt can no longer be retried.";
    case "PAYMENT_INITIATION_LIMIT_REACHED":
      return "Too many payment attempts for this Deal. Try again later.";
    case "PAYMENT_NOT_CONFIGURED":
      return "Online payment is not available on this platform yet. Please contact support — your Deal is safe and still unpaid.";
    case "PAYMENT_GATEWAY_REJECTED":
      return "The payment provider could not start this payment. Please contact support — your Deal is safe and still unpaid.";
    case "PAYMENT_GATEWAY_UNAVAILABLE":
      return "The payment gateway is temporarily unavailable. Please try again shortly.";
    case "FORBIDDEN":
      return "Only the Client on this Deal can pay its rent.";
    case "NOT_FOUND":
      return "Deal not found.";
    default:
      return error.error.message;
  }
}
