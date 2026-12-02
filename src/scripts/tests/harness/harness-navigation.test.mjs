import { describe, expect, it } from "vitest";
import {
  assistantSessionView,
  sessionPanelPatch
} from "../../../harness/plugin/navigation.js";

describe("assistant session view", () => {
  const workspace = { sessionIds: ["missing", "blank", "parent"] };
  const sessions = {
    phase: "ready",
    byId: {
      blank: { blank: true, retainedBy: {} },
      otherWorkspace: { blank: false, retainedBy: {} }
    }
  };

  it("waits for the workspace and session list before showing an empty state", () => {
    expect(assistantSessionView(undefined, sessions)).toBe("loading");
    expect(
      assistantSessionView(workspace, { ...sessions, phase: "pending" })
    ).toBe("loading");
  });

  it("ignores missing rows, hidden blanks, and another workspace's sessions", () => {
    expect(assistantSessionView(workspace, sessions)).toBe("empty");
  });

  it("can offer an existing conversation when the active one was deleted", () => {
    const byId = { ...sessions.byId, parent: { blank: false, retainedBy: {} } };
    expect(assistantSessionView(workspace, { ...sessions, byId })).toBe(
      "unselected"
    );
  });

  it.each([
    ["blank", { blank: true, retainedBy: { mainView: 1 } }],
    [
      "child",
      { origin: "subagent", parentId: "parent", retainedBy: { mainView: 1 } }
    ]
  ])("keeps the conversation pane for a selected %s", (id, selected) => {
    const byId = { ...sessions.byId, [id]: selected };
    expect(assistantSessionView(workspace, { ...sessions, byId })).toBe(
      "conversation"
    );
  });
});

describe("assistant settings navigation", () => {
  it.each(["models", "plugins", "presets"])(
    "keeps %s open when background session initialization selects a panel",
    (screen) => {
      expect(sessionPanelPatch(screen, null)).toEqual({
        activePanelId: null,
        screen
      });
      expect(sessionPanelPatch(screen, "conversation").screen).toBe(screen);
    }
  );

  it("continues to select conversation panels in the assistant", () => {
    expect(sessionPanelPatch("assistant", null)).toEqual({
      activePanelId: null,
      screen: "assistant"
    });
    expect(sessionPanelPatch("assistant", "plugins").screen).toBe("plugins");
  });
});
