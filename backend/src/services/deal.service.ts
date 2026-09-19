import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";

import { appendAuditLog } from "../repositories/audit.repository.js";
import {
  cancelAwaitingPaymentDeal,
  listDealsForParticipant,
  listDealsForStaff,
} from "../repositories/deal.repository.js";
import { createNotification } from "../repositories/notification.repository.js";
import { hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";

interface DealActor {
  id: string;
  role: UserRole;
}

/** Lists participant-owned Deals without exposing unrelated records. */
export function listParticipantDeals(actor: DealActor) {
  if (actor.role !== "CLIENT" && actor.role !== "HOUSE_OWNER") {
    throw new HttpError(403, "FORBIDDEN", "Participant Deal access is required.");
  }
  return listDealsForParticipant({ userId: objectId(actor.id), role: actor.role });
}

/** Returns a bounded Deal queue after route-level finalization permission enforcement. */
export function listStaffDealQueue() {
  return listDealsForStaff();
}

/** Staff may cancel only a pre-payment reservation, preserving every paid/contact-released financial record. */
export async function cancelUnpaidDeal(
  actor: DealActor,
  dealId: string,
  reason: string,
  meta: { requestId: string; ipAddress: string; userAgent: string },
) {
  const actorUserId = objectId(actor.id);
  const id = objectId(dealId);
  return withTransaction(async (session) => {
    const deal = await cancelAwaitingPaymentDeal(id, actorUserId, reason.trim(), { session });
    if (!deal) throw new HttpError(409, "DEAL_NOT_CANCELLABLE", "Only an unpaid, active Deal can be cancelled.");
    await appendAuditLog(
      {
        actorUserId,
        actorRole: actor.role,
        action: "DEAL_CANCELLED",
        targetType: "Deal",
        targetId: String(deal._id),
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: reason.trim(),
        safeBefore: { status: "AWAITING_PAYMENT", propertyId: String(deal.propertyId) },
        safeAfter: { status: deal.status },
      },
      { session },
    );
    await Promise.all(
      [deal.ownerUserId, deal.clientUserId].map((recipientUserId) =>
        createNotification(
          {
            recipientUserId,
            type: "DEAL",
            title: "Rental Deal cancelled",
            body: "Platform staff cancelled the unpaid Deal. The owner may schedule reavailability when ready.",
            route: "/deals",
          },
          { session },
        ),
      ),
    );
    return deal;
  });
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}
