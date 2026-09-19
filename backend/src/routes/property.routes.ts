import { Router } from "express";

import {
  archive,
  create,
  flag,
  flaggedQueue,
  fraudInventory,
  mine,
  moderate,
  restore,
  relist,
  scheduleAvailability,
  resolveFlagged,
  reviewQueue,
  submit,
  update,
} from "../controllers/property.controller.js";
import { attemptAuthenticate, authenticate, requireSuperAdmin } from "../middleware/authenticate.js";
import { requireBrowserOrigin, requireOrigin } from "../middleware/require-origin.js";
import { requirePermission } from "../middleware/require-permission.js";
import { rateLimitMiddleware } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";
import { validateQuery } from "../middleware/validate.js";
import { geocodeAddress } from "../controllers/geocoding.controller.js";
import { detail, search } from "../controllers/public-property.controller.js";
import {
  close as closeViewingSlot,
  create as createViewingSlot,
  update as updateViewingSlot,
} from "../controllers/viewing-slot.controller.js";
import { publicPropertySearchSchema } from "../validators/public-property.validator.js";
import { geocodeAddressQuerySchema } from "../validators/geocoding.validator.js";
import {
  createPropertySchema,
  flaggedPropertyQueueQuerySchema,
  flagPropertySchema,
  moderatePropertySchema,
  resolveFlaggedPropertySchema,
  relistPropertySchema,
  schedulePropertyAvailabilitySchema,
  submitPropertySchema,
  updatePropertySchema,
} from "../validators/property.validator.js";
import {
  closeOwnedViewingSlotSchema,
  createViewingSlotSchema,
  updateViewingSlotSchema,
} from "../validators/viewing-slot.validator.js";

/** Owner lifecycle and authorized listing-moderation routes. */
export const propertyRouter = Router();
propertyRouter.get("/", validateQuery(publicPropertySearchSchema), search);
propertyRouter.get(
  "/geocode",
  authenticate,
  rateLimitMiddleware("properties:geocode", 30, 15 * 60 * 1000),
  validateQuery(geocodeAddressQuerySchema),
  geocodeAddress,
);
propertyRouter.get("/mine", authenticate, mine);
propertyRouter.get("/review-queue", authenticate, requirePermission("LISTING_MANAGEMENT"), reviewQueue);
propertyRouter.get("/fraud-inventory", authenticate, requirePermission("FRAUD_MODERATION"), fraudInventory);
propertyRouter.get(
  "/flagged-queue",
  authenticate,
  requireSuperAdmin,
  validateQuery(flaggedPropertyQueueQuerySchema),
  flaggedQueue,
);
propertyRouter.get("/:propertyId", attemptAuthenticate, detail);
propertyRouter.post("/", requireBrowserOrigin, authenticate, validateBody(createPropertySchema), create);
propertyRouter.post(
  "/:propertyId/viewing-slots",
  requireBrowserOrigin,
  authenticate,
  validateBody(createViewingSlotSchema),
  createViewingSlot,
);
propertyRouter.patch(
  "/:propertyId/viewing-slots/:slotId",
  requireBrowserOrigin,
  authenticate,
  validateBody(updateViewingSlotSchema),
  updateViewingSlot,
);
propertyRouter.post(
  "/:propertyId/viewing-slots/:slotId/close",
  requireBrowserOrigin,
  authenticate,
  validateBody(closeOwnedViewingSlotSchema),
  closeViewingSlot,
);
propertyRouter.patch("/:propertyId", requireBrowserOrigin, authenticate, validateBody(updatePropertySchema), update);
propertyRouter.post(
  "/:propertyId/submit",
  requireBrowserOrigin,
  authenticate,
  validateBody(submitPropertySchema),
  submit,
);
propertyRouter.post(
  "/:propertyId/review",
  requireOrigin,
  authenticate,
  requirePermission("LISTING_MANAGEMENT"),
  validateBody(moderatePropertySchema),
  moderate,
);
propertyRouter.post(
  "/:propertyId/flag",
  requireOrigin,
  authenticate,
  requirePermission("FRAUD_MODERATION"),
  validateBody(flagPropertySchema),
  flag,
);
propertyRouter.post(
  "/:propertyId/flagged-resolution",
  requireOrigin,
  authenticate,
  requireSuperAdmin,
  validateBody(resolveFlaggedPropertySchema),
  resolveFlagged,
);
propertyRouter.post("/:propertyId/archive", requireBrowserOrigin, authenticate, archive);
propertyRouter.post("/:propertyId/restore", requireBrowserOrigin, authenticate, restore);
propertyRouter.post(
  "/:propertyId/availability-schedule",
  requireBrowserOrigin,
  authenticate,
  validateBody(schedulePropertyAvailabilitySchema),
  scheduleAvailability,
);
propertyRouter.post(
  "/:propertyId/relist",
  requireBrowserOrigin,
  authenticate,
  validateBody(relistPropertySchema),
  relist,
);
