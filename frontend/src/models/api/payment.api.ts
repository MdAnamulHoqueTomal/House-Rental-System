import { apiRequest } from "./api-client";

export interface CheckoutInitiationResult {
  paymentId: string;
  redirectUrl: string;
  expiresAt: string;
}

export const initiateDealCheckout = (input: { dealId: string; expectedDealRevision: number; idempotencyKey: string }) =>
  apiRequest<CheckoutInitiationResult>(`/deals/${input.dealId}/checkout`, {
    method: "POST",
    body: JSON.stringify({
      expectedDealRevision: input.expectedDealRevision,
      idempotencyKey: input.idempotencyKey,
    }),
  });

export interface DealPaymentCheckResult {
  confirmed: boolean;
  dealStatus: string;
  providerStatus: string | null;
}

/** Asks the server to check the Deal's payment directly with SSLCommerz and complete the Deal if it was paid. */
export const verifyDealPayment = (dealId: string) =>
  apiRequest<DealPaymentCheckResult>(`/deals/${dealId}/verify-payment`, { method: "POST" });
