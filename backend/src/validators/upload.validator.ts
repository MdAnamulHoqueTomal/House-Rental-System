import { z } from "zod";

/** Validates a request for a short-lived property-image upload signature. */
export const createPropertyUploadSignatureSchema = z.object({
  filename: z.string().trim().min(1).max(255),
});

/** Validates the immutable identifiers returned by Cloudinary after a direct upload. */
export const verifyPropertyUploadSchema = z.object({
  publicId: z.string().trim().min(1).max(500),
  version: z.number().int().min(1),
});
/** Validates a browser-calculated digest plus Cloudinary response identifiers for a private document. */
export const verifyVerificationDocumentSchema = verifyPropertyUploadSchema.extend({
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
});
