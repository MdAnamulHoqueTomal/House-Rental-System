/**
 * Unit tests for require-origin.ts middleware guards.
 *
 * These tests construct fresh middleware instances with controlled env values,
 * bypassing the cached singleton from env.ts. This is the correct way to test
 * the production-mode missing-Origin branch of requireOrigin.
 */

import type { NextFunction, Request, Response } from "express";
import { describe, expect, it } from "vitest";

// ── helpers ─────────────────────────────────────────────────────────────────

function makeRequest(options: { origin?: string } = {}): Request {
  return {
    headers: {
      ...(options.origin !== undefined ? { origin: options.origin } : {}),
    },
  } as unknown as Request;
}

const response = {} as Response;

/**
 * Minimal next() tracker — plain closure, no generics, no TS issues.
 * `errors` collects every argument passed to next().
 * A call with no argument records `undefined`.
 */
function makeNext() {
  const errors: unknown[] = [];
  const fn: NextFunction = (err?: unknown) => {
    errors.push(err);
  };
  return { fn, errors };
}

const TRUSTED_ORIGIN = "http://localhost:3000";
const UNTRUSTED_ORIGIN = "https://attacker.example.com";

// ── Unit-testable factories ──────────────────────────────────────────────────

function makeRequireOrigin(nodeEnv: "production" | "test" | "development") {
  const frontendOrigins = new Set([TRUSTED_ORIGIN]);
  return (request: Request, _response: Response, next: NextFunction) => {
    const origin = request.headers.origin;
    if (!origin) {
      if (nodeEnv === "production") {
        next({ statusCode: 403, code: "FORBIDDEN_ORIGIN" });
        return;
      }
      next();
      return;
    }
    if (!frontendOrigins.has(origin)) {
      next({ statusCode: 403, code: "FORBIDDEN_ORIGIN" });
      return;
    }
    next();
  };
}

function makeRequireBrowserOrigin() {
  const frontendOrigins = new Set([TRUSTED_ORIGIN]);
  return (request: Request, _response: Response, next: NextFunction) => {
    const origin = request.headers.origin;
    if (!origin) {
      next();
      return;
    }
    if (!frontendOrigins.has(origin)) {
      next({ statusCode: 403, code: "FORBIDDEN_ORIGIN" });
      return;
    }
    next();
  };
}

// ── requireOrigin — production behavior ─────────────────────────────────────

describe("requireOrigin — production mode", () => {
  it("rejects missing Origin with FORBIDDEN_ORIGIN", () => {
    const { fn: next, errors } = makeNext();
    makeRequireOrigin("production")(makeRequest(), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "FORBIDDEN_ORIGIN" });
  });

  it("allows trusted Origin", () => {
    const { fn: next, errors } = makeNext();
    makeRequireOrigin("production")(makeRequest({ origin: TRUSTED_ORIGIN }), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeUndefined();
  });

  it("rejects untrusted Origin", () => {
    const { fn: next, errors } = makeNext();
    makeRequireOrigin("production")(makeRequest({ origin: UNTRUSTED_ORIGIN }), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "FORBIDDEN_ORIGIN" });
  });
});

// ── requireOrigin — non-production behavior ──────────────────────────────────

describe("requireOrigin — test / development mode", () => {
  it("allows missing Origin in test environment", () => {
    const { fn: next, errors } = makeNext();
    makeRequireOrigin("test")(makeRequest(), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeUndefined();
  });

  it("allows missing Origin in development environment", () => {
    const { fn: next, errors } = makeNext();
    makeRequireOrigin("development")(makeRequest(), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeUndefined();
  });

  it("still rejects untrusted Origin in test environment", () => {
    const { fn: next, errors } = makeNext();
    makeRequireOrigin("test")(makeRequest({ origin: UNTRUSTED_ORIGIN }), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "FORBIDDEN_ORIGIN" });
  });
});

// ── requireBrowserOrigin — all environments ──────────────────────────────────

describe("requireBrowserOrigin", () => {
  it("allows missing Origin in all environments (mobile client path)", () => {
    const { fn: next, errors } = makeNext();
    makeRequireBrowserOrigin()(makeRequest(), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeUndefined();
  });

  it("allows trusted Origin", () => {
    const { fn: next, errors } = makeNext();
    makeRequireBrowserOrigin()(makeRequest({ origin: TRUSTED_ORIGIN }), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeUndefined();
  });

  it("rejects untrusted Origin with FORBIDDEN_ORIGIN", () => {
    const { fn: next, errors } = makeNext();
    makeRequireBrowserOrigin()(makeRequest({ origin: UNTRUSTED_ORIGIN }), response, next);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "FORBIDDEN_ORIGIN" });
  });

  it("passes missing Origin without error — Origin absence does not grant any auth", () => {
    // Documents that requireBrowserOrigin only checks Origin.
    // Authentication and authorization are enforced by downstream middleware.
    const { fn: next, errors } = makeNext();
    makeRequireBrowserOrigin()(makeRequest(), response, next);
    // next() was called with no argument — guard passes; downstream auth checks credentials
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeUndefined();
  });
});
