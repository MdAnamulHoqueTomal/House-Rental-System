import { describe, expect, it } from "vitest";

import {
  generatePasswordResetToken,
  generateVerificationToken,
  PASSWORD_RESET_TOKEN_TTL_MS,
} from "../../src/utils/verification-token";
import { hashToken } from "../../src/utils/crypto";

describe("verification-token utilities", () => {
  describe("generateVerificationToken", () => {
    it("returns a 64-character hex rawToken and its SHA-256 hash", () => {
      const { rawToken, hash, expiresAt } = generateVerificationToken();

      expect(rawToken).toHaveLength(64);
      expect(rawToken).toMatch(/^[0-9a-f]+$/);

      expect(hash).toHaveLength(64);
      expect(hash).toMatch(/^[0-9a-f]+$/);
      expect(hash).not.toBe(rawToken);
      expect(hash).toBe(hashToken(rawToken));

      expect(expiresAt).toBeInstanceOf(Date);
    });

    it("sets expiry to approximately 24 hours in the future", () => {
      const before = Date.now();
      const { expiresAt } = generateVerificationToken();

      const expectedMs = 24 * 60 * 60 * 1000;
      const actualMs = expiresAt.getTime() - before;

      // Should be within a few milliseconds of 24h
      expect(actualMs).toBeGreaterThanOrEqual(expectedMs - 100);
      expect(actualMs).toBeLessThanOrEqual(expectedMs + 100);
    });

    it("generates unique tokens on successive calls", () => {
      const a = generateVerificationToken();
      const b = generateVerificationToken();
      expect(a.rawToken).not.toBe(b.rawToken);
      expect(a.hash).not.toBe(b.hash);
    });
  });

  describe("generatePasswordResetToken", () => {
    it("returns a distinct hashed 64-character token that expires in one hour", () => {
      const before = Date.now();
      const { rawToken, hash, expiresAt } = generatePasswordResetToken();

      expect(rawToken).toMatch(/^[0-9a-f]{64}$/);
      expect(hash).toBe(hashToken(rawToken));
      expect(hash).not.toBe(rawToken);
      expect(expiresAt.getTime() - before).toBeGreaterThanOrEqual(PASSWORD_RESET_TOKEN_TTL_MS - 100);
      expect(expiresAt.getTime() - before).toBeLessThanOrEqual(PASSWORD_RESET_TOKEN_TTL_MS + 100);
    });
  });
});
