import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Keep smoke-created projects inside the disposable profile, away from Documents. */
export async function prepareSmokeWorkspace(profile) {
  const workspace = join(profile, "outputs", "electron", "workspace");
  // The editor smoke opens an existing tool and follows its related-tool link.
  for (const [id, name, relatedToolIds] of [
    ["creation", "创作工具", []],
    ["illustration", "插图设计", ["creation"]]
  ]) {
    const directory = join(workspace, "tools", id);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "SKILL.md"), `# ${name}\n`);
    await writeFile(
      join(directory, "tool.json"),
      JSON.stringify({
        version: 1,
        id,
        name,
        description: "",
        entryFile: "SKILL.md",
        relatedToolIds
      })
    );
  }
  await mkdir(join(profile, "configs"), { recursive: true });
  await writeFile(
    join(profile, "configs", "workspace-directory.json"),
    JSON.stringify({ version: 1, path: workspace })
  );
}
