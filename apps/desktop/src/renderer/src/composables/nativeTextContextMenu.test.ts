import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnvelope } from "@deepwrite/contracts";
import type { TextContextMenuEvent } from "@deepwrite/contracts";
import { captureTextMenuTarget } from "./textContextMenuTarget";
import {
  installNativeTextContextMenu,
  registerTextMenuExtension,
  registerTextMenuIllustration
} from "./nativeTextContextMenu";

vi.mock("./textContextMenuTarget", () => ({ captureTextMenuTarget: vi.fn() }));

describe("renderer native menu coordination", () => {
  let dispatch: (event: TextContextMenuEvent) => void;
  let dispose: () => void;
  let documentEvents: EventTarget;
  const reply = vi.fn();
  const valid = vi.fn(() => true);
  beforeEach(() => {
    vi.clearAllMocks();
    valid.mockReturnValue(true);
    documentEvents = new EventTarget();
    vi.stubGlobal("document", documentEvents);
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("removeEventListener", vi.fn());
    vi.mocked(captureTextMenuTarget).mockReturnValue({
      target: { contains: () => false } as unknown as HTMLElement,
      context: {
        kind: "editable",
        password: false,
        hasText: true,
        hasSelection: true
      },
      valid
    });
    dispose = installNativeTextContextMenu({
      reply,
      subscribe(listener) {
        dispatch = listener;
        return vi.fn();
      }
    });
  });
  afterEach(() => {
    dispose();
    vi.unstubAllGlobals();
  });
  function send(id: string, payload: TextContextMenuEvent["payload"]) {
    dispatch(createEnvelope("textContextMenu.event", payload, { id }));
  }
  function contextEvent() {
    const event = new Event("contextmenu") as MouseEvent;
    documentEvents.dispatchEvent(event);
    return event;
  }

  it("adds an illustration alongside the editor history menu", () => {
    const event = contextEvent();
    const history = {
      canUndo: () => true,
      canRedo: () => true,
      undo: vi.fn(),
      redo: vi.fn()
    };
    const add = vi.fn();
    registerTextMenuExtension(event, { valid: () => true, history });
    registerTextMenuIllustration(event, { valid: () => true, add });
    send("menu_illustration", { phase: "prepare" });
    expect(reply.mock.lastCall![0].payload.context).toMatchObject({
      history: { canUndo: true, canRedo: true },
      canAddIllustration: true
    });
    send("menu_illustration", { phase: "action", action: "addIllustration" });
    expect(add).toHaveBeenCalledOnce();
    expect(history.undo).not.toHaveBeenCalled();
    expect(reply.mock.lastCall![0].payload).toMatchObject({
      allowed: true,
      handled: true
    });
  });
  it("invalidates an illustration action when its document changes or owner unmounts", () => {
    const add = vi.fn();
    const validIllustration = vi.fn(() => true);
    const release = registerTextMenuIllustration(contextEvent(), {
      valid: validIllustration,
      add
    });
    send("menu_illustration_stale", { phase: "prepare" });
    validIllustration.mockReturnValue(false);
    send("menu_illustration_stale", {
      phase: "action",
      action: "addIllustration"
    });
    expect(add).not.toHaveBeenCalled();
    registerTextMenuIllustration(contextEvent(), { valid: () => true, add });
    send("menu_illustration_unmount", { phase: "prepare" });
    release();
    // The current registration's own release must cancel its menu.
    const releaseCurrent = registerTextMenuIllustration(contextEvent(), {
      valid: () => true,
      add
    });
    send("menu_illustration_release", { phase: "prepare" });
    releaseCurrent();
    send("menu_illustration_release", {
      phase: "action",
      action: "addIllustration"
    });
    expect(add).not.toHaveBeenCalled();
  });

  it("uses the same custom undo/redo history as the editor toolbar", () => {
    const history = {
      canUndo: () => false,
      canRedo: () => true,
      undo: vi.fn(),
      redo: vi.fn()
    };
    registerTextMenuExtension(contextEvent(), { valid: () => true, history });
    send("menu_history", { phase: "prepare" });
    expect(reply.mock.lastCall![0].payload.context.history).toEqual({
      canUndo: false,
      canRedo: true
    });
    send("menu_history", { phase: "action", action: "redo" });
    expect(history.redo).toHaveBeenCalledOnce();
    expect(reply.mock.lastCall![0].payload.handled).toBe(true);
  });

  it("rejects an action after content, selection or target identity changes", () => {
    contextEvent();
    send("menu_stale", { phase: "prepare" });
    valid.mockReturnValue(false);
    send("menu_stale", { phase: "action", action: "delete" });
    expect(reply.mock.lastCall![0].payload.allowed).toBe(false);
  });

  it("captures Chromium's settled right-click selection before opening the menu", () => {
    const settled = captureTextMenuTarget(
      new Event("contextmenu") as MouseEvent
    );
    vi.mocked(captureTextMenuTarget).mockReturnValueOnce({
      ...settled!,
      valid: (checkSelection = true) => !checkSelection
    });
    contextEvent();
    send("menu_settled", { phase: "prepare" });
    expect(reply.mock.lastCall![0].payload.context.kind).toBe("editable");
    send("menu_settled", { phase: "action", action: "copy" });
    expect(reply.mock.lastCall![0].payload.allowed).toBe(true);
  });

  it("cancels the old menu when right-clicking a different field", () => {
    const history = {
      canUndo: () => true,
      canRedo: () => true,
      undo: vi.fn(),
      redo: vi.fn()
    };
    registerTextMenuExtension(contextEvent(), { valid: () => true, history });
    send("menu_old", { phase: "prepare" });
    contextEvent();
    expect(reply.mock.lastCall![0]).toMatchObject({
      context: { correlationId: "menu_old" },
      payload: { phase: "cancel" }
    });
    send("menu_new", { phase: "prepare" });
    send("menu_old", { phase: "action", action: "undo" });
    expect(history.undo).not.toHaveBeenCalled();
  });

  it("releases history actions on owner unmount or document switch", () => {
    const history = {
      canUndo: () => true,
      canRedo: () => true,
      undo: vi.fn(),
      redo: vi.fn()
    };
    const release = registerTextMenuExtension(contextEvent(), {
      valid: () => true,
      history
    });
    send("menu_unmount", { phase: "prepare" });
    release();
    expect(reply.mock.lastCall![0].payload.phase).toBe("cancel");
    send("menu_unmount", { phase: "action", action: "undo" });
    expect(history.undo).not.toHaveBeenCalled();
  });

  it("suppresses excluded targets and cancels on new input", () => {
    vi.mocked(captureTextMenuTarget).mockReturnValueOnce(undefined);
    contextEvent();
    send("menu_disabled", { phase: "prepare" });
    expect(reply.mock.lastCall![0].payload.context.kind).toBe("none");
    contextEvent();
    send("menu_input", { phase: "prepare" });
    documentEvents.dispatchEvent(new Event("input"));
    expect(reply.mock.lastCall![0].payload.phase).toBe("cancel");
  });
});
