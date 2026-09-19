import { ESLint } from "eslint";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const eslint = new ESLint({ cwd: rootDirectory });

const violations = [
  {
    filePath: "frontend/src/views/pages/ArchitectureViolation.tsx",
    code: 'import "../../models/api/forbidden";\nexport const View = () => <main />;\n',
    expectedRule: "no-restricted-imports",
  },
  {
    filePath: "frontend/src/models/ArchitectureViolation.ts",
    code: 'import React from "react";\nexport const framework = React;\n',
    expectedRule: "no-restricted-imports",
  },
  {
    filePath: "frontend/src/controllers/ArchitectureViolation.tsx",
    code: "export const Controller = () => <main />;\n",
    expectedRule: "no-restricted-syntax",
  },
  {
    filePath: "backend/src/controllers/ArchitectureViolation.ts",
    code: 'import "../models/User.js";\nexport const controller = true;\n',
    expectedRule: "no-restricted-imports",
  },
  {
    filePath: "backend/src/views/ArchitectureViolation.ts",
    code: 'import express from "express";\nexport const presenter = express;\n',
    expectedRule: "no-restricted-imports",
  },
  {
    filePath: "backend/src/routes/ArchitectureViolation.ts",
    code: 'import "../repositories/user.repository.js";\nexport const route = true;\n',
    expectedRule: "no-restricted-imports",
  },
  {
    filePath: "packages/contracts/src/ArchitectureViolation.ts",
    code: 'import React from "react";\nexport const framework = React;\n',
    expectedRule: "no-restricted-imports",
  },
];

for (const violation of violations) {
  const [result] = await eslint.lintText(violation.code, {
    filePath: path.join(rootDirectory, violation.filePath),
  });
  const rules = new Set(result?.messages.map((message) => message.ruleId));

  if (!rules.has(violation.expectedRule)) {
    throw new Error(
      `Architecture guard failed for ${violation.filePath}; expected ${violation.expectedRule}, received ${[
        ...rules,
      ].join(", ")}`,
    );
  }
}

console.log(`Architecture guards verified: ${violations.length}`);
