import type { VerificationStatus } from "@rental/contracts";
import type { Types } from "mongoose";

import { UserModel } from "../models/User.js";
import { VerificationCaseModel, type VerificationCase } from "../models/VerificationCase.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateVerificationCaseInput {
  applicantUserId: Types.ObjectId;
  documentUploadIds: Types.ObjectId[];
  submittedAt: Date;
  /** Snapshot of the applicant's current phone number, shown to the reviewer. */
  phoneNumber: string;
}

export async function createVerificationCase(input: CreateVerificationCaseInput, options: RepositoryWriteOptions = {}) {
  const verificationCase = new VerificationCaseModel(input);
  await verificationCase.save(sessionOption(options));
  return verificationCase;
}

export function listVerificationCasesForApplicant(applicantUserId: Types.ObjectId, limit = 20) {
  return VerificationCaseModel.find({ applicantUserId }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean().exec();
}

/** Returns the applicant's currently pending case without selecting private upload references. */
export function findPendingVerificationCaseForApplicant(applicantUserId: Types.ObjectId) {
  return VerificationCaseModel.findOne({ applicantUserId, status: "PENDING" }).lean().exec();
}

export function findVerificationCaseWithPrivateDocuments(
  verificationCaseId: Types.ObjectId,
  applicantUserId?: Types.ObjectId,
) {
  return VerificationCaseModel.findOne({
    _id: verificationCaseId,
    ...(applicantUserId ? { applicantUserId } : {}),
  })
    .select("+documentUploadIds")
    .exec();
}

interface VerificationReviewApplicant {
  _id: Types.ObjectId;
  displayName: string;
  email: string;
  role: "HOUSE_OWNER" | "CLIENT";
}

export interface ActionablePendingVerificationCase extends VerificationCase {
  _id: Types.ObjectId;
  applicant: VerificationReviewApplicant;
  /** Legacy field retained only so historical cases can report their document count. */
  documents?: unknown[];
}

export interface ActionablePendingVerificationQueue {
  verificationCases: ActionablePendingVerificationCase[];
  total: number;
  integrityExceptionCount: number;
}

const actionableApplicantMatch = {
  "applicants.0": { $exists: true },
  "applicants.status": "ACTIVE",
  "applicants.role": { $in: ["HOUSE_OWNER", "CLIENT"] },
} as const;

/**
 * Returns a bounded queue and its unbounded total from one database snapshot.
 * Pending cases with a missing, inactive, or unsupported applicant are classified
 * as integrity exceptions instead of being silently counted as reviewable work.
 */
export async function listActionablePendingVerificationReviewQueue(limit = 50) {
  const boundedLimit = Math.min(Math.max(limit, 1), 100);
  const [result] = await VerificationCaseModel.aggregate<{
    verificationCases: ActionablePendingVerificationCase[];
    total: Array<{ count: number }>;
    allPending: Array<{ count: number }>;
  }>([
    { $match: { status: "PENDING" } },
    {
      $lookup: {
        from: UserModel.collection.name,
        localField: "applicantUserId",
        foreignField: "_id",
        pipeline: [{ $project: { _id: 1, displayName: 1, email: 1, role: 1, status: 1 } }],
        as: "applicants",
      },
    },
    {
      $facet: {
        verificationCases: [
          { $match: actionableApplicantMatch },
          { $sort: { submittedAt: 1, _id: 1 } },
          { $limit: boundedLimit },
          { $set: { applicant: { $arrayElemAt: ["$applicants", 0] } } },
          { $unset: "applicants" },
        ],
        total: [{ $match: actionableApplicantMatch }, { $count: "count" }],
        allPending: [{ $count: "count" }],
      },
    },
  ]).exec();

  const total = result?.total[0]?.count ?? 0;
  const allPending = result?.allPending[0]?.count ?? 0;
  return {
    verificationCases: result?.verificationCases ?? [],
    total,
    integrityExceptionCount: Math.max(allPending - total, 0),
  } satisfies ActionablePendingVerificationQueue;
}

/** Counts the same actionable scope used by the review queue. */
export async function countActionablePendingVerificationCases() {
  const [result] = await VerificationCaseModel.aggregate<{ count: number }>([
    { $match: { status: "PENDING" } },
    {
      $lookup: {
        from: UserModel.collection.name,
        localField: "applicantUserId",
        foreignField: "_id",
        pipeline: [{ $project: { _id: 1, role: 1, status: 1 } }],
        as: "applicants",
      },
    },
    { $match: actionableApplicantMatch },
    { $count: "count" },
  ]).exec();
  return result?.count ?? 0;
}

export function countVerificationCasesByStatus(status: VerificationStatus) {
  return VerificationCaseModel.countDocuments({ status }).exec();
}

/** Atomically records a final reviewer decision on a pending verification case. */
export function decidePendingVerificationCase(
  verificationCaseId: Types.ObjectId,
  reviewerUserId: Types.ObjectId,
  status: Extract<VerificationStatus, "APPROVED" | "REJECTED">,
  rejectionReason: string | null,
  reviewedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return VerificationCaseModel.findOneAndUpdate(
    { _id: verificationCaseId, status: "PENDING" },
    {
      $set: {
        status,
        reviewedAt,
        reviewedByUserId: reviewerUserId,
        rejectionReason,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}
