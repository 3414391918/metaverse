import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const appDir = resolve(import.meta.dirname, "../..");
const appRoot = await realpath(
  await mkdtemp(join(tmpdir(), "metaverse-dialogue-smoke-"))
);
const profile = join(appRoot, "outputs", "electron");
await mkdir(profile, { recursive: true });
const workspace = join(appRoot, "workspace");
await mkdir(workspace);
await mkdir(join(appRoot, "configs"));
await writeFile(
  join(appRoot, "configs/workspace-directory.json"),
  JSON.stringify({ version: 1, path: workspace })
);
const electron = createRequire(import.meta.url)("electron");
const child = spawn(
  electron,
  [
    appDir,
    "--remote-debugging-pipe",
    "--mute-audio",
    "--autoplay-policy=no-user-gesture-required",
    `--user-data-dir=${profile}`
  ],
  {
    cwd: appDir,
    env: {
      ...process.env,
      METAVERSE_APP_ROOT: appRoot,
      ELECTRON_RENDERER_URL: ""
    },
    stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"]
  }
);
const closed = once(child, "close");
const pending = new Map();
const deadline = setTimeout(() => child.kill("SIGKILL"), 60_000);
let diagnostics = "";
child.stderr.setEncoding("utf8").on("data", (data) => {
  diagnostics = (diagnostics + data).slice(-3000);
});
closed.then(() => {
  for (const { reject } of pending.values())
    reject(new Error("Electron closed. " + diagnostics));
});
let partial = "";
let nextId = 0;
child.stdio[4].setEncoding("utf8").on("data", (data) => {
  const messages = (partial + data).split("\0");
  partial = messages.pop();
  for (const frame of messages) {
    const message = JSON.parse(frame);
    const waiter = pending.get(message.id);
    if (!waiter) continue;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  }
});
function send(method, params = {}, sessionId) {
  if (child.exitCode !== null || child.signalCode)
    throw new Error("Electron exited. " + diagnostics);
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.stdio[3].write(
      JSON.stringify({ id, method, params, sessionId }) + "\0"
    );
  });
}

// Silent MPEG-1 Layer III frames. Each has a 128 kbps, 44.1 kHz stereo header
// and zero side information (no spectral data). No audio encoder is required.
function silence(frames) {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x64]);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

try {
  const expectedWindow = join(appDir, "out", "renderer", "index.html");
  let target;
  while (!target) {
    const { targetInfos } = await send("Target.getTargets");
    target = targetInfos.find(
      (item) =>
        item.type === "page" &&
        item.url.startsWith("file:") &&
        fileURLToPath(item.url) === expectedWindow
    );
    if (!target) await delay(100);
  }
  const { sessionId } = await send("Target.attachToTarget", {
    targetId: target.targetId,
    flatten: true
  });
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send(
      "Runtime.evaluate",
      {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true
      },
      sessionId
    );
    if (exceptionDetails)
      throw new Error(
        exceptionDetails.exception?.description ?? exceptionDetails.text
      );
    return result.value;
  }
  const ipc = (method, input) =>
    evaluate(`window.deepwrite.long.${method}(${JSON.stringify(input)})`);

  while (!(await evaluate("Boolean(window.deepwrite?.long)"))) await delay(100);
  const { book } = await ipc("create", { title: "配音验证", genre: "悬疑" });
  const chapter = book.workspaceIndex.chapters[0];
  const registry = JSON.parse(
    await readFile(
      join(workspace, ".metaverse", "long-project-registry.json"),
      "utf8"
    )
  );
  const project = await realpath(
    registry.projects.find((item) => item.bookId === book.id).projectDirectory
  );
  assert.ok(project.startsWith(workspace + sep));
  const body = join(project, chapter.body.path);
  const audioDir = join(dirname(body), "audio");
  await mkdir(audioDir, { recursive: true });
  const filename = "original.mp3";
  const quote = "「我回来了。」";
  const source = `${quote}!audio[](audio/${filename})`;
  await writeFile(join(audioDir, filename), silence(20));
  await ipc("writeDocument", {
    bookId: book.id,
    fileId: chapter.body.id,
    content: source
  });
  const base = { bookId: book.id, chapterCardId: chapter.chapterCardId };
  const { revision } = await ipc("readChapterAudio", { ...base, filename });

  async function play(name, revision) {
    const url = `deepwrite-image://book/${book.id}/${basename(dirname(body))}/audio/${name}?v=${revision}`;
    const duration = await evaluate(`(async () => {
      const audio = new Audio(${JSON.stringify(url)});
      const ended = new Promise((resolve, reject) => {
        audio.onended = () => resolve(audio.duration);
        audio.onerror = () => reject(new Error(audio.error?.message || "Audio load failed"));
      });
      await audio.play();
      return await ended;
    })()`);
    assert.ok(duration > 0 && Number.isFinite(duration));
    return duration;
  }
  const before = await play(filename, revision);
  const newBytes = silence(40);
  const edit = {
    ...base,
    filename,
    expectedContent: source,
    expectedRevision: revision,
    offset: quote.length
  };
  const replaced = await ipc("replaceChapterAudio", {
    ...edit,
    audioDataUrl: "data:audio/mpeg;base64," + newBytes.toString("base64")
  });
  assert.equal(await readFile(body, "utf8"), replaced.content);
  assert.deepEqual(await readFile(join(audioDir, replaced.filename)), newBytes);
  assert.ok((await play(replaced.filename, replaced.revision)) > before);
  const removed = await ipc("deleteChapterAudio", {
    ...edit,
    filename: replaced.filename,
    expectedContent: replaced.content,
    expectedRevision: replaced.revision
  });
  assert.equal(removed.fileDeleted, true);
  assert.equal(await readFile(body, "utf8"), quote);
  assert.deepEqual(await readdir(audioDir), []);
  console.log(
    "Dialogue audio passed: renderer IPC, playback to completion, replacement playback, deletion and persisted manuscript."
  );
} finally {
  clearTimeout(deadline);
  if (child.exitCode === null && !child.signalCode) child.kill();
  const forceExit = setTimeout(() => child.kill("SIGKILL"), 3000);
  await closed.finally(() => clearTimeout(forceExit));
  await rm(appRoot, { recursive: true, force: true });
}
