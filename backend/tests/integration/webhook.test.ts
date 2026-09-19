import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../src/app";

describe("POST /api/v1/webhooks/payments/ipn", () => {
  it("preserves the form-encoded IPN body before JSON parsing", async () => {
    const response = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .set("x-request-id", "ipn-form-1")
      .send("status=VALID&tran_id=transaction-123")
      .expect(400);

    expect(response.body).toEqual({
      error: {
        code: "IPN_PAYLOAD_INVALID",
        details: [],
        message: "SSLCommerz IPN is missing val_id.",
        requestId: "ipn-form-1",
      },
    });
  });

  it("rejects a non-form IPN payload without attempting payment processing", async () => {
    const response = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/json")
      .send({ status: "VALID" })
      .expect(415);

    expect(response.body.error.code).toBe("IPN_CONTENT_TYPE_UNSUPPORTED");
  });
});
