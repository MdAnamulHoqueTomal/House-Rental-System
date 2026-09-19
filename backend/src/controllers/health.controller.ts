import type { RequestHandler } from "express";

import { getHealthSnapshot, getReadinessSnapshot, getVersionSnapshot } from "../services/health.service.js";
import { presentHealth, presentVersion } from "../views/health.view.js";
import { HttpError } from "../utils/http-error.js";

export const getHealth: RequestHandler = (_request, response) => {
  response.status(200).json(presentHealth(getHealthSnapshot()));
};

export const getReadiness: RequestHandler = async (_request, response, next) => {
  try {
    response.status(200).json(presentHealth(await getReadinessSnapshot()));
  } catch {
    next(new HttpError(503, "SERVICE_NOT_READY", "The API is not ready to serve database-backed requests."));
  }
};

export const getVersion: RequestHandler = (_request, response) => {
  response.status(200).json(presentVersion(getVersionSnapshot()));
};
