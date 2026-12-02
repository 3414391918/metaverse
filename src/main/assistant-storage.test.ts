import { afterEach, describe, expect, it } from "vitest";
import {
  mkdtemp,
  mkdir,
  realpath,
  rm,
  writeFile,
  readFile,
  lstat,
  symlink
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  prepareAssistantStorage,
  assistantStoragePaths
} from "./assistant-storage";
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function fixture() {
  const base = await realpath(
    await mkdtemp(join(tmpdir(), "assistant-storage-"))
  );
  roots.push(base);
  const workspace = join(base, "workspace");
  const environment = {
    METAVERSE_CONFIGS_ROOT: join(base, "configs"),
    METAVERSE_OUTPUTS_ROOT: join(base, "outputs")
  };
  const key = createHash("sha256").update(workspace).digest("hex").slice(0, 24);
  const oldHome = join(environment.METAVERSE_OUTPUTS_ROOT, "assistant", key);
  const oldConfigs = join(environment.METAVERSE_CONFIGS_ROOT, "assistant", key);
  await mkdir(workspace);
  return { workspace, environment, oldHome, oldConfigs };
}
describe("workspace assistant storage", () => {
  it("moves sessions, attachments, credentials and plugins into one real directory", async () => {
    const f = await fixture();
    await mkdir(join(f.oldHome, "sessions"), { recursive: true });
    await mkdir(f.oldConfigs, { recursive: true });
    const plugins = join(f.workspace, "plugins", "profiles");
    await mkdir(join(plugins, "web", "node_modules"), { recursive: true });
    await symlink(plugins, join(f.oldHome, "profiles"), "dir");
    await writeFile(join(f.oldHome, "sessions", "history"), "history");
    await writeFile(join(f.oldConfigs, ".credentials.yaml"), "secret fixture");
    await writeFile(join(plugins, "web", "cordis.patch.yml"), "settings");
    await writeFile(join(f.oldHome, "metaverse.patch.json"), "old generated");
    await writeFile(
      join(f.oldConfigs, "metaverse.patch.json"),
      "new generated"
    );
    const paths = await prepareAssistantStorage(f.workspace, f.environment);
    expect(paths.home).toBe(join(f.workspace, "assistant"));
    expect(paths.configs).toBe(paths.home);
    expect(
      await readFile(join(paths.home, "sessions", "history"), "utf8")
    ).toBe("history");
    expect(await readFile(join(paths.home, ".credentials.yaml"), "utf8")).toBe(
      "secret fixture"
    );
    expect(
      await readFile(
        join(paths.home, "profiles", "web", "cordis.patch.yml"),
        "utf8"
      )
    ).toBe("settings");
    expect((await lstat(join(paths.home, "profiles"))).isSymbolicLink()).toBe(
      false
    );
    for (const old of [f.oldHome, f.oldConfigs, plugins])
      await expect(lstat(old)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await prepareAssistantStorage(f.workspace, f.environment)).toEqual(
      paths
    );
  });
  it.each(["plugins/profiles", "apps/harness/profiles"])(
    "retargets %s workspace links and preserves installed plugins",
    async (legacy) => {
      const f = await fixture();
      const project = await realpath(
        await mkdtemp(join(tmpdir(), "assistant-project-"))
      );
      roots.push(project);
      const environment = { ...f.environment, METAVERSE_APP_ROOT: project };
      const source = join(project, legacy);
      const target = join(
        environment.METAVERSE_CONFIGS_ROOT,
        "assistant",
        "profiles"
      );
      await mkdir(join(source, "web", ".plugin-manager"), { recursive: true });
      await writeFile(
        join(source, "web", ".plugin-manager", "inventory"),
        "user setting"
      );
      await mkdir(join(target, "web"), { recursive: true });
      await writeFile(join(target, "web", "cordis.yml"), "profile");
      const link = join(f.workspace, "assistant", "profiles");
      await mkdir(join(f.workspace, "assistant"));
      await symlink(
        source,
        link,
        process.platform === "win32" ? "junction" : "dir"
      );
      await prepareAssistantStorage(f.workspace, environment);
      expect(await realpath(link)).toBe(target);
      expect(
        await readFile(
          join(link, "web", ".plugin-manager", "inventory"),
          "utf8"
        )
      ).toBe("user setting");
      expect(await readFile(join(link, "web", "cordis.yml"), "utf8")).toBe(
        "profile"
      );
      await expect(lstat(source)).rejects.toMatchObject({ code: "ENOENT" });

      // Another workspace can still point to the now-missing old profile.
      const second = join(project, "second");
      await mkdir(join(second, "assistant"), { recursive: true });
      await symlink(
        source,
        join(second, "assistant", "profiles"),
        process.platform === "win32" ? "junction" : "dir"
      );
      await prepareAssistantStorage(second, environment);
      expect(await realpath(join(second, "assistant", "profiles"))).toBe(
        target
      );
    }
  );

  it("installs the bundled profile once and keeps edits and installed plugins across workspaces", async () => {
    const f = await fixture();
    const project = join(f.workspace, "project");
    const seed = join(project, "staged", "profiles");
    const environment = { ...f.environment, METAVERSE_APP_ROOT: project };
    await mkdir(join(seed, "web", "node_modules"), { recursive: true });
    await writeFile(join(seed, "web", "node_modules", "plugin"), "stock");
    const files = [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "cordis.yml",
      "cordis.patch.yml"
    ];
    for (const name of files)
      await writeFile(join(seed, "web", name), "seed " + name);
    const first = await prepareAssistantStorage(f.workspace, environment, seed);
    const profile = join(first.home, "profiles", "web");
    expect(await realpath(profile)).toBe(
      join(environment.METAVERSE_CONFIGS_ROOT, "assistant", "profiles", "web")
    );
    for (const name of files)
      expect(await readFile(join(profile, name), "utf8")).toBe("seed " + name);
    expect(
      await readFile(join(profile, "node_modules", "plugin"), "utf8")
    ).toBe("stock");
    await writeFile(join(profile, "package.json"), "user edit");
    await writeFile(join(profile, "node_modules", "plugin"), "installed");
    const second = await prepareAssistantStorage(
      join(project, "second"),
      environment,
      seed
    );
    expect(await realpath(join(second.home, "profiles", "web"))).toBe(
      await realpath(profile)
    );
    expect(await readFile(join(profile, "package.json"), "utf8")).toBe(
      "user edit"
    );
    expect(
      await readFile(join(profile, "node_modules", "plugin"), "utf8")
    ).toBe("installed");
    expect(await readFile(join(seed, "web", "package.json"), "utf8")).toBe(
      "seed package.json"
    );
    expect(
      await readFile(join(seed, "web", "node_modules", "plugin"), "utf8")
    ).toBe("stock");
    // A customized manifest must not receive the stock dependencies after removing its own installation.
    await rm(join(profile, "node_modules"), { recursive: true });
    await prepareAssistantStorage(f.workspace, environment, seed);
    await expect(lstat(join(profile, "node_modules"))).rejects.toMatchObject({
      code: "ENOENT"
    });
  });

  it("promotes a workspace's independent profile when first sharing plugins", async () => {
    const f = await fixture();
    const environment = {
      ...f.environment,
      METAVERSE_APP_ROOT: join(f.workspace, "project")
    };
    const profile = join(f.workspace, "assistant", "profiles");
    await mkdir(join(profile, "web", ".plugin-manager"), { recursive: true });
    await writeFile(
      join(profile, "web", ".plugin-manager", "inventory"),
      "installed"
    );
    await prepareAssistantStorage(f.workspace, environment);
    const target = join(
      environment.METAVERSE_CONFIGS_ROOT,
      "assistant",
      "profiles"
    );
    expect(await realpath(profile)).toBe(target);
    expect(
      await readFile(
        join(target, "web", ".plugin-manager", "inventory"),
        "utf8"
      )
    ).toBe("installed");
  });

  it("refuses to overwrite an existing assistant directory", async () => {
    const f = await fixture();
    await mkdir(join(f.workspace, "assistant"));
    await mkdir(f.oldHome, { recursive: true });
    await writeFile(join(f.oldHome, "keep"), "old");
    await expect(
      prepareAssistantStorage(f.workspace, f.environment)
    ).rejects.toThrow("不会覆盖");
    expect(await readFile(join(f.oldHome, "keep"), "utf8")).toBe("old");
  });
  it("uses workspace storage even without environment settings", async () => {
    const f = await fixture();
    const paths = await prepareAssistantStorage(f.workspace, {});
    expect(paths.home).toBe(join(f.workspace, "assistant"));
    expect(assistantStoragePaths(f.workspace, f.environment)).toEqual(paths);
  });
  it("rejects redirected plugin sources", async () => {
    const f = await fixture();
    await mkdir(f.oldHome, { recursive: true });
    await symlink(f.workspace, join(f.oldHome, "profiles"), "dir");
    await expect(
      prepareAssistantStorage(f.workspace, f.environment)
    ).rejects.toThrow("链接");
  });
});
