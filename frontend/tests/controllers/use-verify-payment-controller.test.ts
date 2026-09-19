import { describe, expect, it } from "vitest";

import { ApiRequestError } from "../../src/models/api/api-client";
import { verifyMessage } from "../../src/controllers/deals/use-verify-payment-controller";

describe("verifyMessage", () => {
  it("is silent when the Deal was confirmed, because the Deal itself now shows as completed", () => {
    expect(verifyMessage({ confirmed: true, providerStatus: "VALID" }, null)).toBeNull();
    expect(verifyMessage(undefined, null)).toBeNull();
  });

  it("says no payment was found yet without claiming the Deal is unpaid forever", () => {
    expect(verifyMessage({ confirmed: false, providerStatus: "NOT_FOUND" }, null)).toMatch(
      /No completed payment was found/,
    );
  });

  it("escalates a payment that does not match the agreed rent", () => {
    expect(verifyMessage({ confirmed: false, providerStatus: "MISMATCH" }, null)).toMatch(/contact support/);
  });

  it("distinguishes an unreachable provider from other failures", () => {
    const outage = new ApiRequestError(
      { error: { code: "PAYMENT_VALIDATION_UNAVAILABLE", message: "x", details: [], requestId: "r" } },
      502,
    );
    expect(verifyMessage(undefined, outage)).toMatch(/could not be reached/);
    expect(verifyMessage(undefined, new Error("boom"))).toMatch(/could not be checked/);
  });
});
