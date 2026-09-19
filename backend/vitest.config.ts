import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration suites share Mongoose's process-global connection. Running files concurrently can swap
    // databases while another suite is rebuilding indexes, making index/constraint tests nondeterministic.
    fileParallelism: false,
    coverage: {
      include: ["src/**/*.ts"],
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
    },
    environment: "node",
    // Inject test environment variables before any module is loaded.
    // These mirror the .env.local values for local dev; CI injects them via secrets.
    env: {
      NODE_ENV: "test",
      ACCESS_TOKEN_SECRET: "test-access-token-secret-that-is-long-enough-for-hmac-sha256",
      REFRESH_TOKEN_SECRET: "test-refresh-token-secret-that-is-long-enough-for-hmac-sha256",
      ACCESS_TOKEN_TTL_MINUTES: "15",
      REFRESH_TOKEN_TTL_DAYS: "30",
      PRIVATE_FIELD_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      FRONTEND_ORIGINS: "http://localhost:3000",
      PRIMARY_FRONTEND_ORIGIN: "http://localhost:3000",
      CLOUDINARY_CLOUD_NAME: "test-cloud",
      CLOUDINARY_API_KEY: "test-key",
      CLOUDINARY_API_SECRET: "test-secret",
      SSLCOMMERZ_SANDBOX: "true",
      SSLCOMMERZ_STORE_ID: "test-store-id",
      SSLCOMMERZ_STORE_PASSWORD: "test-store-password",
      PUBLIC_BACKEND_ORIGIN: "http://localhost:3001",
    },
  },
});
