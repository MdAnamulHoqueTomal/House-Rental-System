import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

const relativeViewPatterns = [
  "**/views/**",
  "../views/**",
  "../../views/**",
  "../../../views/**",
  "../../../../views/**",
];

const relativeModelPatterns = [
  "**/models/**",
  "../models/**",
  "../../models/**",
  "../../../models/**",
  "../../../../models/**",
];

const relativeApiModelPatterns = [
  "**/models/api/**",
  "../models/api/**",
  "../../models/api/**",
  "../../../models/api/**",
  "../../../../models/api/**",
];

const backendDataPatterns = [
  "**/repositories/**",
  "**/models/**",
  "../repositories/**",
  "../models/**",
  "../../repositories/**",
  "../../models/**",
];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "**/.vercel/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2023,
      globals: {
        ...globals.node,
      },
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
      sourceType: "module",
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["frontend/src/**/*.{ts,tsx}", "frontend/tests/**/*.{ts,tsx}", "e2e/**/*.ts"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2023,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    files: ["frontend/src/views/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: relativeApiModelPatterns,
              message: "Views may use controller hooks, but must not call API models directly.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["frontend/src/models/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react",
              message: "Frontend models must remain framework-independent.",
            },
            {
              name: "react-dom",
              message: "Frontend models must remain framework-independent.",
            },
          ],
          patterns: [
            {
              group: relativeViewPatterns,
              message: "Frontend models must not depend on views.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["frontend/src/controllers/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXElement",
          message: "Frontend controllers orchestrate models and state; render JSX in views.",
        },
        {
          selector: "JSXFragment",
          message: "Frontend controllers orchestrate models and state; render JSX in views.",
        },
      ],
    },
  },
  {
    files: ["backend/src/controllers/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: relativeModelPatterns,
              message: "Backend controllers must call services instead of importing models.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["backend/src/views/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "express",
              message: "Presenters serialize domain results and must not depend on Express.",
            },
          ],
          patterns: [
            {
              group: [
                ...backendDataPatterns,
                "**/providers/**",
                "../providers/**",
                "../../providers/**",
                "../../../providers/**",
              ],
              message: "Presenters must not perform persistence or provider I/O.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["backend/src/routes/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: backendDataPatterns,
              message: "Routes wire middleware and controllers; data access belongs in repositories.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/contracts/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "cloudinary", message: "Shared contracts cannot depend on provider SDKs." },
            { name: "express", message: "Shared contracts cannot depend on backend frameworks." },
            { name: "mongoose", message: "Shared contracts cannot expose persistence types." },
            { name: "react", message: "Shared contracts cannot depend on frontend frameworks." },
            { name: "react-dom", message: "Shared contracts cannot depend on frontend frameworks." },
            { name: "resend", message: "Shared contracts cannot depend on provider SDKs." },
            { name: "stripe", message: "Shared contracts cannot depend on provider SDKs." },
          ],
          patterns: [
            {
              group: [
                "**/frontend/**",
                "**/backend/**",
                "../../../frontend/**",
                "../../../backend/**",
                "../../../../frontend/**",
                "../../../../backend/**",
              ],
              message: "Shared contracts must remain independent from both applications.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["eslint.config.mjs"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  prettier,
);
