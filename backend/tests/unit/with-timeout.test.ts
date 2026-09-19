import { describe, expect, it, vi } from "vitest";

import { OperationTimeoutError, withTimeout } from "../../src/utils/with-timeout";

describe("withTimeout", () => {
  it("returns an operation result and clears its deadline", async () => {
    await expect(withTimeout(Promise.resolve("ready"), 100, "too slow")).resolves.toBe("ready");
  });

  it("rejects a stalled operation with a typed timeout error", async () => {
    vi.useFakeTimers();
    const result = withTimeout(new Promise<never>(() => undefined), 1_000, "Provider timed out.");
    const assertion = expect(result).rejects.toEqual(new OperationTimeoutError("Provider timed out."));

    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    vi.useRealTimers();
  });

  it("rejects invalid deadlines before waiting", async () => {
    await expect(withTimeout(Promise.resolve("unused"), 0, "invalid")).rejects.toThrow(
      "Timeout must be a positive integer.",
    );
  });
});
