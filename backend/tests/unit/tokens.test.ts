import { describe, expect, it } from "vitest";

import { signAccessToken, verifyAccessToken } from "../../src/utils/tokens";

const SECRET = "test-secret-key-that-is-long-enough";

describe("JWT token utilities", () => {
  describe("signAccessToken + verifyAccessToken", () => {
    it("signs and verifies a valid token", () => {
      const payload = { sub: "507f1f77bcf86cd799439011", role: "CLIENT" as const, jti: "test-jti" };
      const token = signAccessToken(payload, SECRET, 15);
      const decoded = verifyAccessToken(token, SECRET);

      expect(decoded.sub).toBe(payload.sub);
      expect(decoded.role).toBe(payload.role);
      expect(decoded.jti).toBe(payload.jti);
      expect(decoded.iss).toBe("rental-platform");
      expect(decoded.aud).toBe("rental-platform-api");
    });

    it("throws on wrong secret", () => {
      const token = signAccessToken({ sub: "id", role: "CLIENT" as const, jti: "x" }, SECRET, 15);
      expect(() => verifyAccessToken(token, "wrong-secret")).toThrow();
    });

    it("throws on expired token (0-minute TTL trick)", async () => {
      // Sign with 1ms effective TTL by adjusting iat manually — use short enough TTL
      // vitest runs fast, so we sign with -1 minutes to force immediate expiry
      const token = signAccessToken(
        { sub: "id", role: "CLIENT" as const, jti: "x" },
        SECRET,
        -1, // expired immediately
      );
      expect(() => verifyAccessToken(token, SECRET)).toThrow();
    });

    it("throws on tampered payload", () => {
      const [header, , sig] = signAccessToken({ sub: "id", role: "CLIENT" as const, jti: "x" }, SECRET, 15).split(".");
      const tamperedPayload = Buffer.from(JSON.stringify({ sub: "attacker" })).toString("base64url");
      const tampered = `${header}.${tamperedPayload}.${sig}`;
      expect(() => verifyAccessToken(tampered, SECRET)).toThrow();
    });
  });
});
