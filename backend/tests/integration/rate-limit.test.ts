import express, { type ErrorRequestHandler } from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { rateLimitMiddleware } from "../../src/middleware/rate-limit";
import { RateLimitBucketModel } from "../../src/models/RateLimitBucket";
import { incrementRateLimitBucket } from "../../src/repositories/rate-limit.repository";
import { HttpError } from "../../src/utils/http-error";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  const status = error instanceof HttpError ? error.status : 500;
  response.status(status).json({ code: error instanceof HttpError ? error.code : "INTERNAL_SERVER_ERROR" });
};

describe("durable rate limiting", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await RateLimitBucketModel.syncIndexes();
  });

  beforeEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("reuses one canonical fixed-window bucket and returns standard limit headers", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.get("/limited", rateLimitMiddleware("test:limited", 2, 60_000), (_request, response) => {
      response.status(200).json({ ok: true });
    });
    app.use(errorHandler);

    const first = await request(app).get("/limited").set("X-Forwarded-For", "203.0.113.10").expect(200);
    const second = await request(app).get("/limited").set("X-Forwarded-For", "203.0.113.10").expect(200);
    const blocked = await request(app).get("/limited").set("X-Forwarded-For", "203.0.113.10").expect(429);

    expect(first.headers["x-ratelimit-remaining"]).toBe("1");
    expect(second.headers["x-ratelimit-remaining"]).toBe("0");
    expect(blocked.headers).toMatchObject({
      "x-ratelimit-limit": "2",
      "x-ratelimit-remaining": "0",
    });
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect(Number(blocked.headers["x-ratelimit-reset"])).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const buckets = await RateLimitBucketModel.find().select("+hashedKey").lean().exec();
    expect(buckets).toHaveLength(1);
    expect(buckets[0]?.count).toBe(3);
    expect((buckets[0]?.windowStart?.getTime() ?? -1) % 60_000).toBe(0);
  });

  it("atomically counts concurrent increments in one bucket", async () => {
    const windowStart = new Date(Math.floor(Date.now() / 60_000) * 60_000);
    const input = {
      action: "test:parallel",
      expiresAt: new Date(windowStart.getTime() + 60_000),
      hashedKey: "parallel-key",
      windowStart,
    };

    await Promise.all(Array.from({ length: 20 }, () => incrementRateLimitBucket(input)));

    const buckets = await RateLimitBucketModel.find({ action: input.action }).lean().exec();
    expect(buckets).toHaveLength(1);
    expect(buckets[0]?.count).toBe(20);
    expect(buckets[0]?.windowStart).toEqual(windowStart);
  });
});
