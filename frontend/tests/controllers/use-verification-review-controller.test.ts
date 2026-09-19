import { describe, expect, it } from "vitest";

import { getVerificationReviewErrorMessage } from "../../src/controllers/verification/use-verification-review-controller";

describe("getVerificationReviewErrorMessage", () => {
  it("does not expose unknown backend errors to a reviewer", () => {
    expect(getVerificationReviewErrorMessage({ error: { code: "PROVIDER_SECRET_FAILURE" } })).toBe(
      "The verification action could not be completed. Please refresh the queue and try again.",
    );
  });

  it("keeps applicant lifecycle exceptions out of reviewer decisions", () => {
    expect(getVerificationReviewErrorMessage({ error: { code: "VERIFICATION_NOT_ACTIONABLE" } })).toContain(
      "integrity exception",
    );
  });
});
