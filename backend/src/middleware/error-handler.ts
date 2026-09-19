import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

import { env } from "../config/env.js";
import { logError } from "./request-logger.js";
import { errorEnvelope } from "../utils/envelopes.js";
import { HttpError } from "../utils/http-error.js";

export const errorHandlerMiddleware: ErrorRequestHandler = (error, _request, response, _next) => {
  const requestId = String(response.locals.requestId ?? "unknown");
  logError(error, requestId);
  const normalized = normalizeError(error);

  response.locals.errorCode = normalized.code;
  response
    .status(normalized.status)
    .json(errorEnvelope(normalized.code, normalized.message, requestId, normalized.details));
};

function normalizeError(error: unknown) {
  if (error instanceof HttpError) {
    return {
      code: error.code,
      details: error.details,
      message: error.expose || env.nodeEnv !== "production" ? error.message : "An unexpected error occurred.",
      status: error.status,
    };
  }

  if (error instanceof ZodError) {
    return {
      code: "VALIDATION_FAILED",
      details: error.issues.map((issue) => ({
        field: issue.path.join(".") || "body",
        message: issue.message,
      })),
      message: "Request validation failed.",
      status: 400,
    };
  }

  if (isBodyParserError(error)) {
    if (error.type === "entity.too.large") {
      return {
        code: "REQUEST_BODY_TOO_LARGE",
        details: [],
        message: "Request body exceeds the 1mb limit.",
        status: 413,
      };
    }

    return {
      code: "INVALID_JSON",
      details: [],
      message: "Request body contains invalid JSON.",
      status: 400,
    };
  }

  if (isMongoTimeout(error)) {
    return {
      code: "DATABASE_TIMEOUT",
      details: [],
      message: "The data service took too long to respond. Please try again.",
      status: 503,
    };
  }

  return {
    code: "INTERNAL_SERVER_ERROR",
    details: [],
    message: "An unexpected error occurred.",
    status: 500,
  };
}

function isMongoTimeout(error: unknown): error is { code?: number; codeName?: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    (("code" in error && error.code === 50) || ("codeName" in error && error.codeName === "MaxTimeMSExpired"))
  );
}

function isBodyParserError(error: unknown): error is { type?: string; status?: number } {
  return typeof error === "object" && error !== null && ("type" in error || "status" in error);
}
