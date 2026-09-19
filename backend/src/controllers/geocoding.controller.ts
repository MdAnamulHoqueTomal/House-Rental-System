import type { RequestHandler } from "express";

import type { GeocodeQueryDto } from "@rental/contracts";

import { asyncHandler } from "../middleware/async-handler.js";
import { searchAddress } from "../services/geocoding.service.js";
import { successEnvelope } from "../utils/envelopes.js";

/** Returns validated address candidates to an authenticated property owner. */
export const geocodeAddress: RequestHandler = asyncHandler(async (_request, response) => {
  const query = response.locals.validatedQuery as GeocodeQueryDto;
  const candidates = await searchAddress(query.address);
  response.json(successEnvelope({ candidates }));
});
