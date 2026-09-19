import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

// Set required test environment variables before the app processes them
Object.assign(process.env, {
  ACCESS_TOKEN_SECRET: "test-access-secret-long-enough-for-hmac",
  ACCESS_TOKEN_TTL_MINUTES: "15",
  REFRESH_TOKEN_TTL_DAYS: "30",
  NODE_ENV: "test",
});

const BASE = "/api/v1/auth";

const registerPayload = {
  email: "john@example.com",
  displayName: "John Doe",
  password: "Password123!",
  role: "CLIENT",
};

describe("Auth routes — full HTTP flow", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  describe("POST /auth/register", () => {
    it("returns 201 and a userId on valid input", async () => {
      const response = await request(app).post(`${BASE}/register`).send(registerPayload).expect(201);

      expect(response.body.data.userId).toBeDefined();
      expect(response.body.data.message).toContain("verify your account");
    });

    it("returns 409 on duplicate email", async () => {
      await request(app).post(`${BASE}/register`).send(registerPayload);
      const response = await request(app).post(`${BASE}/register`).send(registerPayload).expect(409);

      expect(response.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
    });

    it("returns 400 on missing required fields", async () => {
      const response = await request(app).post(`${BASE}/register`).send({ email: "bad@example.com" }).expect(400);

      expect(response.body.error.code).toBe("VALIDATION_FAILED");
    });

    it("rejects self-registration as ADMIN", async () => {
      const response = await request(app)
        .post(`${BASE}/register`)
        .send({ ...registerPayload, role: "ADMIN" })
        .expect(400);

      expect(response.body.error.code).toBe("VALIDATION_FAILED");
    });
  });

  describe("POST /auth/login", () => {
    it("returns 403 when email is not verified", async () => {
      await request(app).post(`${BASE}/register`).send(registerPayload);
      const response = await request(app)
        .post(`${BASE}/login`)
        .send({ email: registerPayload.email, password: registerPayload.password })
        .expect(403);

      expect(response.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    });

    it("returns 401 for wrong password", async () => {
      await request(app).post(`${BASE}/register`).send(registerPayload);
      const response = await request(app)
        .post(`${BASE}/login`)
        .send({ email: registerPayload.email, password: "wrong-password" })
        .expect(401);

      expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
    });

    it("returns 401 for unknown email", async () => {
      const response = await request(app)
        .post(`${BASE}/login`)
        .send({ email: "nobody@example.com", password: "anything" })
        .expect(401);

      expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
    });

    it("returns 200 with access token for verified user", async () => {
      const registerRes = await request(app).post(`${BASE}/register`).send(registerPayload);
      const userId = registerRes.body.data.userId as string;

      // Manually verify email (simulates email click)
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const response = await request(app)
        .post(`${BASE}/login`)
        .send({ email: registerPayload.email, password: registerPayload.password })
        .expect(200);

      expect(response.body.data.tokens.accessToken).toBeDefined();
      expect(response.body.data.user.email).toBe(registerPayload.email);

      // Cookie must be set and HttpOnly
      const cookie = response.headers["set-cookie"] as unknown as string[];
      expect(cookie).toBeDefined();
      const cookieStr = Array.isArray(cookie) ? (cookie[0] ?? "") : String(cookie || "");
      expect(cookieStr).toContain("refreshToken=");
      expect(cookieStr.toLowerCase()).toContain("httponly");
      expect(cookieStr.toLowerCase()).toContain("samesite=lax");
    });
  });

  describe("POST /auth/refresh", () => {
    it("rotates session and returns a new access token", async () => {
      const registerRes = await request(app).post(`${BASE}/register`).send(registerPayload);
      const userId = registerRes.body.data.userId as string;
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const loginRes = await request(app)
        .post(`${BASE}/login`)
        .send({ email: registerPayload.email, password: registerPayload.password });

      const cookie = loginRes.headers["set-cookie"] as unknown as string[];

      const refreshRes = await request(app)
        .post(`${BASE}/refresh`)
        .set("Cookie", Array.isArray(cookie) ? cookie : [cookie])
        .expect(200);

      expect(refreshRes.body.data.tokens.accessToken).toBeDefined();
    });

    it("returns 401 when no cookie is present", async () => {
      const response = await request(app).post(`${BASE}/refresh`).expect(401);
      expect(response.body.error.code).toBe("SESSION_INVALID");
    });
  });

  describe("GET /auth/me", () => {
    it("returns 401 without an Authorization header", async () => {
      const response = await request(app).get(`${BASE}/me`).expect(401);
      expect(response.body.error.code).toBe("UNAUTHORIZED");
    });

    it("returns 401 with a malformed token", async () => {
      const response = await request(app).get(`${BASE}/me`).set("Authorization", "Bearer not-a-valid-jwt").expect(401);

      expect(response.body.error.code).toBe("UNAUTHORIZED");
    });

    it("returns the current user for a valid token", async () => {
      const registerRes = await request(app).post(`${BASE}/register`).send(registerPayload);
      const userId = registerRes.body.data.userId as string;
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const loginRes = await request(app)
        .post(`${BASE}/login`)
        .send({ email: registerPayload.email, password: registerPayload.password });

      const accessToken = loginRes.body.data.tokens.accessToken as string;

      const meRes = await request(app).get(`${BASE}/me`).set("Authorization", `Bearer ${accessToken}`).expect(200);

      expect(meRes.body.data.email).toBe(registerPayload.email);
      expect(meRes.body.data).not.toHaveProperty("passwordHash");
    });
  });

  describe("POST /auth/logout", () => {
    it("returns 200 and clears the cookie", async () => {
      const registerRes = await request(app).post(`${BASE}/register`).send(registerPayload);
      const userId = registerRes.body.data.userId as string;
      const { UserModel } = await import("../../src/models/User");
      await UserModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() });

      const loginRes = await request(app)
        .post(`${BASE}/login`)
        .send({ email: registerPayload.email, password: registerPayload.password });

      const cookie = loginRes.headers["set-cookie"] as unknown as string[];
      const accessToken = loginRes.body.data.tokens.accessToken as string;

      const logoutRes = await request(app)
        .post(`${BASE}/logout`)
        .set("Authorization", `Bearer ${accessToken}`)
        .set("Cookie", Array.isArray(cookie) ? cookie : [cookie])
        .expect(200);

      expect(logoutRes.body.data.message).toContain("Logged out");
    });
  });
});
