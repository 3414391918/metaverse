import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import pluginVue from "eslint-plugin-vue";
import globals from "globals";
import tseslint from "typescript-eslint";

const sourceFiles = ["**/*.{js,mjs,cjs,ts,vue}"];
const nodeFiles = [
  "*.{js,mjs,cjs,ts}",
  "harness/plugin/index.js",
  "harness/**/*.mjs",
  "packages/**/*.{js,mjs,cjs,ts}",
  "main/**/*.{js,mjs,cjs,ts}",
  "preload/**/*.{js,mjs,cjs,ts}",
  "utilities/**/*.{js,mjs,cjs,ts}",
  "extras/**/*.{js,mjs,cjs,ts}",
  "scripts/**/*.{js,mjs,cjs,ts}"
];

export default defineConfig(
  globalIgnores([
    "**/node_modules/**",
    "**/out/**",
    "**/dist/**",
    "**/release/**",
    "**/coverage/**",
    "harness/profiles/**"
  ]),
  {
    files: sourceFiles,
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    linterOptions: {
      reportUnusedDisableDirectives: "error",
      reportUnusedInlineConfigs: "error"
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
          varsIgnorePattern: "^_"
        }
      ],
      // These expressions intentionally strip unsafe filesystem characters.
      "no-control-regex": "off",
      // DeepWrite often maps infrastructure errors to safe user-facing errors;
      // requiring the original error as `cause` could expose sensitive details.
      "preserve-caught-error": "off"
    }
  },
  {
    files: ["**/*.vue"],
    extends: [...pluginVue.configs["flat/essential"]],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser
      }
    },
    rules: {
      "vue/no-mutating-props": ["error", { shallowOnly: true }]
    }
  },
  {
    files: nodeFiles,
    languageOptions: {
      globals: globals.node
    }
  },
  {
    files: [
      "renderer/**/*.{js,ts,vue}",
      "harness/plugin/client.js",
      "harness/plugin/conversation-settings.js",
      "harness/plugin/plugin-page.js"
    ],
    languageOptions: {
      globals: globals.browser
    }
  },
  eslintConfigPrettier
);
