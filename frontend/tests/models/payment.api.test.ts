import { afterEach, describe, expect, it, vi } from "vitest";

import { initiateDealCheckout } from "../../src/models/api/payment.api";

describe("payment API transport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the exact checkout initiation payload with no client-derived amount", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              paymentId: "payment-1",
              redirectUrl: "https://sandbox.sslcommerz.com/pay/session",
              expiresAt: "2026-09-18T10:30:00.000Z",
            },
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await initiateDealCheckout({
      dealId: "deal-1",
      expectedDealRevision: 2,
      idempotencyKey: "idem-key-1234567890",
    });

    expect(result).toEqual({
      paymentId: "payment-1",
      redirectUrl: "https://sandbox.sslcommerz.com/pay/session",
      expiresAt: "2026-09-18T10:30:00.000Z",
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/deals\/deal-1\/checkout$/);
    expect((init as { method: string }).method).toBe("POST");
    expect(JSON.parse((init as { body: string }).body)).toEqual({
      expectedDealRevision: 2,
      idempotencyKey: "idem-key-1234567890",
    });
  });
});
