import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";
import * as authService from "../../src/services/auth.service";

const TEST_ENV = {
  ACCESS_TOKEN_SECRET: "test-access-secret-long-enough-to-be-valid",
  ACCESS_TOKEN_TTL_MINUTES: "15",
  REFRESH_TOKEN_TTL_DAYS: "30",
};

// Inject test env before imports that read env at module level
Object.assign(process.env, TEST_ENV);

const validRegisterInput = {
  email: "test@example.com",
  displayName: "Test User",
  password: "SecurePass123",
  role: "CLIENT" as const,
};

const sessionMeta = { ipAddress: "127.0.0.1", userAgent: "vitest/1.0" };

describe("auth.service", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe("register", () => {
    it("creates a user and returns a userId", async () => {
      const result = await authService.register(validRegisterInput);
      expect(result.userId).toBeDefined();
      expect(typeof result.userId).toBe("string");
    });

    it("throws 409 when email is already registered", async () => {
      await authService.register(validRegisterInput);
      await expect(authService.register(validRegisterInput)).rejects.toMatchObject({
        status: 409,
        code: "EMAIL_ALREADY_REGISTERED",
      });
    });
  });

  describe("login", () => {
    it("throws 401 for non-existent email (timing-safe)", async () => {
      await expect(
        authService.login({ email: "nope@example.com", password: "anything" }, sessionMeta),
      ).rejects.toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });
    });

    it("throws 401 for wrong password", async () => {
      await authService.register(validRegisterInput);
      await expect(
        authService.login({ email: validRegisterInput.email, password: "wrong-password" }, sessionMeta),
      ).rejects.toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });
    });

    it("throws 403 when email is not verified", async () => {
      await authService.register(validRegisterInput);
      await expect(
        authService.login({ email: validRegisterInput.email, password: validRegisterInput.password }, sessionMeta),
      ).rejects.toMatchObject({ status: 403, code: "EMAIL_NOT_VERIFIED" });
    });

    it("returns tokens for a verified user", async () => {
      // Register and manually verify the email for this test
      const { userId } = await authService.register(validRegisterInput);
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const result = await authService.login(
        { email: validRegisterInput.email, password: validRegisterInput.password },
        sessionMeta,
      );

      expect(result.tokens.accessToken).toBeDefined();
      expect(result.tokens.refreshToken).toBeDefined();
      expect(result.tokens.expiresAt).toBeInstanceOf(Date);
    });
  });

  describe("refresh + replay detection", () => {
    it("rotates the session and returns new tokens", async () => {
      const { userId } = await authService.register(validRegisterInput);
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const { tokens: firstTokens } = await authService.login(
        { email: validRegisterInput.email, password: validRegisterInput.password },
        sessionMeta,
      );

      const { tokens: newTokens } = await authService.refresh(firstTokens.refreshToken, sessionMeta);
      expect(newTokens.accessToken).toBeDefined();
      expect(newTokens.refreshToken).not.toBe(firstTokens.refreshToken);
    });

    it("returns one replacement for concurrent same-client refreshes", async () => {
      const { userId } = await authService.register(validRegisterInput);
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const { tokens } = await authService.login(
        { email: validRegisterInput.email, password: validRegisterInput.password },
        sessionMeta,
      );

      const [first, duplicate] = await Promise.all([
        authService.refresh(tokens.refreshToken, sessionMeta),
        authService.refresh(tokens.refreshToken, sessionMeta),
      ]);

      expect(duplicate.tokens.refreshToken).toBe(first.tokens.refreshToken);
      expect(duplicate.tokens.accessToken).not.toBe(first.tokens.accessToken);
    });

    it("revokes the session family when a used token comes from another client", async () => {
      const { userId } = await authService.register(validRegisterInput);
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const { tokens } = await authService.login(
        { email: validRegisterInput.email, password: validRegisterInput.password },
        sessionMeta,
      );

      await authService.refresh(tokens.refreshToken, sessionMeta);

      await expect(
        authService.refresh(tokens.refreshToken, { ...sessionMeta, userAgent: "attacker/1.0" }),
      ).rejects.toMatchObject({
        status: 401,
        code: "SESSION_REPLAYED",
      });
    });

    it("revokes the session family when same-client reuse is outside the grace window", async () => {
      const { userId } = await authService.register(validRegisterInput);
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const { tokens } = await authService.login(
        { email: validRegisterInput.email, password: validRegisterInput.password },
        sessionMeta,
      );
      await authService.refresh(tokens.refreshToken, sessionMeta);

      const { hashToken } = await import("../../src/utils/crypto");
      const { SessionModel } = await import("../../src/models/Session");
      await SessionModel.findOneAndUpdate(
        { tokenHash: hashToken(tokens.refreshToken) },
        { $set: { revokedAt: new Date(Date.now() - 6_000) } },
      );

      await expect(authService.refresh(tokens.refreshToken, sessionMeta)).rejects.toMatchObject({
        status: 401,
        code: "SESSION_REPLAYED",
      });
    });

    it("throws SESSION_INVALID for unknown tokens", async () => {
      await expect(authService.refresh("00".repeat(32), sessionMeta)).rejects.toMatchObject({
        status: 401,
        code: "SESSION_INVALID",
      });
    });
  });

  describe("logout", () => {
    it("is idempotent — does not throw for missing or empty token", async () => {
      await expect(authService.logout("")).resolves.toBeUndefined();
      await expect(authService.logout("00".repeat(32))).resolves.toBeUndefined();
    });

    it("revokes the active session", async () => {
      const { userId } = await authService.register(validRegisterInput);
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const { tokens } = await authService.login(
        { email: validRegisterInput.email, password: validRegisterInput.password },
        sessionMeta,
      );

      await authService.logout(tokens.refreshToken);

      // After logout, refreshing with that token should fail (SESSION_INVALID, not replayed)
      await expect(authService.refresh(tokens.refreshToken, sessionMeta)).rejects.toMatchObject({
        status: 401,
      });
    });
  });
});
