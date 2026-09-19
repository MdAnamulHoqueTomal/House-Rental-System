import type { RequestHandler } from "express";

import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

export const requestLoggerMiddleware: RequestHandler = (request, response, next) => {
  const startedAt = performance.now();

  response.on("finish", () => {
    const durationMs = Math.round(performance.now() - startedAt);
    const entry = {
      code: response.locals.errorCode,
      contentLength: response.getHeader("content-length"),
      durationMs,
      environment: env.nodeEnv,
      level: response.statusCode >= 500 ? "error" : response.statusCode >= 400 ? "warn" : "info",
      message: "request.completed",
      method: request.method,
      path: safePath(request.originalUrl),
      region: process.env.VERCEL_REGION,
      requestId: response.locals.requestId,
      status: response.statusCode,
      timestamp: new Date().toISOString(),
      vercelRequestId: request.headers["x-vercel-id"],
    };

    if (env.nodeEnv !== "test") {
      console.log(JSON.stringify(entry));
    }
  });

  next();
};

export function logError(error: unknown, requestId: string) {
  if (env.nodeEnv === "test") {
    return;
  }

  const entry: Record<string, unknown> = {
    code: error instanceof HttpError ? error.code : "INTERNAL_SERVER_ERROR",
    errorName: error instanceof Error ? error.name : "UnknownError",
    level: "error",
    message: "request.failed",
    requestId,
    timestamp: new Date().toISOString(),
  };

  console.error(JSON.stringify(entry));
}

function safePath(originalUrl: string) {
  return originalUrl.split("?")[0] || "/";
}
