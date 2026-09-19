import { describe, expect, it } from "vitest";

import { getPropertyReviewErrorMessage } from "../../src/controllers/properties/use-property-review-controller";

describe("getPropertyReviewErrorMessage", () => {
  it("maps permission and concurrent-review failures", () => {
    expect(getPropertyReviewErrorMessage({ error: { code: "FORBIDDEN" } })).toContain("permission");
    expect(getPropertyReviewErrorMessage({ error: { code: "PROPERTY_NOT_MODERATABLE" } })).toContain("already decided");
  });

  it("preserves a safe authoritative backend message", () => {
    expect(
      getPropertyReviewErrorMessage({ error: { code: "SERVICE_UNAVAILABLE", message: "Review is paused." } }),
    ).toBe("Review is paused.");
  });
});
