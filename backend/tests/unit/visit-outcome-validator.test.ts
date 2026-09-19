import { describe, expect, it } from "vitest";

import { recordVisitOutcomeSchema } from "../../src/validators/visit.validator";

const reason = "Successful visit outcome verified by operations";

describe("recordVisitOutcomeSchema (rent-only Deals)", () => {
  it("accepts a successful outcome with only the agreed rent", () => {
    const result = recordVisitOutcomeSchema.safeParse({
      outcome: "DEAL_SUCCESSFUL",
      agreedRentAmountMinor: 1_200_000,
      reason,
    });

    expect(result.success).toBe(true);
  });

  it("no longer accepts an advance amount at all", () => {
    const result = recordVisitOutcomeSchema.safeParse({
      outcome: "DEAL_SUCCESSFUL",
      agreedRentAmountMinor: 1_200_000,
      advanceAmountMinor: 500_000,
      reason,
    });

    expect(result.success).toBe(false);
  });

  it("requires the agreed rent for a successful outcome", () => {
    const result = recordVisitOutcomeSchema.safeParse({ outcome: "DEAL_SUCCESSFUL", reason });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["agreedRentAmountMinor"]);
  });

  it("rejects a non-positive or fractional rent", () => {
    for (const agreedRentAmountMinor of [0, -1, 100.5]) {
      expect(
        recordVisitOutcomeSchema.safeParse({ outcome: "DEAL_SUCCESSFUL", agreedRentAmountMinor, reason }).success,
      ).toBe(false);
    }
  });

  it("allows a failed outcome only without financial terms", () => {
    expect(recordVisitOutcomeSchema.safeParse({ outcome: "DEAL_FAILED", reason }).success).toBe(true);
    expect(
      recordVisitOutcomeSchema.safeParse({ outcome: "DEAL_FAILED", agreedRentAmountMinor: 1_200_000, reason }).success,
    ).toBe(false);
  });
});
