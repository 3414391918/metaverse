import {
  mkdtemp,
  mkdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ToolLibraryStore } from "./tool-library-store";
import { WorkspaceDirectoryStore } from "./workspace-directory-store";
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await mkdtemp(join(tmpdir(), "virtual-world-tools-"));
  roots.push(root);
  const work = join(root, "work");
  await mkdir(work);
  const workspace = new WorkspaceDirectoryStore(join(root, "user-data"));
  await workspace.save(work);
  const directory = join((await workspace.list()).path!, "tools");
  for (const id of ["alpha", "beta"]) {
    await mkdir(join(directory, id), { recursive: true });
    await writeFile(
      join(directory, id, "tool.json"),
      JSON.stringify({
        version: 1,
        id,
        name: id,
        description: "工具",
        entryFile: "SKILL.md",
        relatedToolIds: id === "beta" ? ["alpha"] : []
      })
    );
    await writeFile(join(directory, id, "SKILL.md"), `# ${id}\n`);
  }
  const store = new ToolLibraryStore(workspace);
  return { root, work, directory, workspace, store };
}

describe("editable tool library", () => {
  it("shows no tools from the previous directory after switching to a new directory", async () => {
    const { root, work, workspace, store } = await setup();
    expect((await store.list()).tools.map(({ id }) => id)).toContain("alpha");
    const next = join(root, "next");
    await mkdir(next);
    await workspace.save(next);
    expect((await store.list()).tools).toEqual([]);
    expect((await new ToolLibraryStore(workspace).list()).tools).toEqual([]);
    await expect(readFile(join(next, "tools"))).rejects.toMatchObject({
      code: "ENOENT"
    });
    await workspace.restore();
    expect((await store.list()).tools.map(({ id }) => id)).toContain("alpha");
    expect((await workspace.list()).path).toBe(await realpath(work));
  });
  it("creates the tools directory only when the first tool is added", async () => {
    const { directory, store } = await setup();
    await rm(directory, { recursive: true });
    expect(await store.list()).toEqual({ directory, tools: [] });
    await expect(readFile(directory)).rejects.toMatchObject({ code: "ENOENT" });

    const created = await store.create({ name: "新工具", description: "用途" });
    expect(created.tools).toHaveLength(1);
    expect(created.tools[0]).toMatchObject({
      name: "新工具",
      entryFile: "SKILL.md"
    });
    const target = { toolId: created.tools[0]!.id, path: "SKILL.md" };
    expect((await store.read(target)).content).toContain("# 新工具");
  });

  it("reads, edits and deletes the user's own files", async () => {
    const { store, directory } = await setup();
    expect((await store.list()).tools).toHaveLength(2);
    const file = await store.read({ toolId: "alpha", path: "SKILL.md" });
    await store.save({
      toolId: "alpha",
      path: "SKILL.md",
      content: "已修改",
      expectedSha256: file.sha256
    });
    expect(await readFile(join(directory, "alpha/SKILL.md"), "utf8")).toBe(
      "已修改"
    );
    await writeFile(join(directory, "alpha/SKILL.md"), "外部修改");
    expect(
      (await store.read({ toolId: "alpha", path: "SKILL.md" })).content
    ).toBe("外部修改");
    await expect(store.delete("alpha")).rejects.toThrow(/beta/);
    await store.delete("beta");
    await store.delete("alpha");
    expect((await store.list()).tools).toEqual([]);
  });
  it("rejects overwriting an external edit and accepts a new nested source file", async () => {
    const { store, directory } = await setup();
    await store.list();
    const file = await store.read({ toolId: "alpha", path: "SKILL.md" });
    await writeFile(join(directory, "alpha/SKILL.md"), "外部新内容");
    await expect(
      store.save({
        toolId: "alpha",
        path: "SKILL.md",
        content: "旧内容",
        expectedSha256: file.sha256
      })
    ).rejects.toThrow(/外部修改/);
    expect(
      (await store.read({ toolId: "alpha", path: "SKILL.md" })).content
    ).toBe("外部新内容");
    await store.save({
      toolId: "alpha",
      path: "scripts/check.mjs",
      content: "export const value = 1;",
      expectedSha256: null
    });
    expect(
      (await store.list()).tools
        .find(({ id }) => id === "alpha")
        ?.files.map(({ path }) => path)
    ).toContain("scripts/check.mjs");
  });
  it("rejects path traversal and symbolic links without changing their targets", async () => {
    const { store, root, directory } = await setup();
    await store.list();
    const outside = join(root, "outside");
    await mkdir(outside);
    await writeFile(join(outside, "secret.txt"), "原内容");
    await symlink(outside, join(directory, "alpha/linked"));
    expect(() =>
      store.read({ toolId: "alpha", path: "../beta/SKILL.md" })
    ).toThrow();
    await expect(
      store.save({
        toolId: "alpha",
        path: "linked/secret.txt",
        content: "修改",
        expectedSha256: null
      })
    ).rejects.toThrow(/符号链接/);
    expect(await readFile(join(outside, "secret.txt"), "utf8")).toBe("原内容");
  });
  it("keeps malformed tools repairable and validates manifest identity on save", async () => {
    const { store, directory } = await setup();
    await store.list();
    await writeFile(join(directory, "alpha/tool.json"), "bad json");
    const listed = await store.list();
    expect(listed.tools.find(({ id }) => id === "alpha")?.error).toBeTruthy();
    expect(listed.tools.find(({ id }) => id === "beta")?.error).toBeUndefined();
    const file = await store.read({ toolId: "alpha", path: "tool.json" });
    const manifest = {
      version: 1,
      id: "different",
      name: "A",
      description: "",
      entryFile: "SKILL.md",
      relatedToolIds: []
    };
    await expect(
      store.save({
        toolId: "alpha",
        path: "tool.json",
        content: JSON.stringify(manifest),
        expectedSha256: file.sha256
      })
    ).rejects.toThrow(/id/);
  });
});
