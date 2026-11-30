import { lstat } from "node:fs/promises";
import { join } from "node:path";
import {
  listToolFiles,
  missing,
  readToolText,
  sha256,
  toolFilePath,
  writeToolText
} from "./tool-library-files";

// Fingerprints of the shipped v1 files. Editable tools may contain the user's own workflow.
const originalFiles: Record<string, string[]> = {
  "SKILL.md": [
    "c2d956b830a4decd8703dcefe5a63d029c27f89ac4e19b90c97e3176fe114594",
    "960141ef20fb38b71c1fa9ac8dee4cb0d160b4da8c700526f1a6e8b885874e7f"
  ],
  "cli.mjs": [
    "d5849c4cc81447928c8c262c473ca14ac64719b082b6050572e2077ebbdcf1d0"
  ],
  "tool.json": [
    "b7503e9df931a7ac84a1c77e293c7646dc5adc9a34f89e6453ebd67f4e4841cc",
    "f19ee743fcddbc3e45adef22ed255ece26fad33ae30abd18eaa9d3e86b854732"
  ],
  "voice-design.mjs": [
    "e6add0252456a4cedf55435866fff73b6ca0ad5f0427f0eb995a70785075a4ab"
  ]
};

export async function upgradeVoiceDesignTool(root: string, defaults: string) {
  const marker = join(root, ".voice-design-dialogue-v2.json");
  try {
    await lstat(marker);
    return;
  } catch (error) {
    if (!missing(error)) throw error;
  }
  const id = "voice-design";
  const source = join(defaults, id);
  const changes: Array<{ path: string; content: string }> = [];
  try {
    await lstat(await toolFilePath(root, id, "tool.json"));
    for (const entry of await listToolFiles(source)) {
      const path = await toolFilePath(root, id, entry.path);
      const content = await readToolText(join(source, entry.path));
      const current = await readToolText(path).catch((error) => {
        if (missing(error)) return undefined;
        throw error;
      });
      if (current === content) continue;
      if (
        current !== undefined &&
        !originalFiles[entry.path]?.includes(sha256(current))
      )
        return;
      changes.push({ path, content });
    }
  } catch (error) {
    if (missing(error)) return;
    throw error;
  }
  for (const { path, content } of changes) await writeToolText(path, content);
  await writeToolText(marker, '{"version":2}\n');
}
