import { describe, expect, it } from "vitest";

import { ApiRequestError } from "../../src/models/api/api-client";
import { checkoutErrorMessage } from "../../src/controllers/deals/use-checkout-controller";

const apiError = (code: string, status = 502) =>
  new ApiRequestError({ error: { code, message: "Server message.", details: [], requestId: "r1" } }, status);

describe("checkoutErrorMessage", () => {
  it("tells a Client the platform's payment setup is incomplete, not that the gateway is down", () => {
    const message = checkoutErrorMessage(apiError("PAYMENT_NOT_CONFIGURED", 503));

    expect(message).toMatch(/not available on this platform yet/);
    expect(message).toMatch(/still unpaid/);
    expect(message).not.toMatch(/gateway/i);
  });

  it("does not tell a Client to retry shortly when the provider refused the payment", () => {
    const message = checkoutErrorMessage(apiError("PAYMENT_GATEWAY_REJECTED"));

    expect(message).toMatch(/could not start this payment/);
    expect(message).toMatch(/contact support/);
    expect(message).not.toMatch(/try again shortly|temporarily/i);
  });

  it("keeps a retry-shortly message for a genuine gateway outage", () => {
    expect(checkoutErrorMessage(apiError("PAYMENT_GATEWAY_UNAVAILABLE"))).toMatch(/gateway is temporarily unavailable/);
  });

  it("falls back to a safe generic message for non-API failures", () => {
    expect(checkoutErrorMessage(new Error("boom"))).toBe("The payment could not be started. Please try again.");
  });
});
