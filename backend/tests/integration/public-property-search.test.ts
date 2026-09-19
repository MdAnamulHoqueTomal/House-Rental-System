import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { PropertyModel } from "../../src/models/Property";
import { findPublicPropertiesInBounds } from "../../src/repositories/property.repository";
import { UserModel } from "../../src/models/User";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const query = "?west=90.3&south=23.7&east=90.5&north=23.9&limit=1";

describe.sequential("public property search", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });
  afterEach(async () => {
    await clearTestCollections();
  });
  afterAll(async () => {
    await stopTestDatabase();
  });
  it("returns only active properties and provides a deterministic next cursor", async () => {
    const owner = await UserModel.create({
      email: "search-owner@example.com",
      displayName: "Search Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
    });
    const reviewer = await UserModel.create({
      email: "search-reviewer@example.com",
      displayName: "Search Reviewer",
      passwordHash: "hash",
      role: "ADMIN",
    });
    const common = {
      ownerUserId: owner._id,
      title: "Searchable apartment",
      description: "A sufficiently detailed searchable property description.",
      rentAmountMinor: 100000,
      address: "Dhaka",
      location: { type: "Point" as const, coordinates: [90.4, 23.8] },
      type: "APARTMENT" as const,
      bedrooms: 2,
      bathrooms: 1,
      media: [
        {
          publicId: "rental-platform/properties/public-detail",
          secureUrl: "https://res.cloudinary.com/test/image/upload/public-detail.webp",
          version: 2,
          format: "webp",
          width: 1200,
          height: 800,
          bytes: 25_000,
        },
      ],
      termsAcceptedAt: new Date(),
      reviewedAt: new Date(),
      reviewedByUserId: reviewer._id,
    };
    await PropertyModel.create({ ...common, status: "ACTIVE" });
    await PropertyModel.create({ ...common, title: "Second active apartment", status: "ACTIVE" });
    await PropertyModel.create({
      ...common,
      title: "Flagged apartment",
      status: "FLAGGED",
      reviewReason: "Under review",
      flaggedAt: new Date(),
      flaggedByUserId: reviewer._id,
    });
    await expect(
      findPublicPropertiesInBounds({ bounds: { west: 90.3, south: 23.7, east: 90.5, north: 23.9 }, limit: 1 }),
    ).resolves.toHaveLength(2);
    const first = await request(app).get(`/api/v1/properties${query}`).expect(200);
    expect(first.body.data.properties).toHaveLength(1);
    expect(first.body.data.properties[0]).not.toHaveProperty("ownerUserId");
    expect(first.body.data.markers).toHaveLength(2);
    expect(first.body.data.markers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: "Searchable apartment" }),
        expect.objectContaining({ title: "Second active apartment" }),
      ]),
    );
    expect(first.body.data.markers[0]).toEqual({
      id: expect.any(String),
      title: expect.any(String),
      address: "Dhaka",
      location: { type: "Point", coordinates: [90.4, 23.8] },
    });
    expect(first.body.data.markerMeta).toEqual({ cap: 500, truncated: false });
    expect(first.body.data.nextCursor).toEqual(expect.any(String));
    const second = await request(app)
      .get(`/api/v1/properties${query}&cursor=${encodeURIComponent(first.body.data.nextCursor)}`)
      .expect(200);
    expect(second.body.data.properties).toHaveLength(1);
    expect(second.body.data.properties[0].id).not.toBe(first.body.data.properties[0].id);
    expect(second.body.data.markers).toEqual([]);
    expect(second.body.data.markerMeta).toEqual({ cap: 500, truncated: false });
  });

  it("applies the same filters to card and marker projections", async () => {
    const owner = await UserModel.create({
      email: "filtered-search-owner@example.com",
      displayName: "Filtered Search Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
    });
    const common = {
      ownerUserId: owner._id,
      description: "A sufficiently detailed property description for map filter parity.",
      rentAmountMinor: 100000,
      address: "Dhaka",
      location: { type: "Point" as const, coordinates: [90.4, 23.8] },
      bedrooms: 2,
      bathrooms: 1,
      media: [],
      status: "ACTIVE" as const,
      termsAcceptedAt: new Date(),
      reviewedAt: new Date(),
      reviewedByUserId: owner._id,
    };
    await PropertyModel.create({ ...common, title: "Matching apartment", type: "APARTMENT" });
    await PropertyModel.create({ ...common, title: "Excluded house", type: "HOUSE" });

    const response = await request(app)
      .get("/api/v1/properties?west=90.3&south=23.7&east=90.5&north=23.9&type=APARTMENT&limit=12")
      .expect(200);

    expect(response.body.data.properties.map((property: { title: string }) => property.title)).toEqual([
      "Matching apartment",
    ]);
    expect(response.body.data.markers.map((property: { title: string }) => property.title)).toEqual([
      "Matching apartment",
    ]);
  });

  it("caps dense marker projections and reports truncation without changing card pagination", async () => {
    const owner = await UserModel.create({
      email: "dense-search-owner@example.com",
      displayName: "Dense Search Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
    });
    const createdAt = new Date("2026-08-13T00:00:00.000Z");
    await PropertyModel.insertMany(
      Array.from({ length: 501 }, (_, index) => ({
        ownerUserId: owner._id,
        title: `Dense apartment ${String(index).padStart(3, "0")}`,
        description: "A sufficiently detailed property description for marker-cap testing.",
        rentAmountMinor: 100000,
        address: "Dhaka",
        location: { type: "Point", coordinates: [90.4, 23.8] },
        type: "APARTMENT",
        bedrooms: 2,
        bathrooms: 1,
        media: [],
        status: "ACTIVE",
        termsAcceptedAt: createdAt,
        reviewedAt: createdAt,
        reviewedByUserId: owner._id,
        createdAt,
        updatedAt: new Date(createdAt.getTime() + index),
      })),
    );

    const response = await request(app).get(`/api/v1/properties${query}`).expect(200);

    expect(response.body.data.properties).toHaveLength(1);
    expect(response.body.data.nextCursor).toEqual(expect.any(String));
    expect(response.body.data.markers).toHaveLength(500);
    expect(response.body.data.markerMeta).toEqual({ cap: 500, truncated: true });
  });
  it("rejects inverted map bounds", async () => {
    await request(app).get("/api/v1/properties?west=90&east=89&south=23&north=24").expect(400);
  });

  it("rejects map viewports larger than the public-search area limit", async () => {
    const response = await request(app).get("/api/v1/properties?west=89&south=23&east=91&north=25").expect(400);
    expect(response.body.error.details).toContainEqual(
      expect.objectContaining({ field: "east", message: expect.stringContaining("10,000 km²") }),
    );
  });

  it("serves a bounded burst of anonymous searches without shared-state failures", async () => {
    const responses = await Promise.all(
      Array.from({ length: 40 }, () => request(app).get(`/api/v1/properties${query}`)),
    );

    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(responses.every((response) => response.headers["cache-control"] === "private, no-store, max-age=0")).toBe(
      true,
    );
  });

  it("returns an active listing by ID without exposing its owner and hides non-public states", async () => {
    const owner = await UserModel.create({
      email: "detail-owner@example.com",
      displayName: "Detail Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
    });
    const reviewer = await UserModel.create({
      email: "detail-reviewer@example.com",
      displayName: "Detail Reviewer",
      passwordHash: "hash",
      role: "ADMIN",
    });
    const common = {
      ownerUserId: owner._id,
      title: "Public detail apartment",
      description: "A sufficiently detailed public property for route testing.",
      rentAmountMinor: 100000,
      address: "Dhaka",
      location: { type: "Point" as const, coordinates: [90.4, 23.8] },
      type: "APARTMENT" as const,
      bedrooms: 2,
      bathrooms: 1,
      media: [
        {
          publicId: "rental-platform/properties/public-detail",
          secureUrl: "https://res.cloudinary.com/test/image/upload/public-detail.webp",
          version: 2,
          format: "webp",
          width: 1200,
          height: 800,
          bytes: 25_000,
        },
      ],
      termsAcceptedAt: new Date(),
      reviewedAt: new Date(),
      reviewedByUserId: reviewer._id,
    };
    const active = await PropertyModel.create({ ...common, status: "ACTIVE" });
    const flagged = await PropertyModel.create({
      ...common,
      title: "Hidden detail apartment",
      status: "FLAGGED",
      reviewReason: "Under safety review",
      flaggedAt: new Date(),
      flaggedByUserId: reviewer._id,
    });

    const publicDetail = await request(app).get(`/api/v1/properties/${active.id}`).expect(200);
    expect(publicDetail.body.data.property).toMatchObject({ id: active.id, title: active.title });
    expect(publicDetail.body.data.property).not.toHaveProperty("ownerUserId");
    expect(publicDetail.body.data.property).not.toHaveProperty("status");
    expect(publicDetail.body.data.property.media).toEqual([
      {
        secureUrl: "https://res.cloudinary.com/test/image/upload/public-detail.webp",
        width: 1200,
        height: 800,
      },
    ]);

    await request(app).get(`/api/v1/properties/${flagged.id}`).expect(404);
    await request(app).get("/api/v1/properties/not-an-object-id").expect(404);
  });
});
