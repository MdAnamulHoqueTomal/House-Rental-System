import { PROPERTY_TYPES } from "@rental/contracts";
import { z } from "zod";

/** Largest map viewport the public geospatial search accepts, in square kilometres. */
export const MAX_PUBLIC_PROPERTY_SEARCH_AREA_KM2 = 10_000;

/** Validates public map search filters and a bounded opaque cursor. */
export const publicPropertySearchSchema = z
  .object({
    west: z.coerce.number().min(-180).max(180),
    south: z.coerce.number().min(-90).max(90),
    east: z.coerce.number().min(-180).max(180),
    north: z.coerce.number().min(-90).max(90),
    minRentAmountMinor: z.coerce.number().int().min(0).optional(),
    maxRentAmountMinor: z.coerce.number().int().min(0).optional(),
    type: z.enum(PROPERTY_TYPES).optional(),
    bedrooms: z.coerce.number().int().min(0).max(100).optional(),
    bathrooms: z.coerce.number().min(0).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    cursor: z.string().min(1).max(500).optional(),
  })
  .superRefine((value, context) => {
    if (value.west >= value.east)
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["east"], message: "east must be greater than west." });
    if (value.south >= value.north)
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["north"], message: "north must be greater than south." });
    if (
      value.minRentAmountMinor !== undefined &&
      value.maxRentAmountMinor !== undefined &&
      value.minRentAmountMinor > value.maxRentAmountMinor
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxRentAmountMinor"],
        message: "Maximum rent must be at least minimum rent.",
      });

    const areaKm2 = boundingBoxAreaKm2(value.west, value.south, value.east, value.north);
    if (areaKm2 > MAX_PUBLIC_PROPERTY_SEARCH_AREA_KM2) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["east"],
        message: `Search area must not exceed ${MAX_PUBLIC_PROPERTY_SEARCH_AREA_KM2.toLocaleString()} km².`,
      });
    }
  });

/** Estimates a non-antimeridian viewport's surface area using latitude-adjusted kilometre lengths. */
function boundingBoxAreaKm2(west: number, south: number, east: number, north: number) {
  const middleLatitudeRadians = ((south + north) / 2) * (Math.PI / 180);
  const heightKm = (north - south) * 110.574;
  const widthKm = (east - west) * 111.32 * Math.cos(middleLatitudeRadians);
  return Math.abs(widthKm * heightKm);
}
