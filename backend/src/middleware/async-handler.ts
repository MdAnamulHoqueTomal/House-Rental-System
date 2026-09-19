import type { NextFunction, Request, RequestHandler, Response } from "express";

export function asyncHandler(handler: (request: Request, response: Response, next: NextFunction) => Promise<unknown>) {
  const wrapped: RequestHandler = (request, response, next) => {
    void Promise.resolve(handler(request, response, next)).catch(next);
  };

  return wrapped;
}
