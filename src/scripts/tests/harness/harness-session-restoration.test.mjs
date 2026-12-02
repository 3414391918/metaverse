import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const runtime = createRequire(
  new URL("../../../harness/package.json", import.meta.url)
);
const harness = createRequire(runtime.resolve("@deepseek-ai/dsh/package.json"));
const bundle = readFileSync(
  harness.resolve("@deepseek-ai/dsh-client-ui-workspace/client"),
  "utf8"
);

function store(value) {
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set(next) {
      value = next;
      listeners.forEach((fn) => fn());
    }
  };
}

// Run the shipped browser plugin with its catalog, layout and storage ports in memory.
function openWorkspace({
  saved = {},
  rows = [],
  members = [],
  registered = true,
  others = [],
  phase = "ready"
} = {}) {
  const workspace = {
    workspaceId: "current",
    path: "/current",
    sessionIds: members,
    createdAt: "2026-01-01"
  };
  const workspaces = {
    list: store({ phase, items: registered ? [workspace, ...others] : others }),
    initializeDefault: vi.fn(async () => workspace)
  };
  const sessions = {
    list: store({
      phase: "ready",
      ids: rows.map((row) => row.id),
      byId: Object.fromEntries(rows.map((row) => [row.id, row]))
    }),
    create: vi.fn(async () => "new-id"),
    retain: vi.fn((target) => ({
      sessionId: typeof target === "string" ? target : target.childSessionId,
      release() {}
    })),
    refreshProjections: vi.fn(async () => {}),
    subagentAddress: () => undefined
  };
  const ctx = {
    sessions,
    workspaces,
    get(name) {
      return this[name];
    },
    effect(fn) {
      fn();
    },
    locale: { bind: () => (key) => key, register() {} },
    shortcuts: { register() {} },
    slots: { provideRoot() {}, registerFactory() {}, inject() {} },
    layout: {
      workspacePath: "/current",
      beginNavigation: () => new AbortController().signal,
      selectPanel() {}
    },
    remote: { directoryPicker: {} }
  };
  const modules = {
    "@deepseek-ai/cordis": {
      Service: class {
        constructor(ctx, name) {
          this.ctx = ctx;
          ctx[name] = this;
        }
      }
    },
    "@deepseek-ai/dsh-client-store": {
      defineStore: () => ({ create: () => ({ actions: {} }) }),
      createSnapshotStore: (initial, options) =>
        store(
          options?.persist?.name === "dsh.sessions.current" ? saved : initial
        )
    },
    react: { Component: class {} }
  };
  const loader = {
    load: ({ factory }) => factory((id) => modules[id] ?? {}).apply(ctx)
  };
  runInNewContext(bundle, {
    window: { __ModuleLoader__: loader },
    AbortController,
    AbortSignal,
    console
  });
  return ctx;
}

const row = (id, blank = false) => ({
  id,
  blank,
  cwd: "/current",
  updatedAt: 0
});

describe("assistant session restoration", () => {
  it.each([true, false])(
    "leaves an empty workspace empty on launch (registered %s)",
    async (registered) => {
      const { sessions, workspaces } = openWorkspace({ registered });
      await new Promise(setImmediate);
      expect(workspaces.initializeDefault).not.toHaveBeenCalled();
      expect(sessions.create).not.toHaveBeenCalled();
      expect(sessions.retain).not.toHaveBeenCalled();
    }
  );

  it.each([false, true])(
    "reopens the selected session by ID, including an explicitly created blank (blank %s)",
    async (blank) => {
      const { sessions } = openWorkspace({
        saved: { sessionId: "selected" },
        rows: [row("recent"), row("selected", blank)],
        members: ["recent", "selected"]
      });
      await new Promise(setImmediate);
      expect(sessions.create).not.toHaveBeenCalled();
      expect(sessions.retain).toHaveBeenCalledWith("selected", {
        source: "mainView"
      });
    }
  );

  it("skips unselected blanks and unregistered rows when a saved ID has disappeared", async () => {
    const { sessions } = openWorkspace({
      saved: { sessionId: "removed" },
      rows: [row("unlisted"), row("old-blank", true), row("existing")],
      members: ["old-blank", "existing"]
    });
    await new Promise(setImmediate);
    expect(sessions.create).not.toHaveBeenCalled();
    expect(sessions.retain).toHaveBeenCalledWith("existing", {
      source: "mainView"
    });
  });

  it("reopens the latest registered blank when a fresh origin has no saved selection or conversation with messages", async () => {
    const { sessions } = openWorkspace({
      rows: [
        row("unregistered", true),
        { ...row("child"), origin: "subagent" },
        { ...row("older", true), updatedAt: 1 },
        { ...row("latest", true), updatedAt: 2 }
      ],
      members: ["older", "dangling", "child", "latest"]
    });
    await new Promise(setImmediate);
    expect(sessions.create).not.toHaveBeenCalled();
    expect(sessions.retain.mock.calls).toEqual([
      ["latest", { source: "mainView" }]
    ]);
  });

  it("waits for the workspace catalog and keeps the selected conversation through reconnect", async () => {
    const { sessions, workspaces } = openWorkspace({
      saved: { sessionId: "selected" },
      rows: [row("selected")],
      members: ["selected"],
      phase: "loading"
    });
    expect(sessions.retain).not.toHaveBeenCalled();
    const ready = { ...workspaces.list.getSnapshot(), phase: "ready" };
    workspaces.list.set(ready);
    await new Promise(setImmediate);
    workspaces.list.set({ ...ready, phase: "loading" });
    workspaces.list.set(ready);
    await new Promise(setImmediate);
    expect(sessions.create).not.toHaveBeenCalled();
    expect(sessions.retain.mock.calls).toEqual([
      ["selected", { source: "mainView" }]
    ]);
  });

  it("restores a child present only in its parent’s projection catalog", async () => {
    const address = {
      parentSessionId: "parent",
      childSessionId: "child",
      mode: "unknown"
    };
    const { sessions, workspaces } = openWorkspace({
      saved: { sessionId: "child", subagentAddress: address },
      rows: [row("parent")],
      members: ["parent"],
      phase: "loading"
    });
    // SessionController.projectList adds catalog-only children to byId, outside ids.
    const catalog = sessions.list.getSnapshot();
    sessions.list.set({
      ...catalog,
      byId: {
        ...catalog.byId,
        child: { ...row("child"), parentId: "parent", origin: "subagent" }
      }
    });
    workspaces.list.set({ ...workspaces.list.getSnapshot(), phase: "ready" });
    await new Promise(setImmediate);
    expect(sessions.create).not.toHaveBeenCalled();
    expect(sessions.retain.mock.calls).toEqual([
      [address, { source: "mainView" }]
    ]);
  });

  it("ignores a saved subagent address whose parent was removed from the workspace", async () => {
    const { sessions } = openWorkspace({
      saved: {
        sessionId: "child",
        subagentAddress: { parentSessionId: "removed", childSessionId: "child" }
      },
      rows: [row("removed")]
    });
    await new Promise(setImmediate);
    expect(sessions.create).not.toHaveBeenCalled();
    expect(sessions.retain).not.toHaveBeenCalled();
  });

  it("creates one session in the active workspace on explicit New, even when another workspace is newer", async () => {
    const { sessions, uiWorkspace } = openWorkspace({
      others: [
        {
          workspaceId: "other",
          path: "/other",
          sessionIds: [],
          createdAt: "2026-06-01"
        }
      ]
    });
    uiWorkspace.startSession();
    await new Promise(setImmediate);
    expect(sessions.create.mock.calls).toEqual([[{ workspaceId: "current" }]]);
    expect(sessions.retain).toHaveBeenCalledWith("new-id", {
      source: "mainView"
    });
  });
});
