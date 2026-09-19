import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface HeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

describe("frontend Vercel delivery configuration", () => {
  it("keeps APIs private and applies safe cache policies by asset type", async () => {
    const source = await readFile(resolve(process.cwd(), "vercel.json"), "utf8");
    const config = JSON.parse(source) as { headers: HeaderRule[] };
    const cacheControl = (sourcePattern: string) =>
      config.headers
        .find((rule) => rule.source === sourcePattern)
        ?.headers.find((header) => header.key.toLowerCase() === "cache-control")?.value;

    expect(cacheControl("/api/v1/:path*")).toBe("private, no-store, max-age=0");
    expect(cacheControl("/assets/:path*")).toBe("public, max-age=31536000, immutable");
    expect(cacheControl("/media/:path*")).toBe("public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    expect(cacheControl("/images/:path*")).toBe("public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
  });
});
