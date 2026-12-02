import { constants } from "node:fs";
import { copyFile, readFile, chmod } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  cp,
  lstat,
  mkdtemp,
  readdir,
  readlink,
  rmdir,
  symlink,
  rename,
  rm,
  unlink,
  writeFile
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { ensureStorageDirectory } from "../storage-paths";

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export function assistantStoragePaths(
  workspace: string,
  _environment: NodeJS.ProcessEnv
) {
  const home = join(workspace, "assistant");
  return { home, configs: home, relocated: false };
}

function sharedProfiles(projectRoot: string, configsRoot: string | undefined) {
  return join(
    configsRoot ?? join(projectRoot, "configs"),
    "assistant",
    "profiles"
  );
}

export function assistantPluginProfiles(
  workspace: string,
  environment = process.env
) {
  return environment.METAVERSE_APP_ROOT
    ? sharedProfiles(
        environment.METAVERSE_APP_ROOT,
        environment.METAVERSE_CONFIGS_ROOT
      )
    : join(workspace, "assistant", "profiles");
}

function previousSharedProfiles(projectRoot: string) {
  return [
    join(projectRoot, "apps", "harness", "profiles"),
    join(projectRoot, "plugins", "profiles")
  ];
}

/** Recognize an owned workspace link even if its old target has already moved. */
export async function isSharedProfilesLink(
  link: string,
  environment: NodeJS.ProcessEnv
) {
  const projectRoot = environment.METAVERSE_APP_ROOT;
  if (!projectRoot) return false;
  const destination = resolve(dirname(link), await readlink(link));
  return (
    destination ===
      sharedProfiles(projectRoot, environment.METAVERSE_CONFIGS_ROOT) ||
    destination === join(projectRoot, "src", "harness", "profiles") ||
    previousSharedProfiles(projectRoot).includes(destination)
  );
}

// Git moves the tracked profile files on update; installed plugins may remain in the old tree.
async function moveProfileEntry(source: string, target: string): Promise<void> {
  if (!(await exists(target))) {
    try {
      await rename(source, target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
      const staging = target + ".migrating";
      if (await exists(staging)) throw new Error("插件迁移尚未完成。");
      await cp(source, staging, { recursive: true, verbatimSymlinks: true });
      await rename(staging, target);
      await rm(source, { recursive: true });
    }
    return;
  }
  const old = await lstat(source);
  const current = await lstat(target);
  if (old.isDirectory() && current.isDirectory()) {
    for (const name of await readdir(source)) {
      await moveProfileEntry(join(source, name), join(target, name));
    }
    await rmdir(source);
    return;
  }
  if (
    (old.isFile() &&
      current.isFile() &&
      old.size === current.size &&
      (await readFile(source)).equals(await readFile(target))) ||
    (old.isSymbolicLink() &&
      current.isSymbolicLink() &&
      (await readlink(source)) === (await readlink(target)))
  ) {
    await unlink(source);
    return;
  }
  throw new Error(`插件配置迁移存在冲突，请检查：${source}、${target}`);
}

// Copy defaults exclusively so subsequent releases preserve the user's plugin settings.
async function seedPluginProfile(seed: string, target: string) {
  const web = ensureStorageDirectory(join(target, "web"));
  for (const name of [
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "cordis.yml",
    "cordis.patch.yml"
  ]) {
    const file = join(web, name);
    try {
      await copyFile(join(seed, "web", name), file, constants.COPYFILE_EXCL);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!(await lstat(file)).isFile())
        throw new Error(`插件配置必须是普通文件：${file}`);
    }
  }
  const installed = join(web, "node_modules");
  if (await exists(installed)) return;
  const bundled = join(seed, "web", "node_modules");
  if (!(await exists(bundled))) return;
  // Only install this prebuilt tree if its manifest and dependency lock match the user's.
  for (const name of ["package.json", "pnpm-lock.yaml"]) {
    const stock = await readFile(join(seed, "web", name));
    if (!(await readFile(join(web, name))).equals(stock)) return;
  }
  const staging = await mkdtemp(join(web, ".install-"));
  try {
    const next = join(staging, "node_modules");
    await cp(bundled, next, {
      recursive: true,
      verbatimSymlinks: true,
      mode: constants.COPYFILE_FICLONE
    });
    try {
      await rename(next, installed);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (
        (code !== "EEXIST" && code !== "ENOTEMPTY") ||
        !(await exists(installed))
      )
        throw error;
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function connectPluginProfiles(
  workspace: string,
  environment: NodeJS.ProcessEnv,
  seed?: string
) {
  if (!environment.METAVERSE_APP_ROOT) return;
  const target = assistantPluginProfiles(workspace, environment);
  const link = join(workspace, "assistant", "profiles");
  ensureStorageDirectory(dirname(target));
  if (await exists(target)) ensureStorageDirectory(target);
  for (const legacy of previousSharedProfiles(environment.METAVERSE_APP_ROOT)) {
    if (!(await exists(legacy))) continue;
    ensureStorageDirectory(legacy);
    await moveProfileEntry(legacy, target);
  }
  let linked = link === target;
  if (!linked && (await exists(link))) {
    if ((await lstat(link)).isSymbolicLink()) {
      if (!(await isSharedProfilesLink(link, environment)))
        throw new Error("助手插件目录指向了意外的位置。");
      linked = resolve(dirname(link), await readlink(link)) === target;
      if (!linked) await unlink(link);
    } else {
      ensureStorageDirectory(link);
      if (await exists(target)) {
        const backup = join(workspace, "assistant", "profiles.before-project");
        if (await exists(backup))
          throw new Error("旧插件备份已存在，无法自动迁移。");
        await rename(link, backup);
      } else {
        await moveProfileEntry(link, target);
      }
    }
  }
  ensureStorageDirectory(target);
  if (seed) await seedPluginProfile(seed, target);
  if (!linked)
    await symlink(
      target,
      link,
      process.platform === "win32" ? "junction" : "dir"
    );
}

/** Consolidate a stopped assistant into the workspace; never merge conflicting data. */
export async function prepareAssistantStorage(
  workspace: string,
  environment: NodeJS.ProcessEnv,
  profileSeed?: string
) {
  const paths = assistantStoragePaths(workspace, environment);
  const key = createHash("sha256").update(workspace).digest("hex").slice(0, 24);
  const oldHome = environment.METAVERSE_OUTPUTS_ROOT
    ? join(environment.METAVERSE_OUTPUTS_ROOT, "assistant", key)
    : undefined;
  const oldConfigs = environment.METAVERSE_CONFIGS_ROOT
    ? join(environment.METAVERSE_CONFIGS_ROOT, "assistant", key)
    : undefined;
  const oldPlugins = join(workspace, "plugins", "profiles");
  const roots: string[] = [];
  for (const candidate of [oldHome, oldConfigs]) {
    if (candidate && (await exists(candidate))) {
      ensureStorageDirectory(candidate);
      roots.push(candidate);
    }
  }
  const project = environment.METAVERSE_APP_ROOT;
  const pluginsExist =
    (!project || !previousSharedProfiles(project).includes(oldPlugins)) &&
    (await exists(oldPlugins));
  if (pluginsExist) ensureStorageDirectory(oldPlugins);
  if (!roots.length && !pluginsExist) {
    ensureStorageDirectory(paths.home);
    await connectPluginProfiles(workspace, environment, profileSeed);
    return paths;
  }
  if (await exists(paths.home))
    throw new Error(
      "智能体迁移目标已存在，不会覆盖，请先检查 assistant 目录。"
    );
  const staging = `${paths.home}.migrating`;
  if (await exists(staging))
    throw new Error(
      "发现未完成的智能体迁移，请先检查 assistant.migrating 目录。"
    );
  // Collect and validate before copying. Only generated files may be replaced.
  const entries = new Map<string, string>();
  for (const root of roots) {
    for (const name of await readdir(root)) {
      const source = join(root, name);
      if (name === "storage-layout.json") continue;
      if ((await lstat(source)).isSymbolicLink()) {
        const destination = resolve(dirname(source), await readlink(source));
        if (
          name !== "profiles" ||
          ![oldPlugins, oldConfigs && join(oldConfigs, "profiles")].includes(
            destination
          )
        ) {
          throw new Error("智能体数据包含无法迁移的链接。");
        }
        continue;
      }
      if (entries.has(name) && name !== "metaverse.patch.json")
        throw new Error(`智能体数据冲突，不会覆盖：${name}`);
      entries.set(name, source);
    }
  }
  if (pluginsExist) {
    if (entries.has("profiles")) throw new Error("插件配置冲突，不会覆盖。");
    entries.set("profiles", oldPlugins);
  }
  ensureStorageDirectory(staging);
  try {
    for (const [name, source] of entries) {
      await cp(source, join(staging, name), {
        recursive: true,
        force: false,
        errorOnExist: true,
        dereference: false,
        verbatimSymlinks: true
      });
    }
    await writeFile(
      join(staging, "storage-layout.json"),
      JSON.stringify({ version: 2, workspace, configs: paths.configs }),
      { mode: 0o600 }
    );
    await rename(staging, paths.home);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  // Sources are removed only after a complete destination is published.
  for (const root of roots) await rm(root, { recursive: true });
  if (pluginsExist) await rm(oldPlugins, { recursive: true });
  await connectPluginProfiles(workspace, environment, profileSeed);
  return paths;
}

export function assistantProfilePatch(
  workspace: string,
  environment = process.env
) {
  return environment.METAVERSE_CONFIGS_ROOT
    ? join(environment.METAVERSE_CONFIGS_ROOT, "assistant", "cordis.patch.yml")
    : join(
        assistantPluginProfiles(workspace, environment),
        "web",
        "cordis.patch.yml"
      );
}

export async function prepareModelSettings(
  workspace: string,
  environment: NodeJS.ProcessEnv
) {
  const home = join(workspace, "assistant");
  const patch = assistantProfilePatch(workspace, environment);
  if (!environment.METAVERSE_CONFIGS_ROOT) return { directory: home, patch };
  const directory = ensureStorageDirectory(dirname(patch));
  const legacyPatch = join(
    assistantPluginProfiles(workspace, environment),
    "web",
    "cordis.patch.yml"
  );
  for (const [source, target] of [
    [legacyPatch, patch],
    [join(home, ".credentials.yaml"), join(directory, ".credentials.yaml")]
  ] as const) {
    if (!(await exists(source))) continue;
    if (!(await lstat(source)).isFile())
      throw new Error("旧模型配置必须是普通文件。");
    if (await exists(target)) {
      if (!(await lstat(target)).isFile())
        throw new Error("共享模型配置必须是普通文件。");
    } else {
      await copyFile(source, target, constants.COPYFILE_EXCL);
      await chmod(target, 0o600);
    }
    if (
      source !== legacyPatch &&
      (await readFile(source)).equals(await readFile(target))
    )
      await rm(source);
  }
  return { directory, patch };
}
