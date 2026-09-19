import { describe, expect, it } from "vitest";

import { getPropertyModerationErrorMessage } from "../../src/controllers/properties/use-property-moderation-controller";

describe("getPropertyModerationErrorMessage", () => {
  it("maps protected workflow, permission, and concurrent-state failures", () => {
    expect(getPropertyModerationErrorMessage({ error: { code: "PROPERTY_ENFORCEMENT_RESTRICTED" } })).toContain(
      "active visit and Deal",
    );
    expect(getPropertyModerationErrorMessage({ error: { code: "FORBIDDEN" } })).toContain("authority");
    expect(getPropertyModerationErrorMessage({ error: { code: "PROPERTY_FLAG_DECISION_CONFLICT" } })).toContain(
      "Another reviewer",
    );
  });
});
