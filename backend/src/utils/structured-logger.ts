import { env } from "../config/env.js";

/** Emits a structured, non-sensitive operational warning for alerting and diagnostics. */
export function logOperationalWarning(message: string, context: Record<string, unknown> = {}) {
  if (env.nodeEnv === "test") {
    return;
  }

  console.warn(
    JSON.stringify({
      ...context,
      level: "warn",
      message,
      timestamp: new Date().toISOString(),
    }),
  );
}
