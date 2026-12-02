import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import {
  deleteSession,
  recoverSessionDeletions,
  registerSessionDelete
} from "../../../harness/plugin/session-delete.js";

import {
  listRemovalPlans,
  saveRemovalPlan
} from "../../../harness/plugin/session-removal-journal.js";

const runtime = createRequire(
  new URL("../../../harness/package.json", import.meta.url)
);
const harness = createRequire(runtime.resolve("@deepseek-ai/dsh/package.json"));
const { Context } = harness("@deepseek-ai/cordis");
const persistence = harness("@deepseek-ai/dsh-session-persistence-jsonl");

describe("permanent conversation deletion", () => {
  it.each(["zstd", "none"])(
    "removes %s logs and private descendants while preserving forks after restart",
    async (compression) => {
      const root = await mkdtemp(join(tmpdir(), "mv-delete-"));
      const ctx = new Context();
      const config = { root: join(root, "sessions"), compression };
      let fiber = ctx.plugin(persistence, config);
      try {
        await fiber.await();
        const store = ctx.get("sessionPersistence");
        const handles = new Map();
        for (const [id, parent, child] of [
          ["main"],
          ["branch", "main"],
          ["assistant", "main", true],
          ["nested", "assistant", true]
        ]) {
          const handle = await store.create({
            id,
            cwd: root,
            version: 4,
            createdAt: 10,
            isSeeded: false,
            delegationDepth: child ? 1 : 0,
            ...(parent ? { parentSession: parent } : {}),
            ...(child ? { origin: "subagent" } : {})
          });
          await handle.flush();
          handles.set(id, handle);
        }
        const directory = dirname(store.locate({ cwd: root, id: "main" }).path);
        const workspace = {
          path: root,
          sessionIds: ["main", "branch"],
          detachSession: vi.fn()
        };
        const index = { removeSession: vi.fn() };
        const registry = { unpinSession: vi.fn() };
        const host = {
          workspaceRegistry: registry,
          sessionPersistence: store,
          get: () => index,
          parallel: vi.fn(),
          emit: vi.fn(),
          agents: {
            get: (id) => ({ disposeSession: () => handles.get(id).close() })
          },
          sessions: { get: () => undefined }
        };
        await expect(
          deleteSession(host, workspace, "assistant")
        ).rejects.toMatchObject({ status: 404 });
        await deleteSession(host, workspace, "main");
        expect(workspace.detachSession).toHaveBeenCalledWith("main");
        expect(registry.unpinSession).toHaveBeenCalledWith("main");
        expect(index.removeSession).toHaveBeenCalledWith("nested");
        expect(await readdir(dirname(directory))).toEqual(["branch"]);
        await handles.get("branch").close();
        await fiber.dispose();
        fiber = ctx.plugin(persistence, config);
        await fiber.await();
        expect(
          (await ctx.get("sessionPersistence").list()).map(
            ({ header }) => header.id
          )
        ).toEqual(["branch"]);
      } finally {
        await fiber.dispose();
        await rm(root, { recursive: true, force: true });
      }
    }
  );

  it("replays interrupted child and root removals and leaves unrelated directories alone", async () => {
    const root = await mkdtemp(join(tmpdir(), "mv-recover-"));
    const config = { root: join(root, "sessions"), compression: "zstd" };
    const ctx = new Context();
    let fiber = ctx.plugin(persistence, config);
    try {
      await fiber.await();
      let store = ctx.get("sessionPersistence");
      for (const [id, meta] of [
        ["main", {}],
        ["child", { origin: "subagent", parentSession: "main" }],
        ["other", {}]
      ]) {
        const handle = await store.create({
          id,
          cwd: root,
          version: 4,
          createdAt: 10,
          isSeeded: false,
          delegationDepth: 0,
          ...meta
        });
        await handle.flush();
        await handle.close();
      }
      const sessions = await Promise.all(
        ["child", "main"].map((id) => store.prepareSessionRemoval(id, root))
      );
      await saveRemovalPlan(config.root, {
        version: 1,
        rootId: "main",
        workspace: root,
        sessions
      });
      // A crash may occur on either side of the private child's rename. The
      // original user confirmation also covers its still-visible parent.
      await rename(
        dirname(store.locate({ cwd: root, id: "child" }).path),
        join(config.root, "~removing-child")
      );
      await mkdir(join(config.root, "~removing-unrelated"));
      const unowned = join(config.root, "~removing-unrelated", "keep");
      await writeFile(unowned, "keep");
      await fiber.dispose();
      fiber = ctx.plugin(persistence, config);
      await fiber.await();
      store = ctx.get("sessionPersistence");
      const workspace = {
        path: root,
        detachSession: vi
          .fn()
          .mockRejectedValueOnce(new Error("registry unavailable"))
          .mockResolvedValue(undefined)
      };
      const registry = {
        resolveByPath: async () => workspace,
        unpinSession: vi.fn()
      };
      const index = { removeSession: vi.fn() };
      const host = {
        sessionPersistence: store,
        workspaceRegistry: registry,
        get: () => index,
        sessions: { get: () => undefined },
        emit: vi.fn()
      };
      await expect(recoverSessionDeletions(host, root)).rejects.toThrow(
        "registry unavailable"
      );
      expect(await store.stat("main")).toBeUndefined();
      expect(await listRemovalPlans(config.root)).toHaveLength(1);
      await recoverSessionDeletions(host, root);
      expect(await listRemovalPlans(config.root)).toEqual([]);
      expect(await readFile(unowned, "utf8")).toBe("keep");
      expect((await store.list()).map(({ header }) => header.id)).toEqual([
        "other"
      ]);
      expect(index.removeSession).toHaveBeenCalledWith("child");
      expect(workspace.detachSession).toHaveBeenLastCalledWith("main");
    } finally {
      await fiber.dispose();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("keeps a replacement directory intact if its journaled identity changed", async () => {
    const root = await mkdtemp(join(tmpdir(), "mv-replaced-"));
    const ctx = new Context();
    const fiber = ctx.plugin(persistence, {
      root: join(root, "sessions"),
      compression: "none"
    });
    try {
      await fiber.await();
      const store = ctx.get("sessionPersistence");
      const handle = await store.create({
        id: "main",
        cwd: root,
        version: 4,
        createdAt: 10,
        isSeeded: false,
        delegationDepth: 0
      });
      await handle.flush();
      await handle.close();
      const entry = await store.prepareSessionRemoval("main", root);
      const directory = dirname(store.locate({ id: "main", cwd: root }).path);
      await rename(directory, join(root, "original"));
      await mkdir(directory);
      const sentinel = join(directory, "keep");
      await writeFile(sentinel, "keep");
      await expect(store.removeSession(entry)).rejects.toThrow(
        "no longer matches"
      );
      expect(await readFile(sentinel, "utf8")).toBe("keep");
    } finally {
      await fiber.dispose();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("rejects missing identities and cross-origin simple form submissions before accessing sessions", async () => {
    let route;
    registerSessionDelete(
      {
        connection: {
          fetch: {
            register: (r) => {
              route = r;
            }
          }
        }
      },
      "/workspace"
    );
    const submit = (type, data) =>
      route.fetch(
        new Request("http://localhost/api/metaverse.session.delete", {
          method: "POST",
          headers: { "content-type": type },
          body: data
        })
      );
    expect((await submit("text/plain", '{"sessionId":"main"}')).status).toBe(
      415
    );
    expect((await submit("application/json", "{}")).status).toBe(400);
  });
});
