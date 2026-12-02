import {
  finishRemovalPlan,
  listRemovalPlans,
  readRemovalPlan,
  saveRemovalPlan
} from "./session-removal-journal.js";
import { realpath } from "node:fs/promises";

class SessionDeleteError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function stopSession(ctx, id) {
  await ctx.parallel("workspace/session-stop", { sessionId: id });
  await ctx.agents.get(id)?.disposeSession();
  if (ctx.sessions.get(id))
    throw new SessionDeleteError("会话仍在使用中，请稍后重试。", 409);
}

async function preparePlan(ctx, workspace, rootId) {
  if (!workspace?.sessionIds.includes(rootId))
    throw new SessionDeleteError("当前工作区没有这个会话。", 404);
  const store = ctx.sessionPersistence;
  const target = await store.stat(rootId);
  if (
    !target ||
    (target.header.cwd !== workspace.path &&
      (!target.header.cwd ||
        (await realpath(target.header.cwd)) !== workspace.path))
  )
    throw new SessionDeleteError("这个会话不属于当前工作目录。", 409);
  const plan = { version: 1, workspace: workspace.path, rootId, sessions: [] };
  const visited = new Set();
  // A parent can launch a new child until its driver has quiesced. Discover
  // children after stopping their parent and retain independent forks.
  async function collect(header) {
    if (visited.has(header.id)) return;
    visited.add(header.id);
    // Closing the last handle to a brand new Session can otherwise discard its
    // pending header. Materialize it before journaling its physical identity.
    const live = ctx.sessions.get(header.id);
    if (live) await ctx.sessions.flush(live);
    await stopSession(ctx, header.id);
    for (const child of await store.list())
      if (
        child.header.origin === "subagent" &&
        child.header.parentSession === header.id
      )
        await collect(child.header);
    plan.sessions.push(
      await store.prepareSessionRemoval(header.id, header.cwd)
    );
  }
  await collect(target.header);
  await saveRemovalPlan(store.root, plan);
  return plan;
}

async function finishPlan(ctx, workspace, plan) {
  if (!workspace || plan.workspace !== workspace.path)
    throw new Error("Session deletion journal belongs to another workspace");
  for (const entry of plan.sessions) {
    // A failed request can be retried after a Session has been reopened.
    if (ctx.sessions.get(entry.id)) {
      const current = await ctx.sessionPersistence.prepareSessionRemoval(
        entry.id,
        entry.cwd
      );
      if (
        current.identity !== entry.identity ||
        current.createdAt !== entry.createdAt
      )
        throw new Error("Session was replaced before recovery");
      await stopSession(ctx, entry.id);
    }
    await ctx.sessionPersistence.removeSession(entry);
    await ctx.get("sessionQuery")?.removeSession(entry.id);
    ctx.emit("api-session/removed", entry.id);
  }
  await ctx.workspaceRegistry.unpinSession(plan.rootId);
  await workspace.detachSession(plan.rootId);
  await finishRemovalPlan(ctx.sessionPersistence.root, plan.rootId);
  return { sessionId: plan.rootId };
}

export async function deleteSession(ctx, workspace, sessionId) {
  const plan =
    (await readRemovalPlan(ctx.sessionPersistence.root, sessionId)) ??
    (await preparePlan(ctx, workspace, sessionId));
  return finishPlan(ctx, workspace, plan);
}

export async function recoverSessionDeletions(ctx, workspaceRoot) {
  const workspace = await ctx.workspaceRegistry.resolveByPath(workspaceRoot);
  for (const plan of await listRemovalPlans(ctx.sessionPersistence.root))
    await finishPlan(ctx, workspace, plan);
}

export function registerSessionDelete(ctx, workspaceRoot) {
  const deleting = new Map();
  return ctx.connection.fetch.register({
    path: "/api/metaverse.session.delete",
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => {
      try {
        if (
          request.headers.get("content-type")?.split(";")[0].trim() !==
          "application/json"
        )
          throw new SessionDeleteError("删除请求需要 JSON。", 415);
        const body = await request.json().catch(() => null);
        const id = body?.sessionId;
        if (typeof id !== "string" || !id.trim())
          throw new SessionDeleteError("缺少会话 ID。", 400);
        let pending = deleting.get(id);
        if (!pending) {
          pending = ctx.workspaceRegistry
            .resolveByPath(workspaceRoot)
            .then((workspace) => deleteSession(ctx, workspace, id))
            .finally(() => deleting.delete(id));
          deleting.set(id, pending);
        }
        return globalThis.Response.json(await pending);
      } catch (error) {
        if (!(error instanceof SessionDeleteError))
          ctx.logger.error("metaverse: session deletion failed", error);
        return globalThis.Response.json(
          {
            error:
              error instanceof SessionDeleteError
                ? error.message
                : "删除会话失败，请重试。"
          },
          { status: error instanceof SessionDeleteError ? error.status : 500 }
        );
      }
    }
  });
}
