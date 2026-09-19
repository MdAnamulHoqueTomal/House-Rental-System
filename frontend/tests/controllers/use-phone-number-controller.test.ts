import { describe, expect, it } from "vitest";

import { phoneNumberErrorMessage } from "../../src/controllers/auth/use-phone-number-controller";
import { ApiRequestError } from "../../src/models/api/api-client";

const apiError = (code: string, message = "Server message.", status = 409) =>
  new ApiRequestError({ error: { code, message, details: [], requestId: "r1" } }, status);

describe("phoneNumberErrorMessage", () => {
  it("explains that a pending verification case blocks a number change", () => {
    expect(phoneNumberErrorMessage(apiError("PHONE_CHANGE_BLOCKED_PENDING_REVIEW"))).toMatch(/awaiting review/);
  });

  it("asks the user to refresh after a concurrent profile change", () => {
    expect(phoneNumberErrorMessage(apiError("PROFILE_UPDATE_CONFLICT"))).toMatch(/Refresh/);
  });

  it("keeps a safe server message for other API errors and a generic one for non-API failures", () => {
    expect(phoneNumberErrorMessage(apiError("VALIDATION_FAILED", "Enter a valid phone number."))).toBe(
      "Enter a valid phone number.",
    );
    expect(phoneNumberErrorMessage(new Error("boom"))).toMatch(/could not be saved/);
  });
});
