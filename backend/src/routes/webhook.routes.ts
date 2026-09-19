import { Router, type RequestHandler } from "express";

import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";
import { asyncHandler } from "../middleware/async-handler.js";
import { successEnvelope } from "../utils/envelopes.js";
import { processSslcommerzIpn } from "../services/payment-webhook.service.js";

export const webhookRouter = Router();

/**
 * Requires the untouched form-encoded IPN payload supplied by SSLCommerz.
 *
 * The production payment service will parse and validate this buffer against
 * SSLCommerz's transaction-validation API before changing any financial state.
 */
const requireRawIpnPayload: RequestHandler = (request, _response, next) => {
  if (!Buffer.isBuffer(request.body)) {
    next(
      new HttpError(
        415,
        "IPN_CONTENT_TYPE_UNSUPPORTED",
        "SSLCommerz IPN requests must use application/x-www-form-urlencoded.",
      ),
    );
    return;
  }

  next();
};

/** The raw form body is available because this route is mounted before express.json(). */
webhookRouter.post(
  "/payments/ipn",
  requireRawIpnPayload,
  asyncHandler(async (request, response) => {
    const result = await processSslcommerzIpn(request.body as Buffer);
    response.status(200).json(successEnvelope(result));
  }),
);

/**
 * SSLCommerz posts the customer's browser here after checkout. These redirects are purely
 * informational — only a verified IPN confirms money — so the handler never trusts the posted
 * amount and only relays `tran_id`/status through to a frontend result page that refetches the
 * authoritative Deal/Payment state.
 */
function redirectHandler(status: "success" | "fail" | "cancel"): RequestHandler {
  return (request, response) => {
    const transactionId = extractTransactionId(request.body);
    const target = new URL("/payments/result", env.primaryFrontendOrigin);
    target.searchParams.set("status", status);
    if (transactionId) target.searchParams.set("tran_id", transactionId);
    response.redirect(303, target.toString());
  };
}

function extractTransactionId(body: unknown): string | null {
  if (Buffer.isBuffer(body)) {
    return new URLSearchParams(body.toString("utf8")).get("tran_id");
  }
  if (body && typeof body === "object" && "tran_id" in body) {
    const value = (body as Record<string, unknown>).tran_id;
    return typeof value === "string" ? value : null;
  }
  return null;
}

webhookRouter.post("/payments/success", redirectHandler("success"));
webhookRouter.post("/payments/fail", redirectHandler("fail"));
webhookRouter.post("/payments/cancel", redirectHandler("cancel"));
