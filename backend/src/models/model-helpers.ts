import mongoose, { type Model, type Schema } from "mongoose";

export interface AuditTimestamps {
  createdAt: Date;
  updatedAt: Date;
}

export const auditedSchemaOptions = {
  timestamps: true,
  versionKey: false,
} as const;

export function getOrCreateModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}

export function protectAppendOnlyCollection<T>(schema: Schema<T>, collectionName: string) {
  const rejectMutation = function () {
    throw new Error(`${collectionName} records are append-only.`);
  };

  schema.pre("updateOne", rejectMutation);
  schema.pre("updateMany", rejectMutation);
  schema.pre("findOneAndUpdate", rejectMutation);
  schema.pre("replaceOne", rejectMutation);
  schema.pre("deleteOne", rejectMutation);
  schema.pre("deleteMany", rejectMutation);
  schema.pre("findOneAndDelete", rejectMutation);
}
