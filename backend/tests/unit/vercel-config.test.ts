import { access, readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

interface VercelConfig {
  framework?: string | null;
  buildCommand?: string | null;
  outputDirectory?: string | null;
  functions?: Record<string, { maxDuration?: number }>;
}

const configUrl = new URL("../../vercel.json", import.meta.url);
const entrypointUrl = new URL("../../app.ts", import.meta.url);
const legacyEntrypointUrl = new URL("../../api/[...path].ts", import.meta.url);
const backendPackageUrl = new URL("../../package.json", import.meta.url);

describe("Vercel backend configuration", () => {
  it("pins zero-config Express to the database-aware root entrypoint", async () => {
    const [configSource, entrypointSource, backendPackageSource] = await Promise.all([
      readFile(configUrl, "utf8"),
      readFile(entrypointUrl, "utf8"),
      readFile(backendPackageUrl, "utf8"),
    ]);
    const config = JSON.parse(configSource) as VercelConfig;
    const backendPackage = JSON.parse(backendPackageSource) as { scripts?: { prebuild?: string } };

    expect(config.framework).toBe("express");
    expect(config.buildCommand).toBe("npm run build");
    expect(backendPackage.scripts?.prebuild).toBe("npm run build -w @rental/contracts");
    expect(config.outputDirectory).toBeNull();
    expect(config.functions?.["app.ts"]).toMatchObject({ maxDuration: 30 });
    expect(entrypointSource).toContain("await connectDatabase();");
    expect(entrypointSource).toContain('from "express";');
    expect(entrypointSource).toContain("export default vercelApp;");
    await expect(access(legacyEntrypointUrl)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
