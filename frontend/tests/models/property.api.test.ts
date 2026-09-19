import { afterEach, describe, expect, it, vi } from "vitest";

import {
  archiveProperty,
  flagProperty,
  getFlaggedPropertyQueue,
  getPropertyFraudInventory,
  getPropertyReviewQueue,
  getPublicProperty,
  restoreProperty,
  resolveFlaggedProperty,
  reviewProperty,
  updateProperty,
} from "../../src/models/api/property.api";

describe("public property API", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests one public property by its route identifier", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            property: {
              id: "property-1",
              title: "Public apartment",
            },
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPublicProperty("property-1")).resolves.toEqual({
      property: { id: "property-1", title: "Public apartment" },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/properties\/property-1$/),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("requests the authorized property-review queue", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { properties: [{ id: "property-1", status: "PENDING_REVIEW" }] } }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPropertyReviewQueue()).resolves.toEqual({
      properties: [{ id: "property-1", status: "PENDING_REVIEW" }],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/properties\/review-queue$/),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("sends an exact listing moderation decision", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { property: { id: "property-1", status: "FLAGGED" } } }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await reviewProperty({ propertyId: "property-1", action: "REJECT", reason: "Address needs more detail." });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/properties\/property-1\/review$/),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "REJECT", reason: "Address needs more detail." }),
      }),
    );
  });

  it("uses separate fraud inventory, flag, flagged queue, and final-resolution transports", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const data =
        init?.method === "POST"
          ? { property: { id: "property-1", status: "FLAGGED" } }
          : url.includes("flagged-queue")
            ? { properties: [], pagination: { page: 2, limit: 25, total: 30 } }
            : { properties: [] };
      return new Response(JSON.stringify({ data }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await getPropertyFraudInventory();
    await flagProperty({ propertyId: "property/unsafe", reason: "Specific fraud concern." });
    await getFlaggedPropertyQueue(2);
    await resolveFlaggedProperty({
      propertyId: "property/unsafe",
      action: "ARCHIVE",
      reason: "Confirmed after final review.",
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/properties\/fraud-inventory$/),
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/properties\/property%2Funsafe\/flag$/),
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "Specific fraud concern." }) }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      expect.stringMatching(/\/properties\/flagged-queue\?page=2&limit=25$/),
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      expect.stringMatching(/\/properties\/property%2Funsafe\/flagged-resolution$/),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "ARCHIVE", reason: "Confirmed after final review." }),
      }),
    );
  });

  it("updates only the selected owner listing through the owner-scoped route", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { property: { id: "property-1", status: "DRAFT" } } }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const draft = {
      title: "Updated apartment",
      description: "An updated and sufficiently detailed listing description.",
      rentAmountMinor: 125_000,
      address: "Dhanmondi, Dhaka",
      location: { type: "Point" as const, coordinates: [90.4, 23.8] as [number, number] },
      type: "APARTMENT" as const,
      bedrooms: 2,
      bathrooms: 2,
      media: [{ publicId: "verified-image", version: 2 }],
    };

    await updateProperty("property-1", draft);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/properties\/property-1$/),
      expect.objectContaining({ method: "PATCH", body: JSON.stringify(draft) }),
    );
  });

  it("archives only the selected owner listing through the lifecycle route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { property: { id: "property-1", status: "ARCHIVED" } } }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await archiveProperty("property-1");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/properties\/property-1\/archive$/),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("restores only the selected archived listing through the owner lifecycle route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { property: { id: "property-1", status: "DRAFT" } } }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await restoreProperty("property-1");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/properties\/property-1\/restore$/),
      expect.objectContaining({ method: "POST" }),
    );
  });
});
