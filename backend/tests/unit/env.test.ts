import { describe, expect, it } from "vitest";

import { EnvValidationError, parseBackendEnv } from "../../src/config/env";

const strongSecret = "12345678901234567890123456789012";

describe("backend environment validation", () => {
  it("normalizes exact frontend origins", () => {
    const env = parseBackendEnv({
      ACCESS_TOKEN_SECRET: strongSecret,
      FRONTEND_ORIGINS: "http://localhost:3000, https://preview.example.com",
      NODE_ENV: "development",
      PRIMARY_FRONTEND_ORIGIN: "https://preview.example.com",
      REFRESH_TOKEN_SECRET: `${strongSecret}refresh`,
    });

    expect([...env.frontendOrigins]).toEqual(["http://localhost:3000", "https://preview.example.com"]);
    expect(env.primaryFrontendOrigin).toBe("https://preview.example.com");
  });

  it("rejects weak secrets outside tests", () => {
    expect(() =>
      parseBackendEnv({
        ACCESS_TOKEN_SECRET: "weak",
        FRONTEND_ORIGINS: "http://localhost:3000",
        NODE_ENV: "production",
        PRIMARY_FRONTEND_ORIGIN: "http://localhost:3000",
        REFRESH_TOKEN_SECRET: "weak",
      }),
    ).toThrow(EnvValidationError);
  });

  it("rejects frontend origins with paths", () => {
    expect(() =>
      parseBackendEnv({
        ACCESS_TOKEN_SECRET: strongSecret,
        FRONTEND_ORIGINS: "http://localhost:3000/app",
        NODE_ENV: "development",
        PRIMARY_FRONTEND_ORIGIN: "http://localhost:3000",
        REFRESH_TOKEN_SECRET: `${strongSecret}refresh`,
      }),
    ).toThrow(EnvValidationError);
  });

  it("uses an isolated test database name and bounded pool defaults", () => {
    const parsed = parseBackendEnv({ NODE_ENV: "test" });

    expect(parsed.mongodbDb).toBe("property_rental_test_default");
    expect(parsed.mongodbMaxPoolSize).toBe(10);
    expect(parsed.refreshTokenReuseGraceSeconds).toBe(5);
    expect(parsed.geocodingProvider).toBe("nominatim");
  });

  it("supports disabling assisted geocoding without disabling manual location entry", () => {
    expect(parseBackendEnv({ NODE_ENV: "test", GEOCODING_PROVIDER: "disabled" }).geocodingProvider).toBe("disabled");
  });

  it("rejects an excessive refresh-token reuse window", () => {
    expect(() =>
      parseBackendEnv({
        NODE_ENV: "test",
        REFRESH_TOKEN_REUSE_GRACE_SECONDS: "11",
      }),
    ).toThrow(EnvValidationError);
  });

  it("rejects unsafe test database names", () => {
    expect(() =>
      parseBackendEnv({
        MONGODB_DB: "property_rental_development",
        NODE_ENV: "test",
      }),
    ).toThrow(EnvValidationError);
  });
});
