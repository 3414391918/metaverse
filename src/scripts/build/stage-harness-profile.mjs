import { createHash } from "node:crypto";
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile
} from "node:fs/promises";
import { dirname, join } from "node:path";

const profileFiles = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "cordis.yml",
  "cordis.patch.yml"
];

export async function stageProfile({ appDir, out, platform, arch, pnpm }) {
  const source = join(appDir, "harness/profiles/web");
  const profile = join(out, "profiles/web");
  const digest = createHash("sha256").update(JSON.stringify([platform, arch]));
  for (const file of profileFiles)
    digest.update(await readFile(join(source, file)));
  const stamp = digest.digest("hex");
  const marker = ".metaverse-stamp";
  try {
    if ((await readFile(join(profile, marker), "utf8")) === stamp) {
      await access(join(profile, "node_modules/.pnpm/lock.yaml"));
      return;
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  // Keep failed installs out of the directory that electron-builder packages.
  await mkdir(dirname(profile), { recursive: true });
  const work = await mkdtemp(join(dirname(out), ".harness-profile-"));
  try {
    for (const file of profileFiles)
      await cp(join(source, file), join(work, file));
    await pnpm(
      [
        `--os=${platform}`,
        `--cpu=${arch}`,
        ...(platform === "linux" ? ["--libc=glibc", "--libc=musl"] : []),
        "install",
        "--prod",
        "--frozen-lockfile"
      ],
      work
    );
    // Both bundled agents obtain their native CLI as an optional dependency.
    // pnpm can otherwise report success when a target's binary failed to download.
    for (const bundle of [
      `@openai/codex-${platform}-${arch}`,
      `@anthropic-ai/claude-agent-sdk-${platform}-${arch}`,
      ...(platform === "linux"
        ? [`@anthropic-ai/claude-agent-sdk-linux-${arch}-musl`]
        : [])
    ])
      await access(join(work, "node_modules", bundle, "package.json"));

    // The hoisted packages and current lockfile can travel. The installer's
    // local store path and workspace validation cache belong to the build host.
    for (const file of [".modules.yaml", ".pnpm-workspace-state-v1.json"])
      await rm(join(work, "node_modules", file), { force: true });
    await writeFile(join(work, marker), stamp);
    await rm(profile, { recursive: true, force: true });
    await rename(work, profile);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
