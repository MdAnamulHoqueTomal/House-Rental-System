/**
 * Central API client with in-memory bearer authentication, single-flight refresh,
 * bounded requests, cancellation propagation, and stable error envelopes.
 */
import type { AuthSessionDto, ErrorEnvelopeDto } from "@rental/contracts";

import { accessTokenStore } from "../auth/access-token.store";
import { parseFrontendEnv } from "../../config/frontend-env";

const { apiBaseUrl: baseUrl } = parseFrontendEnv(import.meta.env);
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

/** Request options shared by API calls, including an explicit request deadline. */
export interface ApiRequestInit extends RequestInit {
  /** Maximum request duration in milliseconds before a typed timeout error is returned. */
  timeoutMs?: number;
}

/** Error shape shared by HTTP, timeout, cancellation, and offline failures. */
export class ApiRequestError extends Error {
  readonly error: ErrorEnvelopeDto["error"];
  readonly status: number;
  readonly retryAfterMs: number | undefined;

  constructor(envelope: ErrorEnvelopeDto, status: number, retryAfterMs?: number) {
    super(envelope.error.message);
    this.name = "ApiRequestError";
    this.error = envelope.error;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

let refreshPromise: Promise<AuthSessionDto> | undefined;

/** Restores a browser session once, even when several callers request it concurrently. */
export function refreshAuthSession(): Promise<AuthSessionDto> {
  refreshPromise ??= requestJson<AuthSessionDto>(`${baseUrl}/auth/refresh`, {
    method: "POST",
    credentials: "include",
    timeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
  })
    .then((session) => {
      accessTokenStore.set(session.tokens.accessToken);
      return session;
    })
    .finally(() => {
      refreshPromise = undefined;
    });
  return refreshPromise;
}

async function refresh(): Promise<boolean> {
  try {
    await refreshAuthSession();
    return true;
  } catch {
    return false;
  }
}

/** Makes one API request and retries an authenticated 401 once after session refresh. */
export async function apiRequest<T>(path: string, init: ApiRequestInit = {}, retried = false): Promise<T> {
  const token = accessTokenStore.get();
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  if (token) headers.set("authorization", `Bearer ${token}`);

  try {
    return await requestJson<T>(`${baseUrl}${path}`, {
      ...init,
      credentials: "include",
      headers,
    });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401 && !retried && !path.startsWith("/auth/")) {
      const refreshed = await refresh();
      if (refreshed) return apiRequest<T>(path, init, true);
      accessTokenStore.clear();
    }
    throw error;
  }
}

/** TanStack Query retry policy: retry transient failures only, never ordinary client errors. */
export function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2 || !(error instanceof ApiRequestError)) return false;
  if (error.error.code === "REQUEST_CANCELLED") return false;
  return error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
}

/** Bounded retry delay that respects Retry-After while avoiding synchronized retry bursts. */
export function requestRetryDelay(attemptIndex: number, error: unknown): number {
  if (error instanceof ApiRequestError && error.retryAfterMs !== undefined) {
    return Math.min(error.retryAfterMs, 30_000);
  }
  const exponentialDelay = Math.min(750 * 2 ** attemptIndex, 8_000);
  return exponentialDelay + Math.floor(Math.random() * 250);
}

async function requestJson<T>(url: string, init: ApiRequestInit): Promise<T> {
  const { timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal: callerSignal, ...requestInit } = init;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(url, { ...requestInit, signal });
  } catch (error) {
    if (callerSignal?.aborted) {
      throw clientError("REQUEST_CANCELLED", "The request was cancelled.");
    }
    if (timeoutSignal.aborted || (error instanceof DOMException && error.name === "TimeoutError")) {
      throw clientError("REQUEST_TIMEOUT", "The request took too long. Please try again.", 408);
    }
    throw clientError("NETWORK_UNAVAILABLE", "We could not reach the service. Check your connection and try again.");
  }

  const body = await parseJson(response);
  if (!response.ok) {
    const envelope = isErrorEnvelope(body)
      ? body
      : createEnvelope(
          "REQUEST_FAILED",
          response.status >= 500
            ? "The service could not complete the request. Please try again."
            : "The request could not be completed.",
          response.headers.get("x-request-id") ?? "client",
        );
    throw new ApiRequestError(envelope, response.status, parseRetryAfter(response.headers.get("retry-after")));
  }

  if (!isSuccessEnvelope<T>(body)) {
    throw clientError("INVALID_RESPONSE", "The service returned an invalid response.", 502);
  }
  return body.data;
}

async function parseJson(response: Response): Promise<unknown> {
  try {
    const body = await response.text();
    return body ? (JSON.parse(body) as unknown) : null;
  } catch {
    return null;
  }
}

function isSuccessEnvelope<T>(value: unknown): value is { data: T } {
  return typeof value === "object" && value !== null && "data" in value;
}

function isErrorEnvelope(value: unknown): value is ErrorEnvelopeDto {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = (value as { error?: unknown }).error;
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string" &&
    typeof (error as { requestId?: unknown }).requestId === "string" &&
    Array.isArray((error as { details?: unknown }).details)
  );
}

function clientError(code: string, message: string, status = 0) {
  return new ApiRequestError(createEnvelope(code, message, "client"), status);
}

function createEnvelope(code: string, message: string, requestId: string): ErrorEnvelopeDto {
  return { error: { code, details: [], message, requestId } };
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - Date.now());
}
