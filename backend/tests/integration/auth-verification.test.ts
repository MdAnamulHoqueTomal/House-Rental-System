import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sendVerificationEmail: vi.fn().mockResolvedValue({ ok: true }) }));

vi.mock("../../src/providers/smtp.provider", () => ({
  sendVerificationEmail: mocks.sendVerificationEmail,
}));

import { app } from "../../src/app";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";
import { UserModel } from "../../src/models/User";
import { hashToken } from "../../src/utils/crypto";

// Set required test environment variables
Object.assign(process.env, {
  ACCESS_TOKEN_SECRET: "test-access-secret-long-enough-for-hmac",
  ACCESS_TOKEN_TTL_MINUTES: "15",
  REFRESH_TOKEN_TTL_DAYS: "30",
  NODE_ENV: "test",
});

const BASE = "/api/v1/auth";

const registerPayload = {
  email: "verify@example.com",
  displayName: "Verify User",
  password: "Password123!",
  role: "CLIENT",
};

describe("Auth routes — email verification flow", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await stopTestDatabase();
    vi.restoreAllMocks();
  });

  describe("End-to-End Verification", () => {
    it("stores token hash on register and verifies with raw token", async () => {
      // 1. Register
      const registerRes = await request(app).post(`${BASE}/register`).send(registerPayload).expect(201);
      const userId = registerRes.body.data.userId;

      // 2. Fetch user directly from DB to get the hidden token hash
      const userBefore = await UserModel.findById(userId).select("+emailVerificationTokenHash").lean();
      expect(userBefore?.emailVerifiedAt).toBeNull();
      expect(userBefore?.emailVerificationTokenHash).toBeDefined();

      // We need the raw token to test the endpoint, but the service doesn't return it
      // in the HTTP response (it's fire-and-forget emailed).
      // Since we can't extract it easily, we'll manually seed a known token for the test.
      const knownRawToken = "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";
      const knownHash = hashToken(knownRawToken);

      await UserModel.findByIdAndUpdate(userId, {
        emailVerificationTokenHash: knownHash,
        emailVerificationTokenExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      // 3. Verify Email
      const verifyRes = await request(app).post(`${BASE}/verify-email`).send({ token: knownRawToken }).expect(200);

      expect(verifyRes.body.data.message).toContain("verified successfully");
      expect(verifyRes.body.data.user.emailVerifiedAt).toBeDefined();

      // 4. Check DB after verify
      const userAfter = await UserModel.findById(userId).select("+emailVerificationTokenHash").lean();
      expect(userAfter?.emailVerifiedAt).not.toBeNull();
      expect(userAfter?.emailVerificationTokenHash).toBeNull();
      expect(userAfter?.emailVerificationTokenExpiresAt).toBeNull();
    });

    it("rejects an invalid token with 400", async () => {
      const response = await request(app)
        .post(`${BASE}/verify-email`)
        .send({ token: "0000000000000000000000000000000000000000000000000000000000000000" })
        .expect(400);

      expect(response.body.error.code).toBe("INVALID_VERIFICATION_TOKEN");
    });

    it("rejects an expired token with 400", async () => {
      const knownRawToken = "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";
      const knownHash = hashToken(knownRawToken);

      await UserModel.create({
        email: "expired@example.com",
        displayName: "Expired User",
        passwordHash: "hash",
        role: "CLIENT",
        emailVerificationTokenHash: knownHash,
        // Set expiry in the past
        emailVerificationTokenExpiresAt: new Date(Date.now() - 1000),
      });

      const response = await request(app).post(`${BASE}/verify-email`).send({ token: knownRawToken }).expect(400);

      expect(response.body.error.code).toBe("INVALID_VERIFICATION_TOKEN");
      expect(response.body.error.message).toContain("expired");
    });

    it("rejects verification if already verified with 409", async () => {
      const knownRawToken = "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";
      const knownHash = hashToken(knownRawToken);

      await UserModel.create({
        email: "already@example.com",
        displayName: "Already Verified",
        passwordHash: "hash",
        role: "CLIENT",
        emailVerifiedAt: new Date(), // already verified
        emailVerificationTokenHash: knownHash,
        emailVerificationTokenExpiresAt: new Date(Date.now() + 100000),
      });

      const response = await request(app).post(`${BASE}/verify-email`).send({ token: knownRawToken }).expect(409);

      expect(response.body.error.code).toBe("ALREADY_VERIFIED");
    });
  });

  describe("POST /auth/resend-verification", () => {
    it("regenerates token and returns 200 for unverified user", async () => {
      const user = await UserModel.create({
        email: "resend@example.com",
        displayName: "Resend User",
        passwordHash: "hash",
        role: "CLIENT",
        emailVerificationTokenHash: "old-hash",
      });

      const response = await request(app)
        .post(`${BASE}/resend-verification`)
        .send({ email: "resend@example.com" })
        .expect(200);

      expect(response.body.data.message).toContain("sent");

      const userAfter = await UserModel.findById(user._id).select("+emailVerificationTokenHash").lean();
      expect(userAfter?.emailVerificationTokenHash).not.toBe("old-hash");
      expect(userAfter?.emailVerificationTokenHash).not.toBeNull();
    });

    it("returns 409 if already verified", async () => {
      await UserModel.create({
        email: "verified@example.com",
        displayName: "Verified",
        passwordHash: "hash",
        role: "CLIENT",
        emailVerifiedAt: new Date(),
      });

      const response = await request(app)
        .post(`${BASE}/resend-verification`)
        .send({ email: "verified@example.com" })
        .expect(409);

      expect(response.body.error.code).toBe("ALREADY_VERIFIED");
    });

    it("returns 404 for unknown email", async () => {
      const response = await request(app)
        .post(`${BASE}/resend-verification`)
        .send({ email: "unknown@example.com" })
        .expect(404);

      expect(response.body.error.code).toBe("USER_NOT_FOUND");
    });
  });
});
