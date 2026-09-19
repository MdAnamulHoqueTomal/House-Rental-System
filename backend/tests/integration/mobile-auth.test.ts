import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

Object.assign(process.env, {
  ACCESS_TOKEN_SECRET: "test-access-secret-long-enough-for-hmac",
  ACCESS_TOKEN_TTL_MINUTES: "15",
  REFRESH_TOKEN_TTL_DAYS: "30",
  NODE_ENV: "test",
});

const BASE = "/api/v1/auth";
const MOBILE = `${BASE}/mobile`;

const registerPayload = {
  email: "mobile-test@example.com",
  displayName: "Mobile Tester",
  password: "Password123!",
  role: "CLIENT" as const,
};

async function registerAndVerify() {
  const res = await request(app).post(`${BASE}/register`).send(registerPayload);
  const userId = res.body.data.userId as string;
  const { UserModel } = await import("../../src/models/User");
  await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });
  return userId;
}

// Returns a supertest request — NOT a Promise, so .expect() is chainable
function mobileLoginRequest() {
  return request(app)
    .post(`${MOBILE}/login`)
    .send({ email: registerPayload.email, password: registerPayload.password });
}

describe("Mobile auth — POST /auth/mobile/login", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("returns 200 with accessToken and refreshToken in body on valid credentials", async () => {
    await registerAndVerify();
    const res = await mobileLoginRequest().expect(200);

    expect(res.body.data.tokens.accessToken).toBeDefined();
    expect(res.body.data.tokens.refreshToken).toBeDefined();
    expect(res.body.data.tokens.expiresAt).toBeDefined();
    expect(res.body.data.user.email).toBe(registerPayload.email);
  });

  it("does NOT set a Set-Cookie header", async () => {
    await registerAndVerify();
    const res = await mobileLoginRequest().expect(200);

    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("does NOT expose refreshToken in the web login response body", async () => {
    // Regression: web login must never expose the raw refresh token in body
    await registerAndVerify();
    const webRes = await request(app)
      .post(`${BASE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password })
      .expect(200);

    expect(webRes.body.data.tokens).not.toHaveProperty("refreshToken");
    const cookieStr = String(webRes.headers["set-cookie"] ?? "");
    expect(cookieStr.toLowerCase()).toContain("httponly");
  });

  it("returns 401 for invalid password", async () => {
    await registerAndVerify();
    const res = await request(app)
      .post(`${MOBILE}/login`)
      .send({ email: registerPayload.email, password: "WrongPassword!" })
      .expect(401);

    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("returns 403 for unverified email", async () => {
    await request(app).post(`${BASE}/register`).send(registerPayload);
    const res = await request(app)
      .post(`${MOBILE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password })
      .expect(403);

    expect(res.body.error.code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("returns 403 for suspended account", async () => {
    const userId = await registerAndVerify();
    const { UserModel } = await import("../../src/models/User");
    await UserModel.findByIdAndUpdate(userId, { status: "SUSPENDED" });

    const res = await request(app)
      .post(`${MOBILE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password })
      .expect(403);

    expect(res.body.error.code).toBe("ACCOUNT_INACTIVE");
  });

  it("returns 400 for missing body fields", async () => {
    const res = await request(app).post(`${MOBILE}/login`).send({ email: "only@example.com" }).expect(400);

    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("returns 400 for empty body", async () => {
    const res = await request(app).post(`${MOBILE}/login`).send({}).expect(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });
});

describe("Mobile auth — POST /auth/mobile/refresh", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("returns 200 with a new token pair on valid refresh token", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken } = loginRes.body.data.tokens as { refreshToken: string };

    const refreshRes = await request(app)
      .post(`${MOBILE}/refresh`)
      .set("User-Agent", "TestApp/1.0")
      .send({ refreshToken })
      .expect(200);

    expect(refreshRes.body.data.tokens.accessToken).toBeDefined();
    expect(refreshRes.body.data.tokens.refreshToken).toBeDefined();
    expect(refreshRes.body.data.tokens.refreshToken).not.toBe(refreshToken);
  });

  it("does NOT set a Set-Cookie header on refresh", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken } = loginRes.body.data.tokens as { refreshToken: string };

    const res = await request(app).post(`${MOBILE}/refresh`).send({ refreshToken }).expect(200);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("revokes the old token — original token rejected after rotation", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken: originalToken } = loginRes.body.data.tokens as { refreshToken: string };

    await request(app).post(`${MOBILE}/refresh`).set("User-Agent", "TestApp/1.0").send({ refreshToken: originalToken });

    const replayRes = await request(app)
      .post(`${MOBILE}/refresh`)
      .set("User-Agent", "attacker/1.0")
      .send({ refreshToken: originalToken })
      .expect(401);

    expect(replayRes.body.error.code).toBe("SESSION_REPLAYED");
  });

  it("revokes family when a replayed token is detected — replacement also fails", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken: originalToken } = loginRes.body.data.tokens as { refreshToken: string };

    const firstRefresh = await request(app)
      .post(`${MOBILE}/refresh`)
      .set("User-Agent", "TestApp/1.0")
      .send({ refreshToken: originalToken })
      .expect(200);
    const { refreshToken: replacementToken } = firstRefresh.body.data.tokens as { refreshToken: string };

    // Replay original token with different UA → family revoked
    await request(app)
      .post(`${MOBILE}/refresh`)
      .set("User-Agent", "attacker/1.0")
      .send({ refreshToken: originalToken })
      .expect(401);

    // Replacement should also be revoked
    const replacementRes = await request(app)
      .post(`${MOBILE}/refresh`)
      .set("User-Agent", "TestApp/1.0")
      .send({ refreshToken: replacementToken })
      .expect(401);

    expect(replacementRes.body.error.code).toBe("SESSION_REPLAYED");
  });

  it("returns 401 for unknown/never-existed token", async () => {
    await registerAndVerify();
    const res = await request(app)
      .post(`${MOBILE}/refresh`)
      .send({ refreshToken: "a".repeat(64) })
      .expect(401);

    expect(res.body.error.code).toBe("SESSION_INVALID");
  });

  it("returns 400 for missing refreshToken field", async () => {
    const res = await request(app).post(`${MOBILE}/refresh`).send({}).expect(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("returns 400 for empty refreshToken string", async () => {
    const res = await request(app).post(`${MOBILE}/refresh`).send({ refreshToken: "" }).expect(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("returns 401 for suspended user on refresh", async () => {
    const userId = await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken } = loginRes.body.data.tokens as { refreshToken: string };

    const { UserModel } = await import("../../src/models/User");
    await UserModel.findByIdAndUpdate(userId, { status: "SUSPENDED" });

    const res = await request(app).post(`${MOBILE}/refresh`).send({ refreshToken }).expect(401);
    expect(res.body.error.code).toBe("SESSION_INVALID");
  });

  it("concurrent same-client refresh returns the same replacement token pair", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken } = loginRes.body.data.tokens as { refreshToken: string };

    const makeRefresh = () =>
      request(app).post(`${MOBILE}/refresh`).set("User-Agent", "TestApp/1.0").send({ refreshToken });

    const [first, second] = await Promise.all([makeRefresh(), makeRefresh()]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.data.tokens.refreshToken).toBe(second.body.data.tokens.refreshToken);
  });
});

describe("Mobile auth — POST /auth/mobile/logout", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("returns 200 and revokes the session", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken } = loginRes.body.data.tokens as { refreshToken: string };

    await request(app).post(`${MOBILE}/logout`).send({ refreshToken }).expect(200);

    const refreshRes = await request(app).post(`${MOBILE}/refresh`).send({ refreshToken });
    expect(refreshRes.status).toBe(401);
  });

  it("does NOT set or clear any cookie on logout", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken } = loginRes.body.data.tokens as { refreshToken: string };

    const res = await request(app).post(`${MOBILE}/logout`).send({ refreshToken }).expect(200);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("is idempotent — repeated logout with same token returns 200", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { refreshToken } = loginRes.body.data.tokens as { refreshToken: string };

    await request(app).post(`${MOBILE}/logout`).send({ refreshToken }).expect(200);
    await request(app).post(`${MOBILE}/logout`).send({ refreshToken }).expect(200);
  });

  it("returns 200 (no-op) for unknown token — does not leak session existence", async () => {
    await request(app)
      .post(`${MOBILE}/logout`)
      .send({ refreshToken: "x".repeat(64) })
      .expect(200);
  });

  it("returns 400 for missing refreshToken field", async () => {
    const res = await request(app).post(`${MOBILE}/logout`).send({}).expect(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("returns 400 for empty refreshToken string", async () => {
    const res = await request(app).post(`${MOBILE}/logout`).send({ refreshToken: "" }).expect(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });
});

describe("Cross-session isolation — web and mobile sessions are independent", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("web logout does not revoke mobile session", async () => {
    await registerAndVerify();

    const webLoginRes = await request(app)
      .post(`${BASE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password });
    const webCookie = webLoginRes.headers["set-cookie"] as unknown as string[];
    const webAccessToken = webLoginRes.body.data.tokens.accessToken as string;

    const mobileLoginRes = await mobileLoginRequest();
    const { refreshToken: mobileToken } = mobileLoginRes.body.data.tokens as { refreshToken: string };

    await request(app)
      .post(`${BASE}/logout`)
      .set("Cookie", Array.isArray(webCookie) ? webCookie : [webCookie])
      .set("Authorization", `Bearer ${webAccessToken}`)
      .expect(200);

    const mobileRefreshRes = await request(app)
      .post(`${MOBILE}/refresh`)
      .set("User-Agent", "TestApp/1.0")
      .send({ refreshToken: mobileToken })
      .expect(200);

    expect(mobileRefreshRes.body.data.tokens.accessToken).toBeDefined();
  });

  it("mobile logout does not revoke web session", async () => {
    await registerAndVerify();

    const webLoginRes = await request(app)
      .post(`${BASE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password });
    const webCookie = webLoginRes.headers["set-cookie"] as unknown as string[];

    const mobileLoginRes = await mobileLoginRequest();
    const { refreshToken: mobileToken } = mobileLoginRes.body.data.tokens as { refreshToken: string };

    await request(app).post(`${MOBILE}/logout`).send({ refreshToken: mobileToken }).expect(200);

    const webRefreshRes = await request(app)
      .post(`${BASE}/refresh`)
      .set("Cookie", Array.isArray(webCookie) ? webCookie : [webCookie]);

    expect(webRefreshRes.status).toBe(200);
  });

  it("password reset revokes all user sessions — both web and mobile", async () => {
    const userId = await registerAndVerify();

    const webLoginRes = await request(app)
      .post(`${BASE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password });
    const webCookie = webLoginRes.headers["set-cookie"] as unknown as string[];

    const mobileLoginRes = await mobileLoginRequest();
    const { refreshToken: mobileToken } = mobileLoginRes.body.data.tokens as { refreshToken: string };

    // Plant a valid password reset token directly in the DB
    const { UserModel } = await import("../../src/models/User");
    const rawToken = "a".repeat(64); // valid hex length, known value
    const { hashToken } = await import("../../src/utils/crypto");
    await UserModel.findByIdAndUpdate(userId, {
      passwordResetTokenHash: hashToken(rawToken),
      passwordResetTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    await request(app)
      .post(`${BASE}/reset-password`)
      .send({ token: rawToken, password: "NewPassword456!" })
      .expect(200);

    // Web session must be revoked
    const webRefreshRes = await request(app)
      .post(`${BASE}/refresh`)
      .set("Cookie", Array.isArray(webCookie) ? webCookie : [webCookie]);
    expect(webRefreshRes.status).toBe(401);

    // Mobile session must also be revoked
    const mobileRefreshRes = await request(app).post(`${MOBILE}/refresh`).send({ refreshToken: mobileToken });
    expect(mobileRefreshRes.status).toBe(401);
  });
});

describe("requireBrowserOrigin — shared Bearer mutations: Origin behavior", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("rejects untrusted Origin with 403 even with valid Bearer token", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { accessToken } = loginRes.body.data.tokens as { accessToken: string };

    const res = await request(app)
      .patch(`${BASE}/profile`)
      .set("Origin", "https://evil.example.com")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ displayName: "New Name", expectedUpdatedAt: new Date().toISOString() })
      .expect(403);

    expect(res.body.error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("returns 401 when no Bearer token provided (even with no Origin)", async () => {
    const res = await request(app)
      .patch(`${BASE}/profile`)
      .send({ displayName: "New Name", expectedUpdatedAt: new Date().toISOString() })
      .expect(401);

    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("allows no Origin + valid Bearer token on shared mutation (mobile client path)", async () => {
    await registerAndVerify();
    const loginRes = await mobileLoginRequest();
    const { accessToken } = loginRes.body.data.tokens as { accessToken: string };

    const me = await request(app).get(`${BASE}/me`).set("Authorization", `Bearer ${accessToken}`);
    const expectedUpdatedAt = me.body.data.updatedAt as string;

    // No Origin header — simulates native mobile client
    const res = await request(app)
      .patch(`${BASE}/profile`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ displayName: "Mobile Update", expectedUpdatedAt })
      .expect(200);

    expect(res.body.data.name).toBe("Mobile Update");
  });
});
