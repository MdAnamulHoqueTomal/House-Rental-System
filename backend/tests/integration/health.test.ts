import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../src/app";

describe("GET /api/v1/health", () => {
  it("returns the MVC-presented health contract", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    expect(response.headers["x-powered-by"]).toBeUndefined();
    expect(response.headers["x-request-id"]).toEqual(expect.any(String));
    expect(response.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(response.body).toMatchObject({
      data: {
        application: "Rental Platform",
        service: "api",
        status: "ok",
        version: "v1",
      },
    });
    expect(Number.isNaN(Date.parse(response.body.data.timestamp))).toBe(false);
  });

  it("exposes a dependency-free liveness endpoint", async () => {
    const response = await request(app).get("/api/v1/health/live").expect(200);
    expect(response.body.data.status).toBe("ok");
  });

  it("fails readiness cleanly while MongoDB is disconnected", async () => {
    const response = await request(app).get("/api/v1/health/ready").expect(503);
    expect(response.body.error).toMatchObject({
      code: "SERVICE_NOT_READY",
      message: "The API is not ready to serve database-backed requests.",
    });
  });

  it("passes through a safe request ID", async () => {
    const response = await request(app).get("/api/v1/health").set("x-request-id", "request-123").expect(200);

    expect(response.headers["x-request-id"]).toBe("request-123");
  });
});

describe("GET /api/v1/version", () => {
  it("returns the API version envelope", async () => {
    const response = await request(app).get("/api/v1/version").expect(200);

    expect(response.body).toEqual({
      data: {
        application: "Rental Platform",
        version: "v1",
      },
    });
  });
});

describe("unknown API route", () => {
  it("returns a stable JSON error with the request ID", async () => {
    const response = await request(app).get("/api/v1/missing").set("x-request-id", "missing-1").expect(404);

    expect(response.body).toEqual({
      error: {
        code: "ROUTE_NOT_FOUND",
        details: [],
        message: "The requested route does not exist.",
        requestId: "missing-1",
      },
    });
  });
});

describe("platform middleware", () => {
  it("allows trusted credentialed CORS origins", async () => {
    const response = await request(app).get("/api/v1/health").set("Origin", "http://localhost:3000").expect(200);

    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("does not authorize untrusted CORS origins", async () => {
    const response = await request(app).get("/api/v1/health").set("Origin", "https://evil.example").expect(200);

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("supports credentialed preflight for trusted origins", async () => {
    const response = await request(app)
      .options("/api/v1/health")
      .set("Origin", "http://localhost:3000")
      .set("Access-Control-Request-Method", "GET")
      .expect(204);

    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("maps invalid JSON to a stable error envelope", async () => {
    const response = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .set("x-request-id", "bad-json-1")
      .send("{")
      .expect(400);

    expect(response.body).toEqual({
      error: {
        code: "INVALID_JSON",
        details: [],
        message: "Request body contains invalid JSON.",
        requestId: "bad-json-1",
      },
    });
  });

  it("maps oversized JSON to a stable error envelope", async () => {
    const response = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .set("x-request-id", "large-body-1")
      .send({ value: "x".repeat(1_100_000) })
      .expect(413);

    expect(response.body).toEqual({
      error: {
        code: "REQUEST_BODY_TOO_LARGE",
        details: [],
        message: "Request body exceeds the 1mb limit.",
        requestId: "large-body-1",
      },
    });
  });

  it("hides unexpected error details from responses", async () => {
    const response = await request(app)
      .get("/api/v1/test/unexpected-error")
      .set("x-request-id", "unexpected-1")
      .expect(500);

    expect(response.body).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        details: [],
        message: "An unexpected error occurred.",
        requestId: "unexpected-1",
      },
    });
  });

  it("maps bounded database query timeouts to a retryable service response", async () => {
    const response = await request(app)
      .get("/api/v1/test/database-timeout")
      .set("x-request-id", "database-timeout-1")
      .expect(503);

    expect(response.body).toEqual({
      error: {
        code: "DATABASE_TIMEOUT",
        details: [],
        message: "The data service took too long to respond. Please try again.",
        requestId: "database-timeout-1",
      },
    });
  });
});
