import { app, utilityProcess } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.env.DEEPWRITE_SHUTDOWN_SMOKE_ROOT;
const profile = process.env.DEEPWRITE_SHUTDOWN_SMOKE_PROFILE;
if (!root || !profile)
  throw new Error("Missing isolated shutdown smoke paths.");
app.setPath("userData", join(profile, "outputs", "electron"));
app.setPath("documents", join(profile, "documents"));

function record(type, details = {}) {
  console.log(
    `DEEPWRITE_SHUTDOWN_SMOKE ${JSON.stringify({ type, ...details })}`
  );
}

app.on("browser-window-created", (_event, window) => {
  window.webContents.once("did-finish-load", () => {
    rendererReady = true;
    announceReady();
  });
  window.webContents.on("console-message", (event, _level, message) => {
    const text = event.message ?? message ?? "";
    if (/Failed to fetch dynamically imported module/.test(text))
      record("module-failed");
    if (/service.*stopped|service.*running/i.test(text))
      record("compiler-stopped");
  });
});

let rendererReady = false;
let announcedReady = false;
let forks = 0;
const readyWorkers = new Set();
function announceReady() {
  if (
    announcedReady ||
    !rendererReady ||
    readyWorkers.size !== 1 ||
    !readyWorkers.has("core")
  )
    return;
  announcedReady = true;
  record("ready");
}

const fork = utilityProcess.fork.bind(utilityProcess);
utilityProcess.fork = (...args) => {
  const child = fork(...args);
  forks += 1;
  child.on("message", (message) => {
    if (message.kind === "utility.ready") {
      readyWorkers.add(message.worker);
      announceReady();
    }
  });
  return child;
};

app.on("before-quit", () => record("before-quit"));
app.on("quit", (_event, code) => record("quit", { code, forks }));
await import(pathToFileURL(join(root, "apps/desktop/out/main/index.js")).href);
