import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

import { parseFrontendEnv } from "./src/config/frontend-env";

export default defineConfig(({ mode }) => {
  const loadedEnv = loadEnv(mode, ".", "VITE_");

  parseFrontendEnv({
    VITE_API_BASE_URL: loadedEnv.VITE_API_BASE_URL,
    PROD: mode === "production",
  });

  return {
    plugins: [tailwindcss(), react()],
    server: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      proxy: {
        "/api/v1": {
          target: loadedEnv.VITE_LOCAL_API_PROXY_TARGET || "http://localhost:3001",
          changeOrigin: true,
        },
      },
    },
  };
});
