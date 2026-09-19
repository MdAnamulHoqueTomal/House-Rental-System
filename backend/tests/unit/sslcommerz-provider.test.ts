import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { parseBackendEnv } from "../../src/config/env";
import {
  createSslcommerzSession,
  getSslcommerzConfig,
  querySslcommerzTransactionByTranId,
  validateSslcommerzTransaction,
  verifySslcommerzIpnHash,
} from "../../src/providers/sslcommerz.provider";

describe("SSLCommerz provider configuration", () => {
  it("does not require payment credentials while the provider module is imported", () => {
    expect(getSslcommerzConfig).toBeTypeOf("function");
  });

  it("rejects use when payment credentials are absent", () => {
    const config = parseBackendEnv({ NODE_ENV: "test" });

    expect(() => getSslcommerzConfig(config)).toThrow(
      "SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD are required to use the SSLCommerz provider.",
    );
  });

  it("resolves credentials only when the payment adapter is used", () => {
    const config = parseBackendEnv({
      NODE_ENV: "test",
      SSLCOMMERZ_SANDBOX: "false",
      SSLCOMMERZ_STORE_ID: "test-store-id",
      SSLCOMMERZ_STORE_PASSWORD: "test-store-password",
    });

    expect(getSslcommerzConfig(config)).toEqual({
      sandbox: false,
      storeId: "test-store-id",
      storePassword: "test-store-password",
    });
  });
});

describe("SSLCommerz IPN validation", () => {
  it("accepts only the provider-declared signed fields", () => {
    const payload = { amount: "100.00", tran_id: "merchant-transaction", verify_key: "amount,tran_id" } as Record<
      string,
      string
    >;
    const storePassword = "store-password";
    const signed = [
      "amount=100.00",
      `store_passwd=${createHash("md5").update(storePassword).digest("hex")}`,
      "tran_id=merchant-transaction",
    ].join("&");
    payload.verify_sign = createHash("md5").update(signed).digest("hex");

    expect(verifySslcommerzIpnHash(payload, storePassword)).toBe(true);
    expect(verifySslcommerzIpnHash({ ...payload, amount: "1.00" }, storePassword)).toBe(false);
  });

  it("uses the sandbox validation endpoint before accepting a transaction", async () => {
    const request = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ APIConnect: "DONE", status: "VALIDATED" }) });
    await validateSslcommerzTransaction(
      "validation-id",
      { storeId: "testbox", storePassword: "secret", sandbox: true },
      request,
    );

    expect(String(request.mock.calls[0]?.[0])).toContain(
      "sandbox.sslcommerz.com/validator/api/validationserverAPI.php",
    );
    expect(String(request.mock.calls[0]?.[0])).toContain("val_id=validation-id");
  });
});

describe("SSLCommerz checkout session creation", () => {
  const config = { storeId: "testbox", storePassword: "secret", sandbox: true };
  const input = {
    transactionId: "txn_abc123",
    amountMinor: 250_000,
    currency: "BDT",
    successUrl: "https://backend.example.com/api/v1/webhooks/payments/success",
    failUrl: "https://backend.example.com/api/v1/webhooks/payments/fail",
    cancelUrl: "https://backend.example.com/api/v1/webhooks/payments/cancel",
    ipnUrl: "https://backend.example.com/api/v1/webhooks/payments/ipn",
    customerName: "Test Client",
    customerEmail: "client@example.com",
  };

  it("posts the sandbox session endpoint with the exact amount, currency, and callback URLs", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "SUCCESS", GatewayPageURL: "https://gw.example/pay" }),
    });

    const session = await createSslcommerzSession(input, config, request);

    expect(session).toEqual({ status: "SUCCESS", GatewayPageURL: "https://gw.example/pay" });
    const [url, init] = request.mock.calls[0]!;
    expect(String(url)).toBe("https://sandbox.sslcommerz.com/gwprocess/v4/api.php");
    const body = new URLSearchParams((init as { body: string }).body);
    expect(body.get("total_amount")).toBe("2500.00");
    expect(body.get("currency")).toBe("BDT");
    expect(body.get("tran_id")).toBe("txn_abc123");
    expect(body.get("success_url")).toBe(input.successUrl);
    expect(body.get("fail_url")).toBe(input.failUrl);
    expect(body.get("cancel_url")).toBe(input.cancelUrl);
    expect(body.get("ipn_url")).toBe(input.ipnUrl);
    expect(body.get("store_id")).toBe("testbox");
    expect(body.get("store_passwd")).toBe("secret");
  });

  it("uses the live endpoint when sandbox is disabled", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "SUCCESS", GatewayPageURL: "https://gw.example/pay" }),
    });

    await createSslcommerzSession(input, { ...config, sandbox: false }, request);

    expect(String(request.mock.calls[0]?.[0])).toBe("https://securepay.sslcommerz.com/gwprocess/v4/api.php");
  });

  it("surfaces a failed provider status through the returned session", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "FAILED", failedreason: "Invalid store credentials" }),
    });

    const session = await createSslcommerzSession(input, config, request);

    expect(session).toEqual({ status: "FAILED", failedreason: "Invalid store credentials" });
  });

  it("throws when the gateway responds with a non-OK HTTP status", async () => {
    const request = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });

    await expect(createSslcommerzSession(input, config, request)).rejects.toThrow(
      "SSLCommerz session initiation returned HTTP 503.",
    );
  });
});

describe("SSLCommerz transaction query by our transaction id", () => {
  const config = { storeId: "testbox", storePassword: "secret", sandbox: true } as never;

  it("asks the validator API for our tran_id and returns the transactions it knows", async () => {
    const request = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ APIConnect: "DONE", element: [{ status: "VALID", tran_id: "txn_1", val_id: "v1" }] }),
    });

    const result = await querySslcommerzTransactionByTranId("txn_1", config, request);

    expect(result).toEqual([{ status: "VALID", tran_id: "txn_1", val_id: "v1" }]);
    const url = new URL(String(request.mock.calls[0]![0]));
    expect(url.origin + url.pathname).toBe(
      "https://sandbox.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php",
    );
    expect(url.searchParams.get("tran_id")).toBe("txn_1");
    expect(url.searchParams.get("store_id")).toBe("testbox");
  });

  it("returns no transactions when the gateway has none, and throws when it cannot answer", async () => {
    const empty = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ APIConnect: "DONE" }) });
    await expect(querySslcommerzTransactionByTranId("txn_1", config, empty)).resolves.toEqual([]);

    const denied = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ APIConnect: "INVALID_REQUEST" }) });
    await expect(querySslcommerzTransactionByTranId("txn_1", config, denied)).rejects.toThrow();

    const down = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await expect(querySslcommerzTransactionByTranId("txn_1", config, down)).rejects.toThrow();
  });
});
