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

const registerPayload = {
  email: "security@example.com",
  displayName: "Security Tester",
  password: "Password123!",
  role: "CLIENT",
};

async function registerAndVerify() {
  const registerRes = await request(app).post(`${BASE}/register`).send(registerPayload);
  const userId = registerRes.body.data.userId as string;
  const { UserModel } = await import("../../src/models/User");
  await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });
  return userId;
}

async function login() {
  return request(app).post(`${BASE}/login`).send({ email: registerPayload.email, password: registerPayload.password });
}

describe("Auth security tests", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe("Origin validation", () => {
    it("allows requests with no Origin in non-production (test env)", async () => {
      // NODE_ENV=test — missing Origin should be allowed
      await request(app).post(`${BASE}/register`).send(registerPayload).expect(201);
    });
  });

  describe("Replay attack detection", () => {
    it("returns the same replacement cookie for concurrent same-client refreshes", async () => {
      await registerAndVerify();
      const loginRes = await login();
      const cookie = loginRes.headers["set-cookie"] as unknown as string[];
      const refreshRequest = () =>
        request(app)
          .post(`${BASE}/refresh`)
          .set("User-Agent", "same-browser/1.0")
          .set("Cookie", Array.isArray(cookie) ? cookie : [cookie]);

      const [first, duplicate] = await Promise.all([refreshRequest(), refreshRequest()]);

      expect(first.status).toBe(200);
      expect(duplicate.status).toBe(200);
      expect(first.headers["set-cookie"]?.[0]?.split(";")[0]).toBe(duplicate.headers["set-cookie"]?.[0]?.split(";")[0]);
    });

    it("revokes family when a used refresh token is replayed", async () => {
      await registerAndVerify();
      const loginRes = await login();
      const cookie = loginRes.headers["set-cookie"] as unknown as string[];

      // First refresh — legitimate
      const firstRefresh = await request(app)
        .post(`${BASE}/refresh`)
        .set("Cookie", Array.isArray(cookie) ? cookie : [cookie]);
      const replacementCookie = firstRefresh.headers["set-cookie"] as unknown as string[];

      // Second refresh with the original token — replay
      const replayRes = await request(app)
        .post(`${BASE}/refresh`)
        .set("User-Agent", "attacker/1.0")
        .set("Cookie", Array.isArray(cookie) ? cookie : [cookie])
        .expect(401);

      expect(replayRes.body.error.code).toBe("SESSION_REPLAYED");

      const revokedFamilyRes = await request(app)
        .post(`${BASE}/refresh`)
        .set("Cookie", Array.isArray(replacementCookie) ? replacementCookie : [replacementCookie])
        .expect(401);
      expect(revokedFamilyRes.body.error.code).toBe("SESSION_REPLAYED");
    });
  });

  describe("Inactive user", () => {
    it("blocks login for suspended user", async () => {
      const userId = await registerAndVerify();
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { status: "SUSPENDED" });

      const response = await request(app)
        .post(`${BASE}/login`)
        .send({ email: registerPayload.email, password: registerPayload.password })
        .expect(403);

      expect(response.body.error.code).toBe("ACCOUNT_INACTIVE");
    });

    it("rejects /me for a user whose account was suspended after login", async () => {
      await registerAndVerify();
      const loginRes = await login();
      const accessToken = loginRes.body.data.tokens.accessToken as string;

      // Suspend the user after they logged in
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findOneAndUpdate({ email: registerPayload.email }, { status: "SUSPENDED" });

      // The middleware loads LIVE status — this must be rejected
      const meRes = await request(app).get(`${BASE}/me`).set("Authorization", `Bearer ${accessToken}`).expect(401);

      expect(meRes.body.error.code).toBe("UNAUTHORIZED");
    });
  });

  describe("Token doesn't reach browser storage", () => {
    it("access token is only in response body, not in Set-Cookie", async () => {
      await registerAndVerify();
      const loginRes = await login();

      // The access token must NOT be set in any cookie
      const cookies = (loginRes.headers["set-cookie"] as unknown as string[]) ?? [];
      const cookieStr = Array.isArray(cookies) ? cookies.join(";") : String(cookies);
      expect(cookieStr).not.toContain("accessToken");

      // The refresh token must be in an HttpOnly cookie only
      expect(loginRes.body.data.tokens).not.toHaveProperty("refreshToken");
      expect(cookieStr.toLowerCase()).toContain("httponly");
    });
  });

  describe("ADMIN self-registration", () => {
    it("rejects ADMIN role in public register endpoint", async () => {
      const response = await request(app)
        .post(`${BASE}/register`)
        .send({ ...registerPayload, role: "ADMIN" })
        .expect(400);

      expect(response.body.error.code).toBe("VALIDATION_FAILED");
    });

    it("rejects SUPER_ADMIN role in public register endpoint", async () => {
      const response = await request(app)
        .post(`${BASE}/register`)
        .send({ ...registerPayload, role: "SUPER_ADMIN" })
        .expect(400);

      expect(response.body.error.code).toBe("VALIDATION_FAILED");
    });
  });
});

/**
 * Origin enforcement regression tests.
 *
 * Note: requireOrigin reads env.nodeEnv from a cached singleton set at module load
 * time. The production-mode behavior (missing Origin → 403) cannot be simulated
 * by mutating process.env.NODE_ENV after startup.
 *
 * The production guard is covered at the unit level in require-origin.unit.test.ts.
 * Here we cover the integration-level property: untrusted Origin is rejected in
 * ALL environments, regardless of NODE_ENV.
 */
describe("Web auth endpoints — untrusted Origin is always rejected", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("all web auth endpoints reject an untrusted Origin regardless of environment", async () => {
    const endpoints = [
      { method: "post" as const, path: `${BASE}/register`, body: registerPayload },
      { method: "post" as const, path: `${BASE}/login`, body: { email: "x@x.com", password: "pass" } },
      { method: "post" as const, path: `${BASE}/refresh`, body: {} },
      { method: "post" as const, path: `${BASE}/logout`, body: {} },
    ];

    for (const { method, path, body } of endpoints) {
      const res = await request(app)[method](path).set("Origin", "https://evil.example.com").send(body);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN_ORIGIN");
    }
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

  it("rejects untrusted Origin on a shared mutation even with valid Bearer", async () => {
    const reg = await request(app).post(`${BASE}/register`).send(registerPayload);
    const { UserModel } = await import("../../src/models/User");
    await UserModel.findByIdAndUpdate(reg.body.data.userId, { emailVerifiedAt: new Date() });

    const loginRes = await request(app)
      .post(`${BASE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password });
    const { accessToken } = loginRes.body.data.tokens as { accessToken: string };

    const res = await request(app)
      .patch(`${BASE}/profile`)
      .set("Origin", "https://attacker.example.com")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ displayName: "hacked", expectedUpdatedAt: new Date().toISOString() })
      .expect(403);

    expect(res.body.error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("returns 401 on shared mutation with no Origin and no Bearer", async () => {
    const res = await request(app)
      .patch(`${BASE}/profile`)
      .send({ displayName: "x", expectedUpdatedAt: new Date().toISOString() })
      .expect(401);

    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("allows shared mutation with no Origin and valid Bearer (mobile client path)", async () => {
    const reg = await request(app).post(`${BASE}/register`).send(registerPayload);
    const { UserModel } = await import("../../src/models/User");
    await UserModel.findByIdAndUpdate(reg.body.data.userId, { emailVerifiedAt: new Date() });

    const loginRes = await request(app)
      .post(`${BASE}/login`)
      .send({ email: registerPayload.email, password: registerPayload.password });
    const { accessToken } = loginRes.body.data.tokens as { accessToken: string };

    const me = await request(app).get(`${BASE}/me`).set("Authorization", `Bearer ${accessToken}`);
    const expectedUpdatedAt = me.body.data.updatedAt as string;

    // No Origin header — simulates mobile client
    const res = await request(app)
      .patch(`${BASE}/profile`)
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ displayName: "Mobile Name", expectedUpdatedAt })
      .expect(200);

    expect(res.body.data.name).toBe("Mobile Name");
  });
});
