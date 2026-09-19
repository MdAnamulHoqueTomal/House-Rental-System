import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const trackedFiles = execFileSync("git", ["ls-files", "-z"], {
  cwd: repositoryRoot,
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);

const secretPatterns = [
  { name: "private key", expression: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: "GitHub token", expression: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { name: "AWS access key", expression: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "Stripe live key", expression: /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}\b/g },
  { name: "Stripe webhook secret", expression: /\bwhsec_[A-Za-z0-9]{20,}\b/g },
  { name: "Resend API key", expression: /\bre_[A-Za-z0-9]{20,}\b/g },
];

const findings = [];

for (const relativePath of trackedFiles) {
  const absolutePath = path.join(repositoryRoot, relativePath);
  let content;

  try {
    content = readFileSync(absolutePath, "utf8");
  } catch {
    continue;
  }

  for (const pattern of secretPatterns) {
    pattern.expression.lastIndex = 0;
    if (pattern.expression.test(content)) {
      findings.push(`${relativePath}: possible ${pattern.name}`);
    }
  }

  const mongoCredentials = content.matchAll(/mongodb(?:\+srv)?:\/\/([^:\s/]+):([^@\s/]+)@/g);
  for (const match of mongoCredentials) {
    const username = match[1];
    const password = match[2];
    const isPlaceholder =
      username === "USER" && (password === "PASSWORD" || password === "replace" || password?.startsWith("<"));

    if (!isPlaceholder) {
      findings.push(`${relativePath}: possible MongoDB credential`);
    }
  }
}

if (findings.length > 0) {
  console.error("Tracked-secret scan failed:");
  for (const finding of findings) console.error(`- ${finding}`);
  process.exitCode = 1;
} else {
  console.log(`Tracked-secret scan passed: ${trackedFiles.length} files checked`);
}
