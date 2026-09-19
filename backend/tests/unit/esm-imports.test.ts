import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const runtimeRoots = [
  fileURLToPath(new URL("../../src", import.meta.url)),
  fileURLToPath(new URL("../../../packages/contracts/src", import.meta.url)),
];
const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const runtimeEntrypoints = [fileURLToPath(new URL("../../app.ts", import.meta.url))];
const contractsPackagePath = fileURLToPath(new URL("../../../packages/contracts/package.json", import.meta.url));
const relativeImportPattern = /\b(?:from\s+|import\s*(?:\(\s*)?)["'](\.{1,2}\/[^"']+)["']/g;

describe("native ESM runtime imports", () => {
  it("uses explicit JavaScript extensions for every relative module", async () => {
    const violations: string[] = [];
    const runtimeFiles = [...runtimeEntrypoints];

    for (const root of runtimeRoots) {
      runtimeFiles.push(...(await runtimeTypeScriptFiles(root)));
    }

    for (const file of runtimeFiles) {
      const source = await readFile(file, "utf8");

      for (const match of source.matchAll(relativeImportPattern)) {
        const specifier = match[1];
        if (specifier && !/\.(?:[cm]?js|json|node)$/.test(specifier)) {
          violations.push(`${path.relative(repositoryRoot, file)}: ${specifier}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("publishes the contracts workspace through its emitted JavaScript entrypoint", async () => {
    const packageJson = JSON.parse(await readFile(contractsPackagePath, "utf8")) as {
      exports?: { "."?: { types?: string; default?: string } };
      scripts?: { build?: string };
    };

    expect(packageJson.exports?.["."]).toEqual({
      types: "./src/index.ts",
      default: "./dist/index.js",
    });
    expect(packageJson.scripts?.build).toBe("tsc --project tsconfig.build.json");
  });
});

async function runtimeTypeScriptFiles(directory: string): Promise<string[]> {
  const files: string[] = [];

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await runtimeTypeScriptFiles(entryPath)));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") && !entry.name.endsWith(".test.ts")) {
      files.push(entryPath);
    }
  }

  return files;
}
