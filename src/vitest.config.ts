import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import { resolveRendererStyles } from "./scripts/build/resolve-renderer-styles.mjs";

export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: {
      "@deepwrite/contracts": resolve(
        import.meta.dirname,
        "packages/contracts"
      ),
      "@deepwrite/shared": resolve(import.meta.dirname, "packages/shared")
    }
  },
  plugins: [
    {
      name: "deepwrite-test-source",
      enforce: "pre",
      resolveId(id) {
        if (id === "virtual:deepwrite-renderer-styles") {
          return "\0virtual:deepwrite-renderer-styles";
        }
        return null;
      },
      load(id) {
        if (id !== "\0virtual:deepwrite-renderer-styles") return null;
        const source = resolveRendererStyles();
        return `export default ${JSON.stringify(source)};`;
      }
    }
  ],
  test: {
    css: { include: [/\.css\?raw$/] },
    include: [
      "packages/**/*.test.ts",
      "scripts/**/*.test.mjs",
      "main/**/*.test.ts",
      "utilities/**/*.test.{ts,mjs}",
      "extras/**/*.test.ts",
      "renderer/**/*.test.ts"
    ],
    environment: "node",
    maxWorkers: 4
  }
});
