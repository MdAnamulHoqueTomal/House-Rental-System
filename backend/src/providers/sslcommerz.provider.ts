import { createHash, timingSafeEqual } from "node:crypto";

import { env, type BackendEnv } from "../config/env.js";

/**
 * Resolved SSLCommerz credentials used by the payment adapter.
 * Credentials are read only from server configuration — never from the browser.
 */
export interface SslcommerzConfig {
  storeId: string;
  storePassword: string;
  /** true → sandbox endpoint; false → live endpoint */
  sandbox: boolean;
}

/**
 * Returns validated SSLCommerz configuration at call-time.
 *
 * Lazy evaluation ensures that importing this module never contacts the provider
 * and that tests without payment credentials do not fail at import.
 *
 * Phase 6 (payments) will consume this config to build the HTTP adapter.
 */
export function getSslcommerzConfig(config: BackendEnv = env): SslcommerzConfig {
  if (!config.sslcommerzStoreId || !config.sslcommerzStorePassword) {
    throw new Error("SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD are required to use the SSLCommerz provider.");
  }

  return {
    storeId: config.sslcommerzStoreId,
    storePassword: config.sslcommerzStorePassword,
    sandbox: config.sslcommerzSandbox,
  };
}

/** Minimal verified response returned by SSLCommerz's Transaction Validation API. */
export interface SslcommerzValidationResult {
  APIConnect?: string;
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  risk_level?: string | number;
}

/** One transaction returned by SSLCommerz's Transaction Query API (looked up by our transaction ID). */
export interface SslcommerzQueriedTransaction {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  risk_level?: string | number;
}

/**
 * Asks SSLCommerz directly, server to server, what happened to one of our transactions. This is the same
 * authoritative source the IPN validation uses, so it can confirm a payment even when the inbound IPN was
 * delayed, dropped, or (in local development) could never reach this server.
 */
export async function querySslcommerzTransactionByTranId(
  transactionId: string,
  config: SslcommerzConfig = getSslcommerzConfig(),
  request: typeof fetch = fetch,
): Promise<SslcommerzQueriedTransaction[]> {
  const endpoint = config.sandbox
    ? "https://sandbox.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php";
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    tran_id: transactionId,
    store_id: config.storeId,
    store_passwd: config.storePassword,
    format: "json",
  }).toString();

  const response = await request(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`SSLCommerz transaction query returned HTTP ${response.status}.`);
  const body = (await response.json()) as { APIConnect?: string; element?: SslcommerzQueriedTransaction[] };
  if (body.APIConnect !== "DONE") throw new Error("SSLCommerz transaction query did not connect.");
  return Array.isArray(body.element) ? body.element : [];
}

/** Validates the IPN hash over exactly the provider-declared fields before making a remote call. */
export function verifySslcommerzIpnHash(payload: Record<string, string>, storePassword: string): boolean {
  const verifySign = payload.verify_sign;
  const verifyKeys = payload.verify_key;
  if (!verifySign || !verifyKeys) return false;

  const signed = verifyKeys
    .split(",")
    .filter((key) => key.length > 0 && payload[key] !== undefined)
    .map((key) => `${key}=${payload[key]}`);
  signed.push(`store_passwd=${createHash("md5").update(storePassword).digest("hex")}`);
  signed.sort();
  const expected = createHash("md5").update(signed.join("&")).digest("hex");
  const actual = verifySign.toLowerCase();
  return expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
}

export interface SslcommerzCheckoutInput {
  transactionId: string;
  amountMinor: number;
  currency: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
  customerName: string;
  customerEmail: string;
}

/** Minimal fields consumed from SSLCommerz's session-initiation response (exact provider casing). */
export interface SslcommerzSession {
  status: string;
  GatewayPageURL?: string;
  failedreason?: string;
}

/** Requests one hosted checkout session. Never called with a database transaction still open. */
export async function createSslcommerzSession(
  input: SslcommerzCheckoutInput,
  config: SslcommerzConfig = getSslcommerzConfig(),
  request: typeof fetch = fetch,
): Promise<SslcommerzSession> {
  const endpoint = config.sandbox
    ? "https://sandbox.sslcommerz.com/gwprocess/v4/api.php"
    : "https://securepay.sslcommerz.com/gwprocess/v4/api.php";

  const body = new URLSearchParams({
    store_id: config.storeId,
    store_passwd: config.storePassword,
    total_amount: (input.amountMinor / 100).toFixed(2),
    currency: input.currency,
    tran_id: input.transactionId,
    success_url: input.successUrl,
    fail_url: input.failUrl,
    cancel_url: input.cancelUrl,
    ipn_url: input.ipnUrl,
    shipping_method: "NO",
    product_name: "Rental payment",
    product_category: "Service",
    product_profile: "general",
    cus_name: input.customerName,
    cus_email: input.customerEmail,
    cus_add1: "Dhaka",
    cus_city: "Dhaka",
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    cus_phone: "N/A",
  });

  const response = await request(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`SSLCommerz session initiation returned HTTP ${response.status}.`);
  return (await response.json()) as SslcommerzSession;
}

/** Calls SSLCommerz's authoritative validation endpoint. No IPN field is trusted without this check. */
export async function validateSslcommerzTransaction(
  validationId: string,
  config: SslcommerzConfig = getSslcommerzConfig(),
  request: typeof fetch = fetch,
): Promise<SslcommerzValidationResult> {
  const endpoint = config.sandbox
    ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php";
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    val_id: validationId,
    store_id: config.storeId,
    store_passwd: config.storePassword,
    v: "1",
    format: "json",
  }).toString();

  const response = await request(url, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`SSLCommerz validation returned HTTP ${response.status}.`);
  return (await response.json()) as SslcommerzValidationResult;
}
