import { randomUUID } from "node:crypto";

import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { PlatformControlModel } from "../../src/models/PlatformControl";
import { PropertyModel } from "../../src/models/Property";
import { PropertyViewDailyBucketModel } from "../../src/models/PropertyViewDailyBucket";
import { UserModel } from "../../src/models/User";
import { dhakaDateKeyFor } from "../../src/utils/analytics-range";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36";

function bearerFor(id: string, role: UserRole) {
  return `Bearer ${signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15)}`;
}

async function createUser(role: UserRole, email: string) {
  return UserModel.create({
    email,
    displayName: email.split("@")[0] ?? "User",
    passwordHash: "hash",
    role,
    emailVerifiedAt: new Date(),
  });
}

async function createActiveProperty(ownerUserId: Types.ObjectId, reviewerUserId: Types.ObjectId) {
  return PropertyModel.create({
    ownerUserId,
    title: "View-tracked test property",
    description: "A complete and valid test rental property description.",
    rentAmountMinor: 100_000,
    address: "Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.41, 23.81] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    status: "ACTIVE",
    termsAcceptedAt: new Date(),
    reviewedAt: new Date(),
    reviewedByUserId: reviewerUserId,
  });
}

async function viewCountFor(propertyId: string) {
  const today = dhakaDateKeyFor(new Date());
  const bucket = await PropertyViewDailyBucketModel.findOne({ propertyId, dateKey: today }).lean().exec();
  return bucket?.viewCount ?? 0;
}

describe.sequential("privacy-minimal property-view counting (PCR-17)", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await PropertyViewDailyBucketModel.createIndexes();
  });
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("counts an anonymous eligible detail request and accumulates repeated views", async () => {
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const reviewer = await createUser("ADMIN", `reviewer-${randomUUID()}@example.com`);
    const property = await createActiveProperty(owner._id, reviewer._id);

    await request(app).get(`/api/v1/properties/${property.id}`).set("User-Agent", BROWSER_UA).expect(200);
    expect(await viewCountFor(property.id)).toBe(1);

    await request(app).get(`/api/v1/properties/${property.id}`).set("User-Agent", BROWSER_UA).expect(200);
    expect(await viewCountFor(property.id)).toBe(2);
  });

  it("counts an authenticated Client who does not own the listing", async () => {
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const reviewer = await createUser("ADMIN", `reviewer-${randomUUID()}@example.com`);
    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    const property = await createActiveProperty(owner._id, reviewer._id);

    await request(app)
      .get(`/api/v1/properties/${property.id}`)
      .set("User-Agent", BROWSER_UA)
      .set("Authorization", bearerFor(String(client._id), "CLIENT"))
      .expect(200);

    expect(await viewCountFor(property.id)).toBe(1);
  });

  it("excludes the listing Owner viewing their own property", async () => {
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const reviewer = await createUser("ADMIN", `reviewer-${randomUUID()}@example.com`);
    const property = await createActiveProperty(owner._id, reviewer._id);

    await request(app)
      .get(`/api/v1/properties/${property.id}`)
      .set("User-Agent", BROWSER_UA)
      .set("Authorization", bearerFor(String(owner._id), "HOUSE_OWNER"))
      .expect(200);

    expect(await viewCountFor(property.id)).toBe(0);
  });

  it("excludes staff and Super Admin traffic", async () => {
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const reviewer = await createUser("ADMIN", `reviewer-${randomUUID()}@example.com`);
    const property = await createActiveProperty(owner._id, reviewer._id);

    await request(app)
      .get(`/api/v1/properties/${property.id}`)
      .set("User-Agent", BROWSER_UA)
      .set("Authorization", bearerFor(String(reviewer._id), "ADMIN"))
      .expect(200);
    expect(await viewCountFor(property.id)).toBe(0);

    const superAdmin = await createUser("SUPER_ADMIN", `super-${randomUUID()}@example.com`);
    await PlatformControlModel.create({
      _id: "platform-control",
      superAdminUserId: superAdmin._id,
      bootstrapCompletedAt: new Date(),
    });
    await request(app)
      .get(`/api/v1/properties/${property.id}`)
      .set("User-Agent", BROWSER_UA)
      .set("Authorization", bearerFor(String(superAdmin._id), "SUPER_ADMIN"))
      .expect(200);
    expect(await viewCountFor(property.id)).toBe(0);
  });

  it("excludes crawler, empty, and prefetch traffic", async () => {
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const reviewer = await createUser("ADMIN", `reviewer-${randomUUID()}@example.com`);
    const property = await createActiveProperty(owner._id, reviewer._id);

    await request(app)
      .get(`/api/v1/properties/${property.id}`)
      .set("User-Agent", "Mozilla/5.0 (compatible; Googlebot/2.1)")
      .expect(200);
    expect(await viewCountFor(property.id)).toBe(0);

    await request(app).get(`/api/v1/properties/${property.id}`).set("User-Agent", "").expect(200);
    expect(await viewCountFor(property.id)).toBe(0);

    await request(app)
      .get(`/api/v1/properties/${property.id}`)
      .set("User-Agent", BROWSER_UA)
      .set("Purpose", "prefetch")
      .expect(200);
    expect(await viewCountFor(property.id)).toBe(0);
  });

  it("never creates a view bucket for a not-found property", async () => {
    await request(app)
      .get(`/api/v1/properties/${String(new Types.ObjectId())}`)
      .set("User-Agent", BROWSER_UA)
      .expect(404);
    expect(await PropertyViewDailyBucketModel.countDocuments({})).toBe(0);
  });
});
