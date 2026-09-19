import type { VisitAvailabilityUpdateDto } from "@rental/contracts";

import { HttpError } from "./http-error.js";

export const VISIT_SLOT_MINUTES = 30;
export const VISIT_MINIMUM_LEAD_HOURS = 24;
export const VISIT_SCHEDULING_HORIZON_DAYS = 30;
export const VISIT_CANDIDATE_CAP = 500;

const SLOT_MS = VISIT_SLOT_MINUTES * 60_000;
const LEAD_MS = VISIT_MINIMUM_LEAD_HOURS * 60 * 60_000;
const HORIZON_MS = VISIT_SCHEDULING_HORIZON_DAYS * 24 * 60 * 60_000;

export interface VisitAvailabilityWindow {
  startAt: Date;
  endAt: Date;
}

export interface ParticipantVisitAvailability {
  timezone: string;
  windows: VisitAvailabilityWindow[];
  updatedAt: Date;
}

export interface VisitCandidate {
  startAt: Date;
  endAt: Date;
}

/** Applies the approved development scheduling policy and normalizes all instants to UTC Dates. */
export function normalizeVisitAvailability(input: VisitAvailabilityUpdateDto, now = new Date()) {
  assertIanaTimezone(input.timezone);
  const earliest = now.getTime() + LEAD_MS;
  const latest = now.getTime() + HORIZON_MS;
  const windows = input.windows
    .map((window) => ({ startAt: new Date(window.startAt), endAt: new Date(window.endAt) }))
    .sort((left, right) => left.startAt.getTime() - right.startAt.getTime());

  for (const [index, window] of windows.entries()) {
    const start = window.startAt.getTime();
    const end = window.endAt.getTime();
    if (start < earliest) {
      throw availabilityError(`Window ${index + 1} must start at least ${VISIT_MINIMUM_LEAD_HOURS} hours from now.`);
    }
    if (end > latest) {
      throw availabilityError(
        `Window ${index + 1} must end within the ${VISIT_SCHEDULING_HORIZON_DAYS}-day scheduling horizon.`,
      );
    }
    if (end - start < SLOT_MS) {
      throw availabilityError(`Window ${index + 1} must allow at least ${VISIT_SLOT_MINUTES} minutes.`);
    }
    const previous = windows[index - 1];
    if (previous && start < previous.endAt.getTime()) {
      throw availabilityError("Availability windows cannot overlap or be duplicated.");
    }
  }

  return { timezone: input.timezone, windows, updatedAt: now } satisfies ParticipantVisitAvailability;
}

/** Produces deterministic 30-minute slots fully contained in both participants' current UTC windows. */
export function computeVisitCandidates(
  client: ParticipantVisitAvailability | null | undefined,
  owner: ParticipantVisitAvailability | null | undefined,
  now = new Date(),
) {
  if (!client || !owner) return { candidates: [] as VisitCandidate[], cap: VISIT_CANDIDATE_CAP, truncated: false };
  const earliest = now.getTime() + LEAD_MS;
  const candidates: VisitCandidate[] = [];
  const seen = new Set<number>();
  let truncated = false;

  for (const clientWindow of client.windows) {
    for (const ownerWindow of owner.windows) {
      const overlapStart = Math.max(clientWindow.startAt.getTime(), ownerWindow.startAt.getTime(), earliest);
      const overlapEnd = Math.min(clientWindow.endAt.getTime(), ownerWindow.endAt.getTime());
      for (let start = overlapStart; start + SLOT_MS <= overlapEnd; start += SLOT_MS) {
        if (seen.has(start)) continue;
        if (candidates.length >= VISIT_CANDIDATE_CAP) {
          truncated = true;
          break;
        }
        seen.add(start);
        candidates.push({ startAt: new Date(start), endAt: new Date(start + SLOT_MS) });
      }
      if (truncated) break;
    }
    if (truncated) break;
  }

  candidates.sort((left, right) => left.startAt.getTime() - right.startAt.getTime());
  return { candidates, cap: VISIT_CANDIDATE_CAP, truncated };
}

function assertIanaTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone }).format();
  } catch {
    throw availabilityError("Timezone must be a valid IANA timezone name.");
  }
}

function availabilityError(message: string) {
  return new HttpError(400, "VISIT_AVAILABILITY_INVALID", message);
}
