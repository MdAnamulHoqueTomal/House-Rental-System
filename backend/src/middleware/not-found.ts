import type { RequestHandler } from "express";

import { HttpError } from "../utils/http-error.js";

export const notFoundMiddleware: RequestHandler = (_request, _response, next) => {
  next(new HttpError(404, "ROUTE_NOT_FOUND", "The requested route does not exist."));
};
