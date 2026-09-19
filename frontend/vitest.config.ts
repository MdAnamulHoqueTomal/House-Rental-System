import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    "import.meta.env.PROD": "false",
    "import.meta.env.VITE_API_BASE_URL": JSON.stringify("http://localhost:3001/api/v1"),
  },
  plugins: [react()],
  test: {
    coverage: {
      include: ["src/**/*.{ts,tsx}"],
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
    },
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
