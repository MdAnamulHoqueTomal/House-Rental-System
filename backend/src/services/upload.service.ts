import { randomUUID } from "node:crypto";
import { Types } from "mongoose";

import { getCloudinaryClient } from "../config/cloudinary.js";
import type { CloudinaryAsset } from "../models/Property.js";
import { findUserById } from "../repositories/user.repository.js";
import { createVerificationUpload } from "../repositories/verification-upload.repository.js";
import { HttpError } from "../utils/http-error.js";
import { OperationTimeoutError, withTimeout } from "../utils/with-timeout.js";

const UPLOAD_TTL_SECONDS = 5 * 60;
const UNCONSUMED_VERIFICATION_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 10_000_000;
const ALLOWED_FORMATS = ["jpg", "jpeg", "png", "webp"] as const;
const CLOUDINARY_LOOKUP_TIMEOUT_MS = 8_000;

/** Creates a narrowly scoped, short-lived signature for a verified Owner's direct image upload. */
export async function createPropertyUploadSignature(ownerId: string) {
  if (!Types.ObjectId.isValid(ownerId)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  const owner = await findUserById(new Types.ObjectId(ownerId));
  if (!owner || owner.role !== "HOUSE_OWNER" || owner.verificationStatus !== "APPROVED") {
    throw new HttpError(403, "VERIFICATION_REQUIRED", "An approved house-owner verification is required.");
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = propertyFolder(ownerId);
  const publicId = randomUUID();
  const client = getCloudinaryClient();
  const parameters = {
    folder,
    public_id: publicId,
    timestamp,
    overwrite: false,
    allowed_formats: ALLOWED_FORMATS.join(","),
  };
  return {
    apiKey: client.config().api_key,
    cloudName: client.config().cloud_name,
    folder,
    publicId,
    timestamp,
    signature: client.utils.api_sign_request(parameters, client.config().api_secret!),
    expiresAt: new Date((timestamp + UPLOAD_TTL_SECONDS) * 1000),
    uploadUrl: `https://api.cloudinary.com/v1_1/${client.config().cloud_name}/image/upload`,
    allowedFormats: ALLOWED_FORMATS,
    maxBytes: MAX_IMAGE_BYTES,
    signedParameters: { allowedFormats: parameters.allowed_formats },
  };
}

/** Fetches and validates a just-uploaded asset before it can be attached to an Owner's property. */
export async function verifyPropertyUpload(
  ownerId: string,
  publicId: string,
  version: number,
): Promise<CloudinaryAsset> {
  if (!publicId.startsWith(`${propertyFolder(ownerId)}/`)) {
    throw new HttpError(403, "FORBIDDEN", "The uploaded asset does not belong to this owner.");
  }
  let resource: Record<string, unknown>;
  try {
    resource = (await withTimeout(
      getCloudinaryClient().api.resource(publicId, {
        resource_type: "image",
        type: "upload",
      }),
      CLOUDINARY_LOOKUP_TIMEOUT_MS,
      "Cloudinary image verification timed out.",
    )) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof OperationTimeoutError) {
      throw new HttpError(503, "UPLOAD_PROVIDER_TIMEOUT", "Image verification is temporarily unavailable.");
    }
    throw new HttpError(400, "UPLOAD_NOT_FOUND", "The uploaded image could not be verified.");
  }
  const format = String(resource.format ?? "").toLowerCase();
  const bytes = Number(resource.bytes);
  if (
    String(resource.public_id) !== publicId ||
    Number(resource.version) !== version ||
    !ALLOWED_FORMATS.includes(format as (typeof ALLOWED_FORMATS)[number]) ||
    !Number.isInteger(bytes) ||
    bytes < 1 ||
    bytes > MAX_IMAGE_BYTES
  ) {
    throw new HttpError(400, "UPLOAD_INVALID", "The uploaded image does not meet platform requirements.");
  }
  const secureUrl = String(resource.secure_url ?? "");
  const width = Number(resource.width);
  const height = Number(resource.height);
  if (
    !secureUrl.startsWith("https://") ||
    !Number.isInteger(width) ||
    width < 1 ||
    !Number.isInteger(height) ||
    height < 1
  )
    throw new HttpError(400, "UPLOAD_INVALID", "The uploaded image metadata is invalid.");
  return { publicId, secureUrl, version, format, width, height, bytes };
}

/** Creates a private Cloudinary upload signature for an applicant's identity document. */
export async function createVerificationDocumentUploadSignature(applicantId: string) {
  if (!Types.ObjectId.isValid(applicantId)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  const applicant = await findUserById(new Types.ObjectId(applicantId));
  if (!applicant || !["HOUSE_OWNER", "CLIENT"].includes(applicant.role) || !applicant.emailVerifiedAt)
    throw new HttpError(403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before uploading identity documents.");
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `rental-platform/verification/${applicantId}`;
  const publicId = randomUUID();
  const client = getCloudinaryClient();
  const parameters = {
    folder,
    public_id: publicId,
    timestamp,
    type: "private",
    overwrite: false,
    allowed_formats: ALLOWED_FORMATS.join(","),
  };
  return {
    apiKey: client.config().api_key,
    cloudName: client.config().cloud_name,
    folder,
    publicId,
    timestamp,
    signature: client.utils.api_sign_request(parameters, client.config().api_secret!),
    expiresAt: new Date((timestamp + UPLOAD_TTL_SECONDS) * 1000),
    uploadUrl: `https://api.cloudinary.com/v1_1/${client.config().cloud_name}/image/upload`,
    allowedFormats: ALLOWED_FORMATS,
    maxBytes: MAX_IMAGE_BYTES,
    type: "private" as const,
    signedParameters: { allowedFormats: parameters.allowed_formats },
  };
}

/** Verifies private-document ownership and translates trusted Cloudinary metadata for a verification case. */
export async function verifyVerificationDocumentUpload(
  applicantId: string,
  publicId: string,
  version: number,
  checksumSha256: string,
): Promise<{ id: string }> {
  const folder = `rental-platform/verification/${applicantId}`;
  if (!publicId.startsWith(`${folder}/`) || !/^[a-f0-9]{64}$/.test(checksumSha256))
    throw new HttpError(400, "UPLOAD_INVALID", "Private document metadata is invalid.");
  try {
    const resource = (await withTimeout(
      getCloudinaryClient().api.resource(publicId, {
        resource_type: "image",
        type: "private",
      }),
      CLOUDINARY_LOOKUP_TIMEOUT_MS,
      "Cloudinary document verification timed out.",
    )) as Record<string, unknown>;
    const format = String(resource.format ?? "").toLowerCase();
    const bytes = Number(resource.bytes);
    if (
      String(resource.public_id) !== publicId ||
      Number(resource.version) !== version ||
      !ALLOWED_FORMATS.includes(format as (typeof ALLOWED_FORMATS)[number]) ||
      !Number.isInteger(bytes) ||
      bytes < 1 ||
      bytes > MAX_IMAGE_BYTES
    )
      throw new Error();
    const verifiedAt = new Date();
    const upload = await createVerificationUpload({
      applicantUserId: new Types.ObjectId(applicantId),
      publicId,
      version,
      mimeType: `image/${format === "jpg" ? "jpeg" : format}`,
      sizeBytes: bytes,
      checksumSha256,
      verifiedAt,
      expiresAt: new Date(verifiedAt.getTime() + UNCONSUMED_VERIFICATION_UPLOAD_TTL_MS),
    });
    return { id: String(upload._id) };
  } catch (error) {
    if (error instanceof OperationTimeoutError) {
      throw new HttpError(503, "UPLOAD_PROVIDER_TIMEOUT", "Document verification is temporarily unavailable.");
    }
    throw new HttpError(400, "UPLOAD_NOT_FOUND", "The private document could not be verified.");
  }
}

function propertyFolder(ownerId: string) {
  return `rental-platform/properties/${ownerId}`;
}
