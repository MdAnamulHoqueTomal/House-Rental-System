import { PLATFORM_POLICY, type ViewingSlotInputDto } from "@rental/contracts";

import { HttpError } from "./http-error.js";

export function validateViewingSlotSchedule(slot: ViewingSlotInputDto, now = new Date()) {
  const start = Date.parse(slot.startAt);
  const minimum = now.getTime() + PLATFORM_POLICY.viewingSlots.minimumLeadHours * 3_600_000;
  const maximum = now.getTime() + PLATFORM_POLICY.viewingSlots.schedulingHorizonDays * 86_400_000;
  if (start < minimum || start > maximum) {
    throw new HttpError(
      400,
      "VIEWING_SLOT_OUTSIDE_SCHEDULING_WINDOW",
      `Viewing slots require ${PLATFORM_POLICY.viewingSlots.minimumLeadHours} hours' notice and must be within ${PLATFORM_POLICY.viewingSlots.schedulingHorizonDays} days.`,
    );
  }
}

export function viewingSlotEditCutoff(now = new Date()) {
  return new Date(now.getTime() + PLATFORM_POLICY.viewingSlots.editCutoffHours * 3_600_000);
}
