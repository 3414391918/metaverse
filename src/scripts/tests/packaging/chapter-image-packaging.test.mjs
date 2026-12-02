import { createRequire } from "node:module";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  symlink,
  unlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

const appDirectory = resolve(import.meta.dirname, "../../..");
const require = createRequire(join(appDirectory, "package.json"));
const {
  beforeBuild
} = require("./scripts/packaging/electron-builder-before-build.cjs");
const builderRequire = createRequire(require.resolve("electron-builder"));
const libRequire = createRequire(builderRequire.resolve("app-builder-lib"));
const { getFileMatchers } = libRequire("./fileMatcher.js");
const yaml = libRequire("js-yaml");

it("vendors Sharp with a real native codec into an isolated packaged runtime directory", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "deepwrite-sharp-package-"))
  );
  const fixtureApp = join(root, "src");
  try {
    await mkdir(fixtureApp);
    await writeFile(
      join(fixtureApp, "package.json"),
      '{"name":"packaging-fixture"}'
    );
    await symlink(
      join(appDirectory, "node_modules"),
      join(fixtureApp, "node_modules")
    );
    const result = await beforeBuild({
      appDir: fixtureApp,
      platform: { nodeName: process.platform },
      arch: process.arch
    });
    expect(result).toBe(false);
    await unlink(join(fixtureApp, "node_modules"));
    const platform =
      process.platform === "darwin"
        ? "mac"
        : process.platform === "win32"
          ? "win"
          : "linux";
    const runtime = join(
      root,
      "outputs/build/runtime",
      `${platform}-${process.arch}`
    );
    const config = yaml.load(
      await readFile(join(appDirectory, "electron-builder.yml"), "utf8")
    );
    const matchers = getFileMatchers(
      config,
      "asarUnpack",
      join(root, "Resources", "app"),
      {
        defaultSrc: fixtureApp,
        globalOutDir: join(root, "outputs/release"),
        customBuildOptions: {},
        macroExpander: (value) =>
          value
            .replaceAll("${os}", platform)
            .replaceAll("${arch}", process.arch)
      }
    );
    const nativeDirectory = join(
      runtime,
      "node_modules",
      "@img",
      `sharp-${process.platform}-${process.arch}`,
      "lib"
    );
    const nativeName = (await readdir(nativeDirectory)).find((name) =>
      name.endsWith(".node")
    );
    const native = join(nativeDirectory, nativeName);
    expect(matchers[0].createFilter()(native, await stat(native))).toBe(true);
    const entry = join(runtime, "main", "utilities", "core-entry.cjs");
    const packageRequire = createRequire(entry);
    expect(packageRequire.resolve("sharp").startsWith(runtime)).toBe(true);
    const sharp = packageRequire("sharp");
    const bytes = await sharp({
      create: { width: 2, height: 2, channels: 4, background: "#123456" }
    })
      .png()
      .toBuffer();
    expect((await sharp(bytes).metadata()).format).toBe("png");
    expect(await readdir(join(runtime, "node_modules", "@img"))).toContain(
      `sharp-${process.platform}-${process.arch}`
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  // The packaging hook also stages the full Harness runtime.
}, 240_000);
