import process from "node:process";

import { createHash, randomUUID } from "node:crypto";
import {
  link,
  lstat,
  open,
  readdir,
  readFile,
  realpath,
  unlink
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

const prefix = ".metaverse-session-removal-";
const nameFor = (id) =>
  prefix + createHash("sha256").update(id).digest("hex") + ".json";
async function checkRoot(root) {
  const actual = await realpath(root).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (
    actual &&
    ((await lstat(dirname(root))).isSymbolicLink() ||
      actual !== join(await realpath(dirname(root)), basename(root)))
  )
    throw new Error("Session journal root cannot be redirected");
  return actual;
}

export async function readRemovalPlan(root, id) {
  if (!(await checkRoot(root))) return;
  const path = join(root, nameFor(id));
  const stat = await lstat(path).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!stat) return;
  if (!stat.isFile()) throw new Error("Invalid Session removal journal");
  return parsePlan(await readFile(path, "utf8"), basename(path));
}

function parsePlan(text, filename) {
  const plan = JSON.parse(text);
  const string = (value) => typeof value === "string" && value.length > 0;
  if (
    plan.version !== 1 ||
    !string(plan.rootId) ||
    nameFor(plan.rootId) !== filename ||
    !string(plan.workspace) ||
    !Array.isArray(plan.sessions) ||
    !plan.sessions.length ||
    plan.sessions.at(-1).id !== plan.rootId ||
    plan.sessions.at(-1).cwd === undefined ||
    !plan.sessions.every(
      (item) =>
        string(item.id) &&
        (item.cwd === undefined ||
          (string(item.cwd) && resolve(item.cwd) === item.cwd)) &&
        string(item.identity) &&
        Number.isSafeInteger(item.createdAt)
    )
  )
    throw new Error("Invalid Session removal journal");
  return plan;
}

export async function listRemovalPlans(root) {
  if (!(await checkRoot(root))) return [];
  const plans = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (
      !entry.isFile() ||
      !/^\.metaverse-session-removal-[a-f0-9]{64}\.json$/u.test(entry.name)
    )
      continue;
    plans.push(
      parsePlan(await readFile(join(root, entry.name), "utf8"), entry.name)
    );
  }
  return plans;
}

export async function saveRemovalPlan(root, plan) {
  if (!(await checkRoot(root)))
    throw new Error("Session journal root is missing");
  const file = join(root, nameFor(plan.rootId));
  const temp = file + "." + randomUUID() + ".tmp";
  const handle = await open(temp, "wx", 0o600);
  try {
    try {
      await handle.writeFile(JSON.stringify(plan));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(temp, file);
  } finally {
    await unlink(temp);
  }
  if (process.platform !== "win32") {
    const directory = await open(root, "r");
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  }
}

export async function finishRemovalPlan(root, id) {
  await checkRoot(root);
  await unlink(join(root, nameFor(id)));
}
