import type { Types } from "mongoose";

import { VerificationUploadModel } from "../models/VerificationUpload.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateVerificationUploadInput {
  applicantUserId: Types.ObjectId;
  publicId: string;
  version: number;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  verifiedAt: Date;
  expiresAt: Date;
}

export async function createVerificationUpload(input: CreateVerificationUploadInput) {
  const upload = new VerificationUploadModel(input);
  await upload.save();
  return upload;
}

/** Atomically reserves verified uploads for an applicant's newly-created case. */
export function consumeVerificationUploads(
  applicantUserId: Types.ObjectId,
  uploadIds: Types.ObjectId[],
  verificationCaseId: Types.ObjectId,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return VerificationUploadModel.updateMany(
    {
      _id: { $in: uploadIds },
      applicantUserId,
      consumedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { consumedAt: now, expiresAt: null, verificationCaseId } },
    sessionOption(options),
  ).exec();
}

export function findVerificationUploadsForCase(verificationCaseId: Types.ObjectId) {
  return VerificationUploadModel.find({ verificationCaseId }).select("+publicId").lean().exec();
}
