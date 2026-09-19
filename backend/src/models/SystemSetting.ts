import { SYSTEM_SETTING_KEYS, type SystemSettingKey } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface SystemSetting extends AuditTimestamps {
  key: SystemSettingKey;
  version: number;
  value: unknown;
  isCurrent: boolean;
  effectiveFrom: Date;
  createdByUserId: Types.ObjectId;
  reason: string;
}

const systemSettingSchema = new Schema<SystemSetting>(
  {
    key: { type: String, required: true, enum: SYSTEM_SETTING_KEYS },
    version: { type: Number, required: true, min: 1, validate: Number.isInteger },
    value: { type: Schema.Types.Mixed, required: true },
    isCurrent: { type: Boolean, required: true, default: true },
    effectiveFrom: { type: Date, required: true },
    createdByUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
  },
  auditedSchemaOptions,
);

systemSettingSchema.pre("validate", function () {
  const numericLimits: Partial<Record<SystemSettingKey, { min: number; max: number }>> = {
    COMMISSION_RATE_BPS: { min: 0, max: 10_000 },
    OWNER_PROPERTY_LIMIT: { min: 1, max: 10_000 },
    CLIENT_MONTHLY_VISIT_LIMIT: { min: 1, max: 10_000 },
  };
  const limit = numericLimits[this.key];

  if (
    limit &&
    (typeof this.value !== "number" ||
      !Number.isInteger(this.value) ||
      this.value < limit.min ||
      this.value > limit.max)
  ) {
    this.invalidate("value", `${this.key} requires an integer value between ${limit.min} and ${limit.max}.`);
  }
});

systemSettingSchema.index({ key: 1, version: 1 }, { name: "uq_system_settings_key_version", unique: true });
systemSettingSchema.index(
  { key: 1 },
  {
    name: "uq_system_settings_current_key",
    unique: true,
    partialFilterExpression: { isCurrent: true },
  },
);
systemSettingSchema.index({ key: 1, effectiveFrom: -1 }, { name: "idx_system_settings_history" });

export const SystemSettingModel = getOrCreateModel("SystemSetting", systemSettingSchema);
