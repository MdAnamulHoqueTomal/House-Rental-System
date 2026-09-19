import cookieParser from "cookie-parser";
import cors, { type CorsOptions } from "cors";
import express from "express";
import * as helmetModule from "helmet";

import { env } from "./config/env.js";
import { errorHandlerMiddleware } from "./middleware/error-handler.js";
import { notFoundMiddleware } from "./middleware/not-found.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import { requestLoggerMiddleware } from "./middleware/request-logger.js";
import { apiRouter } from "./routes/index.js";
import { webhookRouter } from "./routes/webhook.routes.js";

const createHelmetMiddleware = helmetModule.default as unknown as () => express.RequestHandler;

export const app = express();

app.disable("x-powered-by");
// Vercel terminates TLS and forwards the real client address through one trusted proxy hop.
app.set("trust proxy", 1);
app.use(requestIdMiddleware);
app.use(requestLoggerMiddleware);
app.use(createHelmetMiddleware());
app.use(cors(corsOptions()));
app.options(/.*/, cors(corsOptions()));
app.use(cookieParser());
app.use("/api/v1", (_request, response, next) => {
  response.setHeader("Cache-Control", "private, no-store, max-age=0");
  next();
});
app.use("/api/v1/webhooks", express.raw({ limit: "1mb", type: "application/x-www-form-urlencoded" }), webhookRouter);
app.use(express.json({ limit: "1mb" }));
app.use("/api/v1", apiRouter);

if (env.nodeEnv === "test") {
  app.get("/api/v1/test/database-timeout", () => {
    throw Object.assign(new Error("operation exceeded time limit"), { code: 50, codeName: "MaxTimeMSExpired" });
  });
  app.get("/api/v1/test/unexpected-error", () => {
    throw new Error("Simulated unsafe provider failure with secret=hidden.");
  });
}

app.use(notFoundMiddleware);
app.use(errorHandlerMiddleware);

function corsOptions(): CorsOptions {
  return {
    credentials: true,
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      callback(null, env.frontendOrigins.has(origin) ? origin : false);
    },
  };
}
