import { randomUUID } from "node:crypto";

import type { RequestHandler } from "express";

export const requestIdMiddleware: RequestHandler = (request, response, next) => {
  const candidate = request.header("x-request-id");
  const requestId = candidate && candidate.length <= 128 ? candidate : randomUUID();

  request.requestId = requestId;
  response.locals.requestId = requestId;
  response.setHeader("x-request-id", requestId);
  next();
};
