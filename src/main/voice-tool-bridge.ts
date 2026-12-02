import {
  createServer,
  type IncomingMessage,
  type ServerResponse
} from "node:http";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile
} from "node:fs/promises";
import { dirname, join } from "node:path";
import type { VoiceToolRequest } from "./fish-audio-service";

type Run = (payload: VoiceToolRequest, signal: AbortSignal) => Promise<object>;
const MAX_REQUEST_BYTES = 128 * 1024;
const descriptorName = "voice-bridge.json";

function validText(value: unknown, limit: number): value is string {
  return (
    typeof value === "string" && Boolean(value.trim()) && value.length <= limit
  );
}

async function readRequest(req: IncomingMessage): Promise<VoiceToolRequest> {
  const parts: Buffer[] = [];
  let received = 0;
  for await (const part of req) {
    received += part.length;
    if (received > MAX_REQUEST_BYTES)
      throw new Error("台词请求过长，请按句分段。");
    parts.push(part);
  }
  const raw = JSON.parse(Buffer.concat(parts).toString("utf8"));
  if (raw?.action === "catalog") return { action: "catalog" };
  if (
    raw?.action === "design" &&
    validText(raw.title, 120) &&
    validText(raw.instruction, 2000)
  )
    return {
      action: "design",
      title: raw.title.trim(),
      instruction: raw.instruction.trim()
    };
  if (
    raw?.action === "synthesize" &&
    validText(raw.voiceId, 256) &&
    validText(raw.text, MAX_REQUEST_BYTES)
  )
    return {
      action: "synthesize",
      voiceId: raw.voiceId.trim(),
      text: raw.text
    };
  throw new Error("声音工具请求格式无效。");
}

function sendError(res: ServerResponse, status: number, message: string) {
  if (!res.destroyed) {
    res.writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store"
    });
    res.end(JSON.stringify({ error: message }));
  }
}

/** The workspace descriptor contains a revocable local token, never the Fish Audio account key. */
export async function startVoiceToolBridge(run: Run) {
  let workspace: string | null = null;
  let createdMetadata = false;
  let token = "";
  let controller = new AbortController();
  let port = 0;
  const server = createServer(async (req, res) => {
    const bearer = Buffer.from(req.headers.authorization ?? "");
    const expected = Buffer.from("Bearer " + token);
    if (
      !token ||
      req.method !== "POST" ||
      req.url !== "/voice" ||
      req.headers.origin ||
      req.headers.host !== "127.0.0.1:" + port ||
      bearer.length !== expected.length ||
      !timingSafeEqual(bearer, expected)
    ) {
      sendError(res, 403, "声音工具连接已失效，请在当前工作目录重试。");
      return;
    }
    if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
      sendError(res, 415, "声音工具只接受 JSON 请求。");
      return;
    }
    const disconnect = new AbortController();
    const signal = AbortSignal.any([controller.signal, disconnect.signal]);
    res.once("close", () => disconnect.abort());
    let payload;
    try {
      payload = await readRequest(req);
    } catch {
      sendError(res, 400, "声音工具请求无效或过长。");
      return;
    }
    try {
      signal.throwIfAborted();
      const result = await run(payload, signal);
      const binary = Buffer.isBuffer(result);
      if (res.destroyed) return;
      res.writeHead(200, {
        "content-type": binary ? "audio/mpeg" : "application/json",
        "cache-control": "no-store"
      });
      res.end(binary ? result : JSON.stringify(result));
    } catch (error) {
      sendError(
        res,
        502,
        error instanceof Error ? error.message : "声音服务操作失败。"
      );
    }
  });
  await new Promise<void>((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", fail);
      ok();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("无法启动本机声音服务。");
  port = address.port;
  server.unref();

  async function matchesDescriptor(descriptor: string, issuedToken: string) {
    const info = await lstat(descriptor).catch(() => null);
    if (!info?.isFile() || info.size >= 512) return false;
    const published = await readFile(descriptor, "utf8").catch(() => "");
    return (
      published ===
      JSON.stringify({
        url: "http://127.0.0.1:" + port + "/voice",
        token: issuedToken
      })
    );
  }

  // Initial discovery can still be pending when the user switches workspace or quits.
  let pending = Promise.resolve();
  function setWorkspace(next: string | null) {
    const operation = pending.then(() => publishWorkspace(next));
    pending = operation.catch(() => undefined);
    return operation;
  }

  async function publishWorkspace(next: string | null) {
    if (workspace === next && (next === null || token)) return;
    controller.abort();
    controller = new AbortController();
    const oldToken = token;
    token = "";
    const old = workspace;
    workspace = null;
    const removeEmptyMetadata = createdMetadata;
    createdMetadata = false;
    if (old) {
      const parent = join(old, ".metaverse");
      if ((await realpath(parent).catch(() => null)) === parent) {
        const descriptor = join(parent, descriptorName);
        if (await matchesDescriptor(descriptor, oldToken))
          await rm(descriptor, { force: true }).catch(() => undefined);
        if (removeEmptyMetadata) await rmdir(parent).catch(() => undefined);
      }
    }
    if (!next) return;
    if ((await realpath(next)) !== next)
      throw new Error("当前工作目录不可用。");
    const file = join(next, ".metaverse", descriptorName);
    createdMetadata = Boolean(
      await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    );
    if ((await realpath(dirname(file))) !== dirname(file))
      throw new Error("无法写入当前工作目录的声音服务连接信息。");
    const tmp = file + "." + randomUUID();
    const nextToken = randomBytes(32).toString("hex");
    try {
      await writeFile(
        tmp,
        JSON.stringify({
          url: "http://127.0.0.1:" + port + "/voice",
          token: nextToken
        }),
        { flag: "wx", mode: 0o600 }
      );
      await rename(tmp, file);
    } finally {
      await rm(tmp, { force: true }).catch(() => undefined);
    }
    workspace = next;
    token = nextToken;
  }
  return {
    setWorkspace,
    async isTransientMigrationEntry(target: string, entry: string) {
      if (
        target !== workspace ||
        !createdMetadata ||
        !token ||
        entry !== ".metaverse"
      )
        return false;
      const parent = join(target, entry);
      if ((await realpath(parent).catch(() => null)) !== parent) return false;
      const children = await readdir(parent);
      return (
        children.length === 1 &&
        children[0] === descriptorName &&
        matchesDescriptor(join(parent, descriptorName), token)
      );
    },
    async close() {
      await setWorkspace(null);
      server.close();
      server.closeAllConnections();
    }
  };
}
