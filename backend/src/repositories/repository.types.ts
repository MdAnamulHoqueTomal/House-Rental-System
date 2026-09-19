import type { UserRole } from "@rental/contracts";
import type { ClientSession, Types } from "mongoose";

export interface RepositoryWriteOptions {
  session?: ClientSession;
}

export interface ParticipantScope {
  userId: Types.ObjectId;
  role: Extract<UserRole, "HOUSE_OWNER" | "CLIENT">;
}

export function sessionOption(options: RepositoryWriteOptions = {}) {
  return options.session ? { session: options.session } : {};
}
