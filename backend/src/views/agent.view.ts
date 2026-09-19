import type { AgentProfileDto } from "@rental/contracts";

import { env } from "../config/env.js";
import { decryptPrivateField } from "../utils/field-encryption.js";
import { HttpError } from "../utils/http-error.js";

interface ManagedAgent {
  _id: unknown;
  employeeCode: string;
  displayName: string;
  email: string | null;
  phoneEncrypted: string;
  whatsappPhoneEncrypted: string | null;
  status: AgentProfileDto["status"];
  available: boolean;
  managementRevision: number;
  createdAt: Date;
  updatedAt: Date;
}

export function presentManagedAgent(agent: ManagedAgent): AgentProfileDto {
  const key = requireEncryptionKey();
  return {
    id: String(agent._id),
    employeeCode: agent.employeeCode,
    displayName: agent.displayName,
    email: agent.email,
    phone: isVersionedEnvelope(agent.phoneEncrypted) ? decryptPrivateField(agent.phoneEncrypted, key) : null,
    whatsappPhone: isVersionedEnvelope(agent.whatsappPhoneEncrypted)
      ? decryptPrivateField(agent.whatsappPhoneEncrypted, key)
      : null,
    complete: Boolean(
      agent.email && isVersionedEnvelope(agent.phoneEncrypted) && isVersionedEnvelope(agent.whatsappPhoneEncrypted),
    ),
    status: agent.status,
    available: agent.available,
    revision: agent.managementRevision,
    createdAt: agent.createdAt.toISOString(),
    updatedAt: agent.updatedAt.toISOString(),
  };
}

function isVersionedEnvelope(value: string | null): value is string {
  return value?.startsWith("v1.") === true;
}

export function requireEncryptionKey(): string {
  if (!env.privateFieldEncryptionKey) {
    throw new HttpError(503, "PRIVATE_FIELD_KEY_NOT_CONFIGURED", "Private-field encryption is not configured.");
  }
  return env.privateFieldEncryptionKey;
}
