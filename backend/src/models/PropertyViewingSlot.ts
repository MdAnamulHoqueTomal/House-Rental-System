import { PLATFORM_POLICY, VIEWING_SLOT_STATUSES, type ViewingSlotStatus } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface PropertyViewingSlot extends AuditTimestamps {
  propertyId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  startAt: Date;
  endAt: Date;
  timezone: string;
  capacity: number;
  reservedCount: number;
  status: ViewingSlotStatus;
  revision: number;
}

const propertyViewingSlotSchema = new Schema<PropertyViewingSlot>(
  {
    propertyId: { type: Schema.Types.ObjectId, required: true, ref: "Property", immutable: true },
    ownerUserId: { type: Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    timezone: { type: String, required: true, trim: true, maxlength: 100 },
    capacity: {
      type: Number,
      required: true,
      min: PLATFORM_POLICY.viewingSlots.minimumCapacity,
      max: PLATFORM_POLICY.viewingSlots.maximumCapacity,
      validate: Number.isInteger,
    },
    reservedCount: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
    status: { type: String, required: true, enum: VIEWING_SLOT_STATUSES, default: "OPEN" },
    revision: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
  },
  auditedSchemaOptions,
);

propertyViewingSlotSchema.pre("validate", function () {
  if (this.endAt <= this.startAt) this.invalidate("endAt", "Viewing-slot end must be after its start.");
  if (this.reservedCount > this.capacity) {
    this.invalidate("reservedCount", "Viewing-slot reservations cannot exceed capacity.");
  }
});

propertyViewingSlotSchema.index(
  { propertyId: 1, startAt: 1, endAt: 1 },
  { name: "uq_property_viewing_slots_window", unique: true },
);
propertyViewingSlotSchema.index(
  { propertyId: 1, status: 1, startAt: 1, _id: 1 },
  { name: "idx_property_viewing_slots_public" },
);
propertyViewingSlotSchema.index(
  { ownerUserId: 1, propertyId: 1, startAt: 1 },
  { name: "idx_property_viewing_slots_owner" },
);

export const PropertyViewingSlotModel = getOrCreateModel("PropertyViewingSlot", propertyViewingSlotSchema);
