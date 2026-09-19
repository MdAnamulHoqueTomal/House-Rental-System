import type { SystemSettingKey } from "@rental/contracts";
import type { Types } from "mongoose";

import { SystemSettingModel } from "../models/SystemSetting.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateSystemSettingInput {
  key: SystemSettingKey;
  version: number;
  value: unknown;
  effectiveFrom: Date;
  createdByUserId: Types.ObjectId;
  reason: string;
  isCurrent?: boolean;
}

export async function createSystemSetting(input: CreateSystemSettingInput, options: RepositoryWriteOptions = {}) {
  const setting = new SystemSettingModel(input);
  await setting.save(sessionOption(options));
  return setting;
}

export function findCurrentSystemSetting(key: SystemSettingKey, options: RepositoryWriteOptions = {}) {
  return SystemSettingModel.findOne({ key, isCurrent: true }, null, sessionOption(options)).lean().exec();
}

export function listSystemSettingHistory(key: SystemSettingKey, limit = 50) {
  return SystemSettingModel.find({ key }).sort({ version: -1 }).limit(limit).lean().exec();
}
