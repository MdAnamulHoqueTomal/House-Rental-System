import { describe, expect, it } from "vitest";

import { FrontendEnvValidationError, parseFrontendEnv } from "../../src/config/frontend-env";

describe("frontend environment", () => {
  it("normalizes a secure production API URL", () => {
    expect(
      parseFrontendEnv({
        VITE_API_BASE_URL: "https://api.example.com/api/v1/",
        PROD: true,
      }),
    ).toEqual({ apiBaseUrl: "https://api.example.com/api/v1" });
  });

  it("accepts the same-origin API path used by the Vercel development proxy", () => {
    expect(parseFrontendEnv({ VITE_API_BASE_URL: "/api/v1", PROD: true })).toEqual({ apiBaseUrl: "/api/v1" });
  });

  it("allows the local HTTP API during development", () => {
    expect(
      parseFrontendEnv({
        VITE_API_BASE_URL: "http://localhost:3001/api/v1",
        PROD: false,
      }),
    ).toEqual({ apiBaseUrl: "http://localhost:3001/api/v1" });
  });

  it("allows a loopback API during a local production-mode build", () => {
    expect(
      parseFrontendEnv({
        VITE_API_BASE_URL: "http://localhost:3001/api/v1",
        PROD: true,
      }),
    ).toEqual({ apiBaseUrl: "http://localhost:3001/api/v1" });
  });

  it("rejects a missing API URL", () => {
    expect(() => parseFrontendEnv({ VITE_API_BASE_URL: undefined })).toThrowError(FrontendEnvValidationError);
  });

  it.each([
    ["ftp://api.example.com/api/v1", "HTTP or HTTPS"],
    ["https://user:password@api.example.com/api/v1", "credentials"],
    ["https://api.example.com/api/v2", "end with /api/v1"],
    ["/api/v2", "end with /api/v1"],
    ["//api.example.com/api/v1", "absolute URL"],
    ["https://api.example.com/api/v1?debug=true", "query string or fragment"],
  ])("rejects an unsafe or malformed API URL: %s", (apiBaseUrl, expectedIssue) => {
    expect(() =>
      parseFrontendEnv({
        VITE_API_BASE_URL: apiBaseUrl,
        PROD: false,
      }),
    ).toThrowError(
      expect.objectContaining({ issues: expect.arrayContaining([expect.stringContaining(expectedIssue)]) }),
    );
  });

  it("requires HTTPS for production builds", () => {
    expect(() =>
      parseFrontendEnv({
        VITE_API_BASE_URL: "http://api.example.com/api/v1",
        PROD: true,
      }),
    ).toThrowError(expect.objectContaining({ issues: ["VITE_API_BASE_URL must use HTTPS in production."] }));
  });
});
