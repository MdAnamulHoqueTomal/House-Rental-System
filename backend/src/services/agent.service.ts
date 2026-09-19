import { randomBytes } from "node:crypto";

import type { CreateAgentProfileDto, UpdateAgentProfileDto, UserRole } from "@rental/contracts";
import { type ClientSession, Types } from "mongoose";

import {
  createAgent,
  findAgentByEmail,
  findAgentByIdForManagement,
  listAgentsForManagement,
  updateAgentProfileConditionally,
} from "../repositories/agent.repository.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { hashIdentifier } from "../utils/crypto.js";
import { encryptPrivateField } from "../utils/field-encryption.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";
import { requireEncryptionKey } from "../views/agent.view.js";

export interface AgentActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

interface AgentActor {
  id: string;
  role: UserRole;
}

export function listManagedAgents() {
  return listAgentsForManagement();
}

export async function createManagedAgent(actor: AgentActor, input: CreateAgentProfileDto, meta: AgentActionMeta) {
  const key = requireEncryptionKey();
  if (await findAgentByEmail(input.email)) {
    throw new HttpError(409, "AGENT_EMAIL_CONFLICT", "An Agent profile with that email already exists.");
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withTransaction(async (session) => {
        const agent = await createAgent(
          {
            employeeCode: generateEmployeeCode(),
            displayName: input.displayName,
            email: input.email,
            phoneEncrypted: encryptPrivateField(input.phone, key),
            whatsappPhoneEncrypted: encryptPrivateField(input.whatsappPhone, key),
          },
          { session },
        );
        await appendAgentAudit(actor, agent.id, "AGENT_CREATED", input.reason, null, ["profile"], meta, session);
        return agent;
      });
    } catch (error) {
      if (isDuplicateKeyOn(error, "employeeCode") && attempt < 2) continue;
      if (isDuplicateKeyOn(error, "email")) {
        throw new HttpError(409, "AGENT_EMAIL_CONFLICT", "An Agent profile with that email already exists.");
      }
      throw error;
    }
  }
  throw new HttpError(409, "AGENT_CODE_CONFLICT", "Could not allocate a unique Agent employee code.");
}

export async function updateManagedAgent(
  actor: AgentActor,
  agentId: string,
  input: UpdateAgentProfileDto,
  meta: AgentActionMeta,
) {
  const id = objectId(agentId);
  const current = await findAgentByIdForManagement(id);
  if (!current) throw new HttpError(404, "NOT_FOUND", "Agent profile not found.");
  if (input.email && input.email !== current.email && (await findAgentByEmail(input.email))) {
    throw new HttpError(409, "AGENT_EMAIL_CONFLICT", "An Agent profile with that email already exists.");
  }

  const nextStatus = input.status ?? current.status;
  const nextAvailable = input.available ?? current.available;
  if (nextStatus !== "ACTIVE" && nextAvailable) {
    throw new HttpError(409, "AGENT_STATUS_CONFLICT", "A suspended or inactive Agent cannot be available.");
  }

  const key = requireEncryptionKey();
  const updates = {
    ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
    ...(input.email !== undefined ? { email: input.email } : {}),
    ...(input.phone !== undefined ? { phoneEncrypted: encryptPrivateField(input.phone, key) } : {}),
    ...(input.whatsappPhone !== undefined
      ? { whatsappPhoneEncrypted: encryptPrivateField(input.whatsappPhone, key) }
      : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.available !== undefined ? { available: input.available } : {}),
  };
  const changedFields = Object.keys(updates).map((field) => field.replace("Encrypted", ""));

  try {
    return await withTransaction(async (session) => {
      const updated = await updateAgentProfileConditionally(id, input.expectedRevision, updates, { session });
      if (!updated) {
        throw new HttpError(409, "AGENT_REVISION_CONFLICT", "Agent profile state changed. Refresh and retry.");
      }
      await appendAgentAudit(
        actor,
        updated.id,
        "AGENT_UPDATED",
        input.reason,
        { status: current.status, available: current.available },
        changedFields,
        meta,
        session,
      );
      return updated;
    });
  } catch (error) {
    if (isDuplicateKeyOn(error, "email")) {
      throw new HttpError(409, "AGENT_EMAIL_CONFLICT", "An Agent profile with that email already exists.");
    }
    throw error;
  }
}

function generateEmployeeCode() {
  return `AGT-${randomBytes(6).toString("hex").toUpperCase()}`;
}

async function appendAgentAudit(
  actor: AgentActor,
  targetId: string,
  action: string,
  reason: string,
  safeBefore: Record<string, unknown> | null,
  changedFields: string[],
  meta: AgentActionMeta,
  session: ClientSession,
) {
  await appendAuditLog(
    {
      actorUserId: objectId(actor.id),
      actorRole: actor.role,
      action,
      targetType: "AgentProfile",
      targetId,
      requestId: meta.requestId,
      ipHash: hashIdentifier(meta.ipAddress),
      userAgentSummary: meta.userAgent.slice(0, 300),
      reason,
      safeBefore,
      safeAfter: { changedFields },
    },
    { session },
  );
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}

function isDuplicateKeyOn(error: unknown, field: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000 &&
    "keyPattern" in error &&
    typeof error.keyPattern === "object" &&
    error.keyPattern !== null &&
    field in error.keyPattern
  );
}
