import { readdir, stat } from "node:fs/promises";
import path from "node:path";

const projectRoot = process.cwd();
const publicRoot = path.join(projectRoot, "frontend", "public");
const buildAssetsRoot = path.join(projectRoot, "frontend", "dist", "assets");
const MAX_PUBLIC_ASSET_BYTES = 700 * 1024;
const MAX_INITIAL_CHUNK_BYTES = 450 * 1024;

const publicFiles = await listFiles(publicRoot);
const oversizedPublicAssets = await filesOverBudget(publicFiles, MAX_PUBLIC_ASSET_BYTES);
if (oversizedPublicAssets.length > 0) {
  throw new Error(formatFailure("Public assets exceed the 700 KiB budget", oversizedPublicAssets));
}

const buildFiles = await listFiles(buildAssetsRoot);
const entryChunks = buildFiles.filter((file) => /^index-[\w-]+\.js$/.test(path.basename(file)));
if (entryChunks.length !== 1) {
  throw new Error(`Expected exactly one initial JavaScript entry chunk, found ${entryChunks.length}.`);
}
const oversizedEntryChunks = await filesOverBudget(entryChunks, MAX_INITIAL_CHUNK_BYTES);
if (oversizedEntryChunks.length > 0) {
  throw new Error(formatFailure("Initial JavaScript exceeds the 450 KiB raw budget", oversizedEntryChunks));
}

console.log(
  `Performance budgets verified: ${publicFiles.length} public assets and ${entryChunks.length} initial JavaScript chunk.`,
);

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const entryPath = path.join(directory, entry.name);
      return entry.isDirectory() ? listFiles(entryPath) : [entryPath];
    }),
  );
  return nested.flat();
}

async function filesOverBudget(files, maximumBytes) {
  const sizes = await Promise.all(files.map(async (file) => ({ file, bytes: (await stat(file)).size })));
  return sizes.filter(({ bytes }) => bytes > maximumBytes);
}

function formatFailure(title, files) {
  return `${title}:\n${files
    .map(({ file, bytes }) => `- ${path.relative(projectRoot, file)} (${Math.ceil(bytes / 1024)} KiB)`)
    .join("\n")}`;
}
