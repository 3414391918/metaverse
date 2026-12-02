import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "electron-vite";
import { dependencies } from "./package.json";
import { keepDevServerUntilElectronExits } from "./scripts/dev/dev-server-lifecycle";

const workspaceRoot = resolve(__dirname, "..");
const appRoot = resolve(__dirname);

const aliases = {
  "@deepwrite/contracts": resolve(appRoot, "packages/contracts/index.ts"),
  "@deepwrite/shared": resolve(appRoot, "packages/shared/index.ts")
};

const rendererAliases = [
  {
    find: /^@deepwrite\/contracts$/,
    replacement: resolve(appRoot, "packages/contracts/renderer.ts")
  },
  {
    find: /^@deepwrite\/contracts\/system$/,
    replacement: resolve(appRoot, "packages/contracts/system.ts")
  },
  {
    find: "@deepwrite/shared",
    replacement: resolve(appRoot, "packages/shared/index.ts")
  }
];

export default defineConfig({
  main: {
    envDir: workspaceRoot,
    resolve: { alias: aliases },
    build: {
      rollupOptions: {
        external: ["electron", ...Object.keys(dependencies)],
        input: {
          index: resolve(appRoot, "main/index.ts"),
          "utilities/core-entry": resolve(appRoot, "utilities/core-entry.ts")
        }
      }
    }
  },
  preload: {
    resolve: { alias: aliases },
    build: {
      rollupOptions: {
        external: ["electron", ...Object.keys(dependencies)],
        input: {
          index: resolve(appRoot, "preload/index.ts"),
          "assistant-guest": resolve(appRoot, "preload/assistant-guest.ts")
        },
        output: { format: "cjs", entryFileNames: "[name].js" }
      }
    }
  },
  renderer: {
    root: resolve(appRoot, "renderer"),
    plugins: [
      keepDevServerUntilElectronExits(),
      vue({
        template: {
          compilerOptions: {
            isCustomElement: (tag) => tag === "webview"
          }
        }
      })
    ],
    resolve: { alias: rendererAliases },
    build: {
      // Vite's Rolldown environment currently preserves readable identifiers
      // unless minification is explicit. Shipping that output adds roughly a
      // megabyte of parse work to the workspace shell.
      minify: true,
      rollupOptions: {
        input: resolve(appRoot, "renderer/index.html"),
        treeshake: {
          // Contracts declare schemas, constants and pure helpers; they do not
          // register handlers. Keep unused schema modules out of the Renderer
          // when their types/helpers are re-exported through its public entry.
          moduleSideEffects: (id) => !id.includes("/packages/contracts/")
        },
        output: {
          codeSplitting: {
            groups: [
              {
                name: "qr-code",
                test: /node_modules[\\/](?:qrcode|dijkstrajs)[\\/]/
              }
            ]
          }
        }
      }
    }
  }
});
