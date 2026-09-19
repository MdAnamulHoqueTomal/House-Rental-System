import { defineConfig, devices } from "@playwright/test";

const frontendPort = process.env.E2E_FRONTEND_PORT ?? "4173";
const backendPort = process.env.E2E_BACKEND_PORT ?? "4174";
const frontendUrl = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${frontendPort}`;
const backendUrl = process.env.E2E_API_BASE_URL ?? `http://127.0.0.1:${backendPort}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["html", { open: "never" }], ["github"]] : [["list"]],
  use: {
    baseURL: frontendUrl,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: "npm run dev -w @rental/backend",
          env: {
            ...process.env,
            PORT: backendPort,
            FRONTEND_ORIGINS: frontendUrl,
            PRIMARY_FRONTEND_ORIGIN: frontendUrl,
          },
          reuseExistingServer: false,
          timeout: 120_000,
          url: `${backendUrl}/api/v1/health`,
        },
        {
          command: `npm run dev -w @rental/frontend -- --port ${frontendPort}`,
          env: { ...process.env, VITE_API_BASE_URL: `${backendUrl}/api/v1` },
          reuseExistingServer: false,
          timeout: 120_000,
          url: frontendUrl,
        },
      ],
});
