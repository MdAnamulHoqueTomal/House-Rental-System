import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]).default("development");

const rawEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  FRONTEND_ORIGINS: z.string().default("http://localhost:3000"),
  PRIMARY_FRONTEND_ORIGIN: z.string().default("http://localhost:3000"),
  MONGODB_URI: z.string().optional(),
  MONGODB_DB: z.string().min(1).optional(),
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
  ACCESS_TOKEN_SECRET: z.string().optional(),
  REFRESH_TOKEN_SECRET: z.string().optional(),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  REFRESH_TOKEN_REUSE_GRACE_SECONDS: z.coerce.number().int().min(1).max(10).default(5),
  PRIVATE_FIELD_ENCRYPTION_KEY: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/, "PRIVATE_FIELD_ENCRYPTION_KEY must be 32 random bytes encoded as hex.")
    .optional(),
  PAYMENT_PROVIDER: z.enum(["sslcommerz"]).default("sslcommerz"),
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  SSLCOMMERZ_SANDBOX: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  PUBLIC_BACKEND_ORIGIN: z.string().optional(),
  // ── SMTP (Gmail App Password) ─────────────────────────────────────────────
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(465),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  GEOCODING_PROVIDER: z.enum(["nominatim", "disabled"]).default("nominatim"),
});

export interface BackendEnv {
  nodeEnv: "development" | "test" | "production";
  port: number;
  frontendOrigins: ReadonlySet<string>;
  primaryFrontendOrigin: string;
  mongodbUri?: string;
  mongodbDb: string;
  mongodbMaxPoolSize: number;
  accessTokenSecret?: string;
  refreshTokenSecret?: string;
  accessTokenTtlMinutes: number;
  refreshTokenTtlDays: number;
  /** Maximum age of a same-client duplicate refresh that may reuse its replacement token. */
  refreshTokenReuseGraceSeconds: number;
  /** 32-byte hex application key used to encrypt private directory fields (such as Agent contact details) at rest. */
  privateFieldEncryptionKey?: string;
  paymentProvider: "sslcommerz";
  sslcommerzStoreId?: string;
  sslcommerzStorePassword?: string;
  sslcommerzSandbox: boolean;
  /** Publicly reachable backend origin used to build the SSLCommerz IPN callback URL. */
  publicBackendOrigin?: string;
  /** Gmail SMTP host (default: smtp.gmail.com). */
  smtpHost: string;
  /** Gmail SMTP port (default: 465 for TLS). */
  smtpPort: number;
  /** Whether to use TLS (true = port 465, false = STARTTLS on 587). */
  smtpSecure: boolean;
  /** Gmail address used as the SMTP login and sender. */
  smtpUser?: string;
  /** Google App Password (16 chars, spaces allowed). */
  smtpPass?: string;
  /** Human-readable display address, e.g. "Rental Platform <you@gmail.com>". */
  emailFrom?: string;
  cloudinaryCloudName?: string;
  cloudinaryApiKey?: string;
  cloudinaryApiSecret?: string;
  geocodingProvider: "nominatim" | "disabled";
}

export class EnvValidationError extends Error {
  public readonly issues: string[];

  public constructor(issues: string[]) {
    super("Backend environment configuration is invalid.");
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

export const env = parseBackendEnv(process.env);

export function parseBackendEnv(source: NodeJS.ProcessEnv): BackendEnv {
  const parsed = rawEnvSchema.safeParse(source);

  if (!parsed.success) {
    throw new EnvValidationError(parsed.error.issues.map((issue) => issue.message));
  }

  const raw = parsed.data;
  const issues: string[] = [];
  const frontendOrigins = parseOriginList(raw.FRONTEND_ORIGINS, "FRONTEND_ORIGINS", issues);
  const primaryFrontendOrigin = parseOrigin(raw.PRIMARY_FRONTEND_ORIGIN, "PRIMARY_FRONTEND_ORIGIN", issues);
  const mongodbDb = raw.MONGODB_DB ?? defaultDatabaseName(raw.NODE_ENV);

  if (!frontendOrigins.has(primaryFrontendOrigin)) {
    issues.push("PRIMARY_FRONTEND_ORIGIN must be included in FRONTEND_ORIGINS.");
  }

  validateDatabaseName(mongodbDb, raw.NODE_ENV, issues);

  if (raw.NODE_ENV !== "test") {
    assertStrongSecret(raw.ACCESS_TOKEN_SECRET, "ACCESS_TOKEN_SECRET", issues);
    assertStrongSecret(raw.REFRESH_TOKEN_SECRET, "REFRESH_TOKEN_SECRET", issues);
  }

  if (raw.NODE_ENV === "production" && !raw.PRIVATE_FIELD_ENCRYPTION_KEY) {
    issues.push("PRIVATE_FIELD_ENCRYPTION_KEY is required in production.");
  }

  if (raw.ACCESS_TOKEN_SECRET && raw.REFRESH_TOKEN_SECRET && raw.ACCESS_TOKEN_SECRET === raw.REFRESH_TOKEN_SECRET) {
    issues.push("ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must be different values.");
  }

  if (issues.length > 0) {
    throw new EnvValidationError(issues);
  }

  return {
    nodeEnv: raw.NODE_ENV,
    port: raw.PORT,
    frontendOrigins,
    primaryFrontendOrigin,
    mongodbDb,
    mongodbMaxPoolSize: raw.MONGODB_MAX_POOL_SIZE,
    accessTokenTtlMinutes: raw.ACCESS_TOKEN_TTL_MINUTES,
    refreshTokenTtlDays: raw.REFRESH_TOKEN_TTL_DAYS,
    refreshTokenReuseGraceSeconds: raw.REFRESH_TOKEN_REUSE_GRACE_SECONDS,
    ...(raw.PRIVATE_FIELD_ENCRYPTION_KEY ? { privateFieldEncryptionKey: raw.PRIVATE_FIELD_ENCRYPTION_KEY } : {}),
    ...(raw.MONGODB_URI ? { mongodbUri: raw.MONGODB_URI } : {}),
    ...(raw.ACCESS_TOKEN_SECRET ? { accessTokenSecret: raw.ACCESS_TOKEN_SECRET } : {}),
    ...(raw.REFRESH_TOKEN_SECRET ? { refreshTokenSecret: raw.REFRESH_TOKEN_SECRET } : {}),
    paymentProvider: raw.PAYMENT_PROVIDER,
    sslcommerzSandbox: raw.SSLCOMMERZ_SANDBOX,
    ...(raw.SSLCOMMERZ_STORE_ID ? { sslcommerzStoreId: raw.SSLCOMMERZ_STORE_ID } : {}),
    ...(raw.SSLCOMMERZ_STORE_PASSWORD ? { sslcommerzStorePassword: raw.SSLCOMMERZ_STORE_PASSWORD } : {}),
    ...(raw.PUBLIC_BACKEND_ORIGIN ? { publicBackendOrigin: raw.PUBLIC_BACKEND_ORIGIN } : {}),
    smtpHost: raw.SMTP_HOST,
    smtpPort: raw.SMTP_PORT,
    smtpSecure: raw.SMTP_SECURE,
    ...(raw.SMTP_USER ? { smtpUser: raw.SMTP_USER } : {}),
    ...(raw.SMTP_PASS ? { smtpPass: raw.SMTP_PASS } : {}),
    ...(raw.EMAIL_FROM ? { emailFrom: raw.EMAIL_FROM } : {}),
    ...(raw.CLOUDINARY_CLOUD_NAME ? { cloudinaryCloudName: raw.CLOUDINARY_CLOUD_NAME } : {}),
    ...(raw.CLOUDINARY_API_KEY ? { cloudinaryApiKey: raw.CLOUDINARY_API_KEY } : {}),
    ...(raw.CLOUDINARY_API_SECRET ? { cloudinaryApiSecret: raw.CLOUDINARY_API_SECRET } : {}),
    geocodingProvider: raw.GEOCODING_PROVIDER,
  };
}

function defaultDatabaseName(nodeEnv: BackendEnv["nodeEnv"]) {
  return nodeEnv === "test" ? "property_rental_test_default" : `property_rental_${nodeEnv}`;
}

function validateDatabaseName(name: string, nodeEnv: BackendEnv["nodeEnv"], issues: string[]) {
  if (!/^[a-z0-9_]+$/.test(name)) {
    issues.push("MONGODB_DB must contain only lowercase letters, numbers, and underscores.");
    return;
  }

  if (nodeEnv === "test" && !name.startsWith("property_rental_test_")) {
    issues.push("Test databases must use the property_rental_test_ prefix.");
  }

  if (nodeEnv !== "test" && name.startsWith("property_rental_test_")) {
    issues.push("Non-test environments cannot use a test database name.");
  }
}

function parseOriginList(value: string, name: string, issues: string[]) {
  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => parseOrigin(origin, name, issues))
    .filter((origin): origin is string => origin.length > 0);

  if (origins.length === 0) {
    issues.push(`${name} must contain at least one origin.`);
  }

  return new Set(origins);
}

function parseOrigin(value: string, name: string, issues: string[]) {
  try {
    const origin = new URL(value).origin;

    if (origin !== value.replace(/\/$/, "")) {
      issues.push(`${name} must contain exact origins only, without paths.`);
    }

    return origin;
  } catch (_error) {
    issues.push(`${name} contains an invalid origin.`);
    return "";
  }
}

function assertStrongSecret(value: string | undefined, name: string, issues: string[]) {
  if (!value || value.length < 32 || value.startsWith("replace_")) {
    issues.push(`${name} must be at least 32 characters and must not use a placeholder.`);
  }
}
