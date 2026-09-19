const API_PATH = "/api/v1" as const;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Raw build-time values consumed by the frontend environment parser. */
export interface FrontendEnvSource {
  readonly VITE_API_BASE_URL: string | undefined;
  readonly PROD?: boolean;
}

/** Validated frontend configuration used by API models. */
export interface FrontendEnv {
  readonly apiBaseUrl: string;
}

/** Error raised when required public frontend configuration is invalid. */
export class FrontendEnvValidationError extends Error {
  public readonly issues: readonly string[];

  public constructor(issues: readonly string[]) {
    super("Frontend environment configuration is invalid.");
    this.name = "FrontendEnvValidationError";
    this.issues = issues;
  }
}

/**
 * Validates and normalizes public frontend build configuration.
 *
 * Remote production API URLs require HTTPS; loopback URLs may use HTTP for
 * local production-mode builds. A relative `/api/v1` base is also supported
 * when the frontend deployment securely reverse-proxies the API through its
 * own origin. Every configuration must target the versioned API root.
 *
 * @param source - Raw Vite environment values.
 * @returns Validated frontend configuration.
 * @throws {FrontendEnvValidationError} When the API base URL is missing or unsafe.
 */
export function parseFrontendEnv(source: FrontendEnvSource): FrontendEnv {
  const issues: string[] = [];
  const rawApiBaseUrl = source.VITE_API_BASE_URL?.trim();

  if (!rawApiBaseUrl) {
    throw new FrontendEnvValidationError(["VITE_API_BASE_URL is required."]);
  }

  if (rawApiBaseUrl.startsWith("/") && !rawApiBaseUrl.startsWith("//")) {
    if (normalizePath(rawApiBaseUrl) !== API_PATH) {
      throw new FrontendEnvValidationError([`VITE_API_BASE_URL must end with ${API_PATH}.`]);
    }
    return { apiBaseUrl: API_PATH };
  }

  let apiUrl: URL | undefined;

  try {
    apiUrl = new URL(rawApiBaseUrl);
  } catch (_error) {
    issues.push("VITE_API_BASE_URL must be an absolute URL.");
  }

  if (apiUrl) {
    if (apiUrl.protocol !== "http:" && apiUrl.protocol !== "https:") {
      issues.push("VITE_API_BASE_URL must use HTTP or HTTPS.");
    }

    if (source.PROD && apiUrl.protocol !== "https:" && !LOOPBACK_HOSTS.has(apiUrl.hostname)) {
      issues.push("VITE_API_BASE_URL must use HTTPS in production.");
    }

    if (apiUrl.username || apiUrl.password) {
      issues.push("VITE_API_BASE_URL must not contain credentials.");
    }

    if (apiUrl.search || apiUrl.hash) {
      issues.push("VITE_API_BASE_URL must not contain a query string or fragment.");
    }

    if (normalizePath(apiUrl.pathname) !== API_PATH) {
      issues.push(`VITE_API_BASE_URL must end with ${API_PATH}.`);
    }
  }

  if (!apiUrl || issues.length > 0) {
    throw new FrontendEnvValidationError(issues);
  }

  return {
    apiBaseUrl: `${apiUrl.origin}${API_PATH}`,
  };
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}
