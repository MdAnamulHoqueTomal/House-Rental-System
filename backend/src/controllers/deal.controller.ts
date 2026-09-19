import type { PaymentInitiationDto } from "@rental/contracts";
import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as dealService from "../services/deal.service.js";
import { verifyDealPaymentWithGateway } from "../services/payment-webhook.service.js";
import * as paymentService from "../services/payment.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentDeal } from "../views/deal.view.js";

export const mine: RequestHandler = asyncHandler(async (request, response) => {
  const deals = await dealService.listParticipantDeals(request.authenticatedUser!);
  response.json(successEnvelope({ deals: deals.map(presentDeal) }));
});

export const staffQueue: RequestHandler = asyncHandler(async (_request, response) => {
  const deals = await dealService.listStaffDealQueue();
  response.json(successEnvelope({ deals: deals.map(presentDeal) }));
});
export const cancel: RequestHandler = asyncHandler(async (request, response) => {
  const deal = await dealService.cancelUnpaidDeal(
    request.authenticatedUser!,
    String(request.params.dealId ?? ""),
    (request.body as { reason: string }).reason,
    {
      requestId: request.requestId,
      ipAddress: request.ip ?? "unknown",
      userAgent: String(request.headers["user-agent"] ?? "unknown"),
    },
  );
  response.json(successEnvelope({ deal: presentDeal(deal) }));
});

/** Has the server ask SSLCommerz directly whether this Client's Deal has been paid, and completes it if so. */
export const verifyPayment: RequestHandler = asyncHandler(async (request, response) => {
  const result = await verifyDealPaymentWithGateway(request.authenticatedUser!, String(request.params.dealId ?? ""));
  response.json(successEnvelope(result));
});

export const checkout: RequestHandler = asyncHandler(async (request, response) => {
  const result = await paymentService.initiateDealCheckout(
    request.authenticatedUser!,
    String(request.params.dealId ?? ""),
    request.body as PaymentInitiationDto,
    {
      requestId: request.requestId,
      ipAddress: request.ip ?? "unknown",
      userAgent: String(request.headers["user-agent"] ?? "unknown"),
    },
  );
  response.json(
    successEnvelope({
      paymentId: result.paymentId,
      redirectUrl: result.redirectUrl,
      expiresAt: result.expiresAt.toISOString(),
    }),
  );
});
