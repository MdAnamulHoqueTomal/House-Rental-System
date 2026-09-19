export interface ViewingSlotViewInput {
  _id: { toString(): string };
  startAt: Date;
  endAt: Date;
  timezone: string;
  capacity: number;
  reservedCount: number;
  status: string;
  revision: number;
}

export function presentPublicViewingSlot(slot: ViewingSlotViewInput) {
  return {
    id: String(slot._id),
    startAt: slot.startAt,
    endAt: slot.endAt,
    timezone: slot.timezone,
    capacity: slot.capacity,
    remainingCapacity: Math.max(0, slot.capacity - slot.reservedCount),
    revision: slot.revision,
  };
}

export function presentOwnerViewingSlot(slot: ViewingSlotViewInput) {
  return {
    ...presentPublicViewingSlot(slot),
    status: slot.status,
    reservedCount: slot.reservedCount,
  };
}
