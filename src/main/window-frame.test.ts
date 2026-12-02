import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { createEnvelope, WindowFrameCommandSchema } from "@deepwrite/contracts";
import { installWindowFrame } from "./window-frame";

vi.mock("electron", () => ({ app: { quit: vi.fn() } }));
function fixture() {
  let handler: (sender: IpcMainInvokeEvent, raw: unknown) => unknown;
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: {},
    isDestroyed: () => false,
    send: vi.fn(),
    ipc: {
      handle: vi.fn((_channel, callback) => {
        handler = callback;
      }),
      removeHandler: vi.fn()
    }
  });
  let maximized = false;
  let fullscreen = false;
  let destroyed = false;
  const window = Object.assign(new EventEmitter(), {
    webContents: contents,
    isDestroyed: () => destroyed,
    isMaximized: () => maximized,
    isFullScreen: () => fullscreen,
    maximize: vi.fn(() => {
      maximized = true;
      window.emit("maximize");
    }),
    unmaximize: vi.fn(() => {
      maximized = false;
      window.emit("unmaximize");
    }),
    setFullScreen: vi.fn((value: boolean) => {
      fullscreen = value;
    }),
    minimize: vi.fn(),
    close: vi.fn(() => {
      let prevented = false;
      window.emit("close", {
        preventDefault: () => {
          prevented = true;
        }
      });
      if (!prevented) destroyed = true;
    })
  });
  installWindowFrame(window as unknown as BrowserWindow);
  const sender = {
    sender: contents,
    senderFrame: contents.mainFrame
  } as unknown as IpcMainInvokeEvent;
  const command = (action: string, source = sender) =>
    handler(
      source,
      createEnvelope("windowFrame.command", { action }, { id: "cmd_test" })
    );
  return { window, contents, command, sender };
}
beforeEach(() => vi.clearAllMocks());
describe("window frame boundary and lifecycle", () => {
  it("rejects unknown actions, malformed envelopes and guest/subframe senders", () => {
    const f = fixture();
    expect(() => f.command("destroy")).toThrow();
    expect(
      WindowFrameCommandSchema.safeParse({ payload: { action: "close" } })
        .success
    ).toBe(false);
    expect(() =>
      f.command("close", { ...f.sender, senderFrame: {} } as IpcMainInvokeEvent)
    ).toThrow("Untrusted");
    expect(() =>
      f.command("close", { ...f.sender, sender: {} } as IpcMainInvokeEvent)
    ).toThrow("Untrusted");
    expect(f.window.close).not.toHaveBeenCalled();
  });
  it("uses native minimize/maximize/fullscreen and publishes native changes", () => {
    const f = fixture();
    f.command("minimize");
    expect(f.window.minimize).toHaveBeenCalledOnce();
    f.command("toggleMaximize");
    expect(f.window.isMaximized()).toBe(true);
    expect(f.contents.send.mock.lastCall?.[1].payload.maximized).toBe(true);
    f.command("toggleMaximize");
    expect(f.window.isMaximized()).toBe(false);
    f.command("toggleFullscreen");
    f.command("toggleMaximize");
    expect(f.window.isFullScreen()).toBe(true);
    expect(f.window.isMaximized()).toBe(false);
  });
  it("routes close and quit to the native window and app", async () => {
    const f = fixture();
    f.command("close");
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(f.window.isDestroyed()).toBe(true);
    fixture().command("quit");
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(app.quit).toHaveBeenCalledOnce();
  });
});
