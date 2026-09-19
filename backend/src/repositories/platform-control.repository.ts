import type { Types } from "mongoose";

import { PLATFORM_CONTROL_ID, PlatformControlModel } from "../models/PlatformControl.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export async function createPlatformControl(
  superAdminUserId: Types.ObjectId,
  bootstrapCompletedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  const control = new PlatformControlModel({
    _id: PLATFORM_CONTROL_ID,
    superAdminUserId,
    bootstrapCompletedAt,
  });
  await control.save(sessionOption(options));
  return control;
}

export function getPlatformControl() {
  return PlatformControlModel.findById(PLATFORM_CONTROL_ID).lean().exec();
}
