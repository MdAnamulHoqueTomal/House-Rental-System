import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/config/env.js", () => ({ env: { nodeEnv: "production" } }));

import { logError } from "../../src/middleware/request-logger.js";

describe("request logger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("does not emit untrusted exception messages or stacks", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const secretLikeMessage = "mongodb://USER:PASSWORD@example.invalid/private";

    logError(new Error(secretLikeMessage), "request-123");

    expect(consoleError).toHaveBeenCalledOnce();
    const serialized = String(consoleError.mock.calls[0]?.[0]);
    expect(serialized).not.toContain(secretLikeMessage);
    expect(JSON.parse(serialized)).toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      errorName: "Error",
      message: "request.failed",
      requestId: "request-123",
    });
  });
});
