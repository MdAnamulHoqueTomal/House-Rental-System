import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const sendPasswordResetEmailMock = vi.hoisted(() => vi.fn());

vi.mock("../../src/providers/smtp.provider", () => ({
  sendPasswordResetEmail: sendPasswordResetEmailMock,
  sendVerificationEmail: vi.fn().mockResolvedValue({ ok: true }),
}));

import { app } from "../../src/app";
import { UserModel } from "../../src/models/User";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";
import { hashToken } from "../../src/utils/crypto";

Object.assign(process.env, {
  ACCESS_TOKEN_SECRET: "test-access-secret-must-be-at-least-thirty-two-characters-long",
  REFRESH_TOKEN_SECRET: "test-refresh-secret-must-be-at-least-thirty-two-characters-long",
  NODE_ENV: "test",
});

const BASE = "/api/v1/auth";
const originalPassword = "OriginalPassword123!";
const replacementPassword = "ReplacementPassword123!";

/** Creates an active, verified user eligible for a password-reset email. */
async function createVerifiedUser(email = "reset@example.com") {
  return UserModel.create({
    email,
    displayName: "Password Reset User",
    passwordHash: await bcrypt.hash(originalPassword, 12),
    role: "CLIENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
  });
}

describe("Auth routes — password reset", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
    sendPasswordResetEmailMock.mockReset();
    sendPasswordResetEmailMock.mockResolvedValue({ ok: true, messageId: "test-password-reset" });
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("returns the same generic response for known and unknown email addresses", async () => {
    await createVerifiedUser();
    sendPasswordResetEmailMock.mockResolvedValue({ ok: true, messageId: "test-password-reset" });

    const known = await request(app).post(`${BASE}/forgot-password`).send({ email: "reset@example.com" }).expect(200);
    const unknown = await request(app)
      .post(`${BASE}/forgot-password`)
      .send({ email: "unknown@example.com" })
      .expect(200);

    expect(known.body.data.message).toBe(unknown.body.data.message);
    expect(known.body.data).not.toHaveProperty("token");
    expect(known.body.data).not.toHaveProperty("rawPasswordResetToken");
    expect(sendPasswordResetEmailMock).toHaveBeenCalledTimes(1);
  });

  it("stores only a token hash, resets the password, consumes the token, and revokes all sessions", async () => {
    await createVerifiedUser();
    sendPasswordResetEmailMock.mockResolvedValue({ ok: true, messageId: "test-password-reset" });

    const loginResponse = await request(app)
      .post(`${BASE}/login`)
      .send({ email: "reset@example.com", password: originalPassword })
      .expect(200);
    const priorCookie = loginResponse.headers["set-cookie"] as unknown as string[];

    await request(app).post(`${BASE}/forgot-password`).send({ email: "reset@example.com" }).expect(200);

    const rawToken = sendPasswordResetEmailMock.mock.calls[0]?.[2];
    expect(rawToken).toMatch(/^[0-9a-f]{64}$/);

    const beforeReset = await UserModel.findOne({ email: "reset@example.com" })
      .select("+passwordResetTokenHash")
      .lean();
    expect(beforeReset?.passwordResetTokenHash).toBe(hashToken(rawToken));
    expect(beforeReset?.passwordResetTokenHash).not.toBe(rawToken);
    expect(beforeReset?.passwordResetTokenExpiresAt).toBeInstanceOf(Date);

    const resetResponse = await request(app)
      .post(`${BASE}/reset-password`)
      .send({ token: rawToken, password: replacementPassword })
      .expect(200);
    expect(resetResponse.body.data.message).toContain("password has been reset");
    expect(resetResponse.headers["set-cookie"]).toBeDefined();

    const afterReset = await UserModel.findOne({ email: "reset@example.com" }).select("+passwordResetTokenHash").lean();
    expect(afterReset?.passwordResetTokenHash).toBeNull();
    expect(afterReset?.passwordResetTokenExpiresAt).toBeNull();

    await request(app)
      .post(`${BASE}/refresh`)
      .set("Cookie", Array.isArray(priorCookie) ? priorCookie : [priorCookie])
      .expect(401);
    await request(app)
      .post(`${BASE}/login`)
      .send({ email: "reset@example.com", password: originalPassword })
      .expect(401);
    await request(app)
      .post(`${BASE}/login`)
      .send({ email: "reset@example.com", password: replacementPassword })
      .expect(200);

    await request(app).post(`${BASE}/reset-password`).send({ token: rawToken, password: originalPassword }).expect(400);
  });

  it("rejects expired reset tokens without changing the password", async () => {
    const user = await createVerifiedUser("expired-reset@example.com");
    const rawToken = "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";

    await UserModel.findByIdAndUpdate(user._id, {
      passwordResetTokenHash: hashToken(rawToken),
      passwordResetTokenExpiresAt: new Date(Date.now() - 1_000),
    });

    const response = await request(app)
      .post(`${BASE}/reset-password`)
      .send({ token: rawToken, password: replacementPassword })
      .expect(400);

    expect(response.body.error.code).toBe("INVALID_PASSWORD_RESET_TOKEN");
    await request(app)
      .post(`${BASE}/login`)
      .send({ email: "expired-reset@example.com", password: originalPassword })
      .expect(200);
  });

  it("does not reveal delivery failures to the requester", async () => {
    await createVerifiedUser("delivery@example.com");
    sendPasswordResetEmailMock.mockResolvedValue({ ok: false, error: "mail provider unavailable" });

    const response = await request(app)
      .post(`${BASE}/forgot-password`)
      .send({ email: "delivery@example.com" })
      .expect(200);

    expect(response.body.data.message).toContain("If an eligible account exists");
  });
});
