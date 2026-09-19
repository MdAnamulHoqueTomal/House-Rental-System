import { describe, expect, it } from "vitest";

import {
  deriveRefreshToken,
  generateOpaqueToken,
  generateRefreshTokenNonce,
  hashIdentifier,
  hashToken,
} from "../../src/utils/crypto";

describe("crypto utilities", () => {
  describe("generateOpaqueToken", () => {
    it("returns a 64-character hex string by default (32 bytes)", () => {
      const token = generateOpaqueToken();
      expect(token).toHaveLength(64);
      expect(token).toMatch(/^[0-9a-f]+$/);
    });

    it("produces different values on successive calls", () => {
      const a = generateOpaqueToken();
      const b = generateOpaqueToken();
      expect(a).not.toBe(b);
    });

    it("respects a custom byte length", () => {
      const token = generateOpaqueToken(16);
      expect(token).toHaveLength(32);
    });
  });

  describe("hashToken", () => {
    it("returns a 64-character hex string (SHA-256)", () => {
      const hash = hashToken("some-raw-token");
      expect(hash).toHaveLength(64);
      expect(hash).toMatch(/^[0-9a-f]+$/);
    });

    it("is deterministic for the same input", () => {
      expect(hashToken("abc")).toBe(hashToken("abc"));
    });

    it("produces different hashes for different tokens", () => {
      expect(hashToken("token-a")).not.toBe(hashToken("token-b"));
    });
  });

  describe("hashIdentifier", () => {
    it("returns a 64-character SHA-256 hex string", () => {
      const hash = hashIdentifier("127.0.0.1");
      expect(hash).toHaveLength(64);
    });

    it("is deterministic", () => {
      expect(hashIdentifier("127.0.0.1")).toBe(hashIdentifier("127.0.0.1"));
    });
  });

  describe("refresh credential derivation", () => {
    it("reconstructs the same credential from its session inputs", () => {
      const nonce = generateRefreshTokenNonce();
      const first = deriveRefreshToken("507f1f77bcf86cd799439011", nonce, "refresh-secret");
      const second = deriveRefreshToken("507f1f77bcf86cd799439011", nonce, "refresh-secret");

      expect(nonce).toMatch(/^[0-9a-f]{64}$/);
      expect(first).toBe(second);
      expect(first).not.toContain("refresh-secret");
    });

    it("binds credentials to both the session and server secret", () => {
      const nonce = generateRefreshTokenNonce();
      const token = deriveRefreshToken("507f1f77bcf86cd799439011", nonce, "refresh-secret");

      expect(deriveRefreshToken("507f1f77bcf86cd799439012", nonce, "refresh-secret")).not.toBe(token);
      expect(deriveRefreshToken("507f1f77bcf86cd799439011", nonce, "other-secret")).not.toBe(token);
    });
  });
});
