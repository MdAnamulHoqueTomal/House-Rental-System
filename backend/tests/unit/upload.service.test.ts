import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findUserById: vi.fn(), getCloudinaryClient: vi.fn() }));

vi.mock("../../src/repositories/user.repository", () => ({ findUserById: mocks.findUserById }));
vi.mock("../../src/config/cloudinary", () => ({ getCloudinaryClient: mocks.getCloudinaryClient }));

import { createPropertyUploadSignature, verifyPropertyUpload } from "../../src/services/upload.service";
import { OperationTimeoutError } from "../../src/utils/with-timeout";

const ownerId = "507f1f77bcf86cd799439011";
const client = {
  config: () => ({ api_key: "public-key", api_secret: "secret", cloud_name: "cloud" }),
  utils: { api_sign_request: vi.fn(() => "signature") },
  api: { resource: vi.fn() },
};

describe("property upload signing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCloudinaryClient.mockReturnValue(client);
  });
  it("returns owner-scoped parameters without returning the Cloudinary secret", async () => {
    mocks.findUserById.mockResolvedValue({ role: "HOUSE_OWNER", verificationStatus: "APPROVED" });
    const signed = await createPropertyUploadSignature(ownerId);
    expect(signed).toMatchObject({ apiKey: "public-key", cloudName: "cloud", maxBytes: 10_000_000 });
    expect(signed.folder).toBe(`rental-platform/properties/${ownerId}`);
    expect(JSON.stringify(signed)).not.toContain("secret");
  });
  it("rejects assets outside the authenticated owner's folder before contacting Cloudinary", async () => {
    await expect(verifyPropertyUpload(ownerId, "rental-platform/properties/other/image", 1)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(client.api.resource).not.toHaveBeenCalled();
  });
  it("accepts only a verified Cloudinary image with matching immutable metadata", async () => {
    client.api.resource.mockResolvedValue({
      public_id: `rental-platform/properties/${ownerId}/image`,
      version: 3,
      format: "webp",
      bytes: 1000,
      secure_url: "https://res.cloudinary.com/cloud/image/upload/image.webp",
      width: 800,
      height: 600,
    });
    await expect(
      verifyPropertyUpload(ownerId, `rental-platform/properties/${ownerId}/image`, 3),
    ).resolves.toMatchObject({ format: "webp", bytes: 1000 });
  });
  it("reports provider timeouts as temporary service failures", async () => {
    client.api.resource.mockRejectedValue(new OperationTimeoutError("Cloudinary image verification timed out."));

    await expect(verifyPropertyUpload(ownerId, `rental-platform/properties/${ownerId}/image`, 3)).rejects.toMatchObject(
      { code: "UPLOAD_PROVIDER_TIMEOUT", status: 503 },
    );
  });
});
