import type { AgentStatus } from "@rental/contracts";
import type { Types } from "mongoose";

import { AgentProfileModel } from "../models/AgentProfile.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateAgentInput {
  employeeCode: string;
  displayName: string;
  phoneEncrypted: string;
  whatsappPhoneEncrypted?: string;
  email?: string | null;
  status?: AgentStatus;
  available?: boolean;
  notes?: string | null;
}

export async function createAgent(input: CreateAgentInput, options: RepositoryWriteOptions = {}) {
  const agent = new AgentProfileModel(input);
  await agent.save(sessionOption(options));
  return agent;
}

export function findAgentByIdForManagement(agentProfileId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return AgentProfileModel.findById(agentProfileId, null, sessionOption(options))
    .select("+email +phoneEncrypted +whatsappPhoneEncrypted +notes +managementRevision")
    .exec();
}

export function findAssignableAgentById(agentProfileId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return AgentProfileModel.findOne(
    {
      _id: agentProfileId,
      status: "ACTIVE",
      available: true,
      email: { $type: "string" },
      phoneEncrypted: /^v1\./,
      whatsappPhoneEncrypted: /^v1\./,
    },
    null,
    sessionOption(options),
  ).exec();
}

export function listAgentsForManagement(limit = 100) {
  return AgentProfileModel.find()
    .select("+email +phoneEncrypted +whatsappPhoneEncrypted +managementRevision")
    .sort({ createdAt: -1, _id: -1 })
    .limit(Math.min(limit, 100))
    .exec();
}

export function findAgentByEmail(email: string) {
  return AgentProfileModel.findOne({ email }).select("_id").lean().exec();
}

export function listAssignableAgents(limit = 100) {
  return AgentProfileModel.find({
    status: "ACTIVE",
    available: true,
    email: { $type: "string" },
    phoneEncrypted: /^v1\./,
    whatsappPhoneEncrypted: /^v1\./,
  })
    .sort({ updatedAt: 1, _id: 1 })
    .limit(limit)
    .lean()
    .exec();
}

export function updateAgentProfileConditionally(
  agentProfileId: Types.ObjectId,
  expectedRevision: number,
  updates: Partial<
    Pick<
      CreateAgentInput,
      "displayName" | "email" | "phoneEncrypted" | "whatsappPhoneEncrypted" | "status" | "available"
    >
  >,
  options: RepositoryWriteOptions = {},
) {
  return AgentProfileModel.findOneAndUpdate(
    { _id: agentProfileId, managementRevision: expectedRevision },
    { $set: updates, $inc: { managementRevision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .select("+email +phoneEncrypted +whatsappPhoneEncrypted +managementRevision")
    .exec();
}

export function updateAgentAvailability(
  agentProfileId: Types.ObjectId,
  available: boolean,
  options: RepositoryWriteOptions = {},
) {
  return AgentProfileModel.findOneAndUpdate(
    { _id: agentProfileId, status: "ACTIVE" },
    { $set: { available } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}
