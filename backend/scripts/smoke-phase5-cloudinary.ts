import { randomUUID } from "node:crypto";

import { getCloudinaryClient } from "../src/config/cloudinary.js";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { AdminPermissionGrantModel } from "../src/models/AdminPermissionGrant.js";
import { OwnerPropertyQuotaModel } from "../src/models/OwnerPropertyQuota.js";
import { PropertyModel } from "../src/models/Property.js";
import { UserModel } from "../src/models/User.js";
import { signAccessToken } from "../src/utils/tokens.js";

const smokeId = randomUUID();
const ownerEmail = `phase5-owner-${smokeId}@example.test`;
const reviewerEmail = `phase5-reviewer-${smokeId}@example.test`;
const testImage = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL8xQAAAABJRU5ErkJggg==",
  "base64",
);

let uploadedPublicId: string | undefined;
let ownerId: string | undefined;
let reviewerId: string | undefined;
let propertyId: string | undefined;

if (env.nodeEnv === "production") {
  throw new Error("The Phase 5 Cloudinary smoke test is restricted to non-production environments.");
}
if (!env.accessTokenSecret) {
  throw new Error("ACCESS_TOKEN_SECRET is required for the authenticated smoke test.");
}

try {
  await connectDatabase();

  const owner = await UserModel.create({
    email: ownerEmail,
    displayName: "Phase 5 Smoke Owner",
    passwordHash: "local-smoke-only",
    role: "HOUSE_OWNER",
    emailVerifiedAt: new Date(),
    verificationStatus: "APPROVED",
  });
  ownerId = owner.id;

  const reviewer = await UserModel.create({
    email: reviewerEmail,
    displayName: "Phase 5 Smoke Reviewer",
    passwordHash: "local-smoke-only",
    role: "ADMIN",
    emailVerifiedAt: new Date(),
  });
  reviewerId = reviewer.id;
  await AdminPermissionGrantModel.create({
    adminUserId: reviewer._id,
    permission: "LISTING_MANAGEMENT",
    grantedByUserId: reviewer._id,
    grantReason: "Local Phase 5 Cloudinary smoke test.",
  });

  const ownerToken = accessToken(owner.id, "HOUSE_OWNER");
  const reviewerToken = accessToken(reviewer.id, "ADMIN");
  const signature = await api<{ upload: UploadSignature }>("/uploads/signature", ownerToken, {
    method: "POST",
    body: { filename: "phase5-smoke.png" },
  });

  const form = new FormData();
  form.set("file", new Blob([testImage], { type: "image/png" }), "phase5-smoke.png");
  form.set("api_key", signature.upload.apiKey);
  form.set("timestamp", String(signature.upload.timestamp));
  form.set("signature", signature.upload.signature);
  form.set("folder", signature.upload.folder);
  form.set("public_id", signature.upload.publicId);
  form.set("overwrite", "false");
  form.set("allowed_formats", signature.upload.signedParameters.allowedFormats);
  const cloudinaryResponse = await fetch(signature.upload.uploadUrl, { method: "POST", body: form });
  if (!cloudinaryResponse.ok) throw new Error(`Cloudinary upload failed with HTTP ${cloudinaryResponse.status}.`);
  const uploaded = (await cloudinaryResponse.json()) as { public_id?: string; version?: number };
  if (!uploaded.public_id || !uploaded.version) throw new Error("Cloudinary returned incomplete upload metadata.");
  uploadedPublicId = uploaded.public_id;

  const verified = await api<{ asset: { publicId: string; version: number } }>("/uploads/verify", ownerToken, {
    method: "POST",
    body: { publicId: uploaded.public_id, version: uploaded.version },
  });
  if (verified.asset.publicId !== uploaded.public_id || verified.asset.version !== uploaded.version) {
    throw new Error("The API did not verify the uploaded Cloudinary asset.");
  }

  const created = await api<{ property: { id: string; status: string } }>("/properties", ownerToken, {
    method: "POST",
    body: {
      title: "Phase 5 Cloudinary Smoke Listing",
      description: "A temporary listing created only to verify the Phase 5 direct-upload acceptance flow.",
      rentAmountMinor: 100000,
      address: "Dhaka",
      location: { type: "Point", coordinates: [90.4125, 23.8103] },
      type: "APARTMENT",
      bedrooms: 1,
      bathrooms: 1,
      media: [{ publicId: uploaded.public_id, version: uploaded.version }],
    },
  });
  if (created.property.status !== "DRAFT") throw new Error("The uploaded listing was not created as a draft.");
  propertyId = created.property.id;

  const submitted = await api<{ property: { status: string } }>(`/properties/${propertyId}/submit`, ownerToken, {
    method: "POST",
    body: { termsAccepted: true },
  });
  if (submitted.property.status !== "PENDING_REVIEW") throw new Error("The uploaded listing was not submitted.");

  const reviewed = await api<{ property: { status: string } }>(`/properties/${propertyId}/review`, reviewerToken, {
    method: "POST",
    body: { action: "APPROVE" },
  });
  if (reviewed.property.status !== "ACTIVE") throw new Error("The reviewer could not approve the uploaded listing.");

  const publicDetail = await api<{ property: { id: string } }>(`/properties/${propertyId}`);
  if (publicDetail.property.id !== propertyId) throw new Error("The approved listing is not visible to the public.");

  console.log(
    "Phase 5 Cloudinary smoke passed: signed upload, verified media, submission, approval, and public discovery.",
  );
} finally {
  if (uploadedPublicId) {
    await getCloudinaryClient().uploader.destroy(uploadedPublicId, {
      resource_type: "image",
      type: "upload",
      invalidate: true,
    });
  }
  if (propertyId) await PropertyModel.deleteOne({ _id: propertyId });
  if (ownerId) await OwnerPropertyQuotaModel.deleteOne({ ownerUserId: ownerId });
  if (reviewerId) await AdminPermissionGrantModel.deleteMany({ adminUserId: reviewerId });
  await UserModel.deleteMany({ email: { $in: [ownerEmail, reviewerEmail] } });
  await disconnectDatabase();
}

interface UploadSignature {
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  uploadUrl: string;
  signedParameters: { allowedFormats: string };
}

function accessToken(id: string, role: "HOUSE_OWNER" | "ADMIN") {
  return signAccessToken({ sub: id, role, jti: randomUUID() }, env.accessTokenSecret!, 15);
}

async function api<T>(path: string, token?: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${env.port}/api/v1${path}`, {
    method: options.method ?? "GET",
    headers: {
      origin: env.primaryFrontendOrigin,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(options.body ? { "content-type": "application/json" } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const payload = (await response.json()) as { data?: T; error?: { code?: string } };
  if (!response.ok || !payload.data)
    throw new Error(`API ${path} failed with ${payload.error?.code ?? response.status}.`);
  return payload.data;
}
