import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const searchAddress = vi.hoisted(() => vi.fn());

vi.mock("../../src/services/geocoding.service.js", () => ({ searchAddress }));

import { app } from "../../src/app";
import { UserModel } from "../../src/models/User";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";

describe.sequential("assisted property geocoding", () => {
  beforeAll(startTestDatabase);
  afterEach(async () => {
    vi.clearAllMocks();
    await clearTestCollections();
  });
  afterAll(stopTestDatabase);

  it("requires authentication before invoking the provider gateway", async () => {
    await request(app).get("/api/v1/properties/geocode?address=Dhaka").expect(401);
    expect(searchAddress).not.toHaveBeenCalled();
  });

  it("rejects unbounded or malformed address queries", async () => {
    const accessToken = await createOwnerToken();
    const response = await request(app)
      .get("/api/v1/properties/geocode?address=ab")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(400);

    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    expect(searchAddress).not.toHaveBeenCalled();
  });

  it("returns only the bounded service candidates for an authenticated Owner", async () => {
    const accessToken = await createOwnerToken();
    searchAddress.mockResolvedValue([
      { displayName: "Dhanmondi, Dhaka, Bangladesh", latitude: 23.7465, longitude: 90.376 },
    ]);

    const response = await request(app)
      .get("/api/v1/properties/geocode?address=%20Dhanmondi%20")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(searchAddress).toHaveBeenCalledWith("Dhanmondi");
    expect(response.body.data.candidates).toEqual([
      { displayName: "Dhanmondi, Dhaka, Bangladesh", latitude: 23.7465, longitude: 90.376 },
    ]);
  });
});

async function createOwnerToken() {
  const owner = await UserModel.create({
    email: `${randomUUID()}@example.com`,
    displayName: "Verified Owner",
    passwordHash: "hash",
    role: "HOUSE_OWNER",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    verificationStatus: "APPROVED",
  });
  return signAccessToken({ sub: owner.id, role: "HOUSE_OWNER", jti: randomUUID() }, secret, 15);
}
