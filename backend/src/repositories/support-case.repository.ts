import type { SupportCaseStatus } from "@rental/contracts";
import type { Types } from "mongoose";

import { SupportCaseModel, type SupportCaseCategory } from "../models/SupportCase.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateSupportCaseInput {
  requesterUserId: Types.ObjectId;
  relatedUserIds?: Types.ObjectId[];
  category: SupportCaseCategory;
  subject: string;
  description: string;
}

export async function createSupportCase(input: CreateSupportCaseInput, options: RepositoryWriteOptions = {}) {
  const supportCase = new SupportCaseModel(input);
  await supportCase.save(sessionOption(options));
  return supportCase;
}

export function findSupportCaseForParticipant(supportCaseId: Types.ObjectId, userId: Types.ObjectId) {
  return SupportCaseModel.findOne({
    _id: supportCaseId,
    $or: [{ requesterUserId: userId }, { relatedUserIds: userId }],
  })
    .lean()
    .exec();
}

export function listSupportQueue(status: SupportCaseStatus, limit = 50) {
  return SupportCaseModel.find({ status }).sort({ updatedAt: 1, _id: 1 }).limit(limit).lean().exec();
}
