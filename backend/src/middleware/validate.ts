import type { RequestHandler } from "express";
import type { ZodType } from "zod";

import { HttpError } from "../utils/http-error.js";

export function validateBody(schema: ZodType): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);

    if (!result.success) {
      next(
        new HttpError(400, "VALIDATION_FAILED", "Request validation failed.", {
          details: result.error.issues.map((issue) => ({
            field: issue.path.join(".") || "body",
            message: issue.message,
          })),
        }),
      );
      return;
    }

    request.body = result.data;
    next();
  };
}

/** Validates and replaces URL query parameters with a typed, safe value. */
export function validateQuery(schema: ZodType): RequestHandler {
  return (request, response, next) => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      next(
        new HttpError(400, "VALIDATION_FAILED", "Request validation failed.", {
          details: result.error.issues.map((issue) => ({
            field: issue.path.join(".") || "query",
            message: issue.message,
          })),
        }),
      );
      return;
    }
    response.locals.validatedQuery = result.data;
    next();
  };
}
