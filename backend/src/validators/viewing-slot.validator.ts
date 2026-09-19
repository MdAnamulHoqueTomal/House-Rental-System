import { closeViewingSlotSchema, ownerViewingSlotCreateSchema, ownerViewingSlotUpdateSchema } from "@rental/contracts";

export const createViewingSlotSchema = ownerViewingSlotCreateSchema;
export const updateViewingSlotSchema = ownerViewingSlotUpdateSchema;
export const closeOwnedViewingSlotSchema = closeViewingSlotSchema;
