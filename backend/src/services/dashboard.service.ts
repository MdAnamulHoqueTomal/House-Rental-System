import type { DashboardMetricKey, DealStatus, VisitStatus } from "@rental/contracts";
import { Types } from "mongoose";

import type { AuthenticatedUser } from "../types/express.js";
import { countDealsByStatuses, countDealsForParticipant } from "../repositories/deal.repository.js";
import { countPropertiesByStatus, countPropertiesForOwner } from "../repositories/property.repository.js";
import {
  countUpcomingVisitsForParticipant,
  countVisitsByStatuses,
  countVisitsForParticipant,
} from "../repositories/visit.repository.js";
import { countActionablePendingVerificationCases } from "../repositories/verification.repository.js";
import {
  countUnreadNotificationsForRecipient,
  listNotificationsForRecipient,
} from "../repositories/notification.repository.js";

const ACTIVE_VISIT_STATUSES: VisitStatus[] = ["PENDING", "DATE_CONFIRMED", "AGENT_ASSIGNED", "VISITED"];
const ACTIVE_DEAL_STATUSES: DealStatus[] = ["AWAITING_PAYMENT", "PAYMENT_CONFIRMED", "CONTACT_RELEASED"];

/** Builds a live, role-scoped dashboard without exposing data outside the actor's grants. */
export async function getDashboardOverview(actor: AuthenticatedUser, now = new Date()) {
  const userId = new Types.ObjectId(actor.id);
  const [recentNotifications, unreadCount] = await Promise.all([
    listNotificationsForRecipient(userId, 5),
    countUnreadNotificationsForRecipient(userId),
  ]);

  const metrics =
    actor.role === "HOUSE_OWNER"
      ? await ownerMetrics(userId, unreadCount, now)
      : actor.role === "CLIENT"
        ? await clientMetrics(userId, unreadCount, now)
        : await staffMetrics(actor, unreadCount);

  return { role: actor.role, metrics, recentNotifications };
}

async function ownerMetrics(userId: Types.ObjectId, unreadCount: number, now: Date) {
  const participant = { role: "HOUSE_OWNER" as const, userId };
  const [totalProperties, activeProperties, activeVisits, upcomingVisits, activeDeals] = await Promise.all([
    countPropertiesForOwner(userId),
    countPropertiesForOwner(userId, "ACTIVE"),
    countVisitsForParticipant(participant, ACTIVE_VISIT_STATUSES),
    countUpcomingVisitsForParticipant(participant, now),
    countDealsForParticipant(participant, ACTIVE_DEAL_STATUSES),
  ]);
  return metricRows([
    ["MY_TOTAL_PROPERTIES", totalProperties],
    ["MY_ACTIVE_PROPERTIES", activeProperties],
    ["MY_ACTIVE_VISITS", activeVisits],
    ["MY_UPCOMING_VISITS", upcomingVisits],
    ["MY_ACTIVE_DEALS", activeDeals],
    ["UNREAD_NOTIFICATIONS", unreadCount],
  ]);
}

async function clientMetrics(userId: Types.ObjectId, unreadCount: number, now: Date) {
  const participant = { role: "CLIENT" as const, userId };
  const [activeVisits, upcomingVisits, activeDeals] = await Promise.all([
    countVisitsForParticipant(participant, ACTIVE_VISIT_STATUSES),
    countUpcomingVisitsForParticipant(participant, now),
    countDealsForParticipant(participant, ACTIVE_DEAL_STATUSES),
  ]);
  return metricRows([
    ["MY_ACTIVE_VISITS", activeVisits],
    ["MY_UPCOMING_VISITS", upcomingVisits],
    ["MY_ACTIVE_DEALS", activeDeals],
    ["UNREAD_NOTIFICATIONS", unreadCount],
  ]);
}

async function staffMetrics(actor: AuthenticatedUser, unreadCount: number) {
  const metrics: Array<Promise<[DashboardMetricKey, number]>> = [
    Promise.resolve(["UNREAD_NOTIFICATIONS", unreadCount]),
  ];
  const has = (permission: AuthenticatedUser["permissions"][number]) =>
    actor.isSuperAdmin || actor.permissions.includes(permission);

  if (has("USER_VERIFICATION")) {
    metrics.push(countActionablePendingVerificationCases().then((value) => ["PENDING_VERIFICATIONS", value]));
  }
  if (has("LISTING_MANAGEMENT")) {
    metrics.push(countPropertiesByStatus("PENDING_REVIEW").then((value) => ["PENDING_PROPERTIES", value]));
  }
  if (has("VISIT_COORDINATION") || has("AGENT_ASSIGNMENT") || has("DEAL_FINALIZATION")) {
    metrics.push(countVisitsByStatuses(ACTIVE_VISIT_STATUSES).then((value) => ["ACTIVE_VISITS", value]));
  }
  if (has("DEAL_FINALIZATION")) {
    metrics.push(countDealsByStatuses(["AWAITING_PAYMENT"]).then((value) => ["AWAITING_PAYMENT_DEALS", value]));
  }
  return metricRows(await Promise.all(metrics));
}

function metricRows(rows: Array<[DashboardMetricKey, number]>) {
  return rows.map(([key, value]) => ({ key, value }));
}
