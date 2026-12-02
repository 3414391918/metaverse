import { it, expect, vi } from "vitest";
import { mkdtemp, mkdir, readFile, stat, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startVoiceToolBridge } from "./voice-tool-bridge";

it("restricts voice operations to the current work directory and revokes old connections", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "voice-bridge-")));
  const first = join(root, "first");
  const second = join(root, "second");
  const run = vi.fn(async () => ({ items: [] }));
  const bridge = await startVoiceToolBridge(run);
  try {
    await Promise.all([mkdir(first), mkdir(second)]);
    await bridge.setWorkspace(first);
    const descriptor = join(first, ".metaverse", "voice-bridge.json");
    const { url, token } = JSON.parse(await readFile(descriptor, "utf8"));
    if (process.platform !== "win32")
      expect((await stat(descriptor)).mode & 0o777).toBe(0o600);
    const call = (bearer: string, action = "catalog") =>
      fetch(url, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + bearer,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ action })
      });
    expect((await call("bogus")).status).toBe(403);
    expect((await call(token, "settings.get")).status).toBe(400);
    expect(await (await call(token)).json()).toEqual({ items: [] });
    await bridge.setWorkspace(second);
    expect((await call(token)).status).toBe(403);
    await expect(stat(descriptor)).rejects.toMatchObject({ code: "ENOENT" });
    expect(run).toHaveBeenCalledTimes(1);
  } finally {
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  }
});

it("publishes only the final workspace when startup overlaps a switch", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "voice-bridge-switch-"))
  );
  const first = join(root, "first");
  const second = join(root, "second");
  const bridge = await startVoiceToolBridge(async () => ({ items: [] }));
  try {
    await Promise.all([mkdir(first), mkdir(second)]);
    await Promise.all([
      bridge.setWorkspace(first),
      bridge.setWorkspace(second)
    ]);
    await expect(
      stat(join(first, ".metaverse", "voice-bridge.json"))
    ).rejects.toMatchObject({ code: "ENOENT" });
    expect(
      (await stat(join(second, ".metaverse", "voice-bridge.json"))).isFile()
    ).toBe(true);
  } finally {
    await bridge.close();
    await rm(root, { recursive: true, force: true });
  }
});
