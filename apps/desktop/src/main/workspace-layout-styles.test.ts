import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(
  new URL("../renderer/src/styles.css", import.meta.url),
  "utf8"
);

function cssRule(selector: string): string {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))?.[1] ?? ""
  );
}

describe("workspace layout", () => {
  it("keeps first-entry long-workspace layout changes out of transitions", () => {
    const transitionSuppressionRule = cssRule(
      ".desktop-shell.is-pane-transition-suppressed"
    );
    const editorLoadingRule = cssRule(".long-workspace-editor-loading-state");

    expect(transitionSuppressionRule).toMatch(/transition:\s*none/);
    expect(editorLoadingRule).toMatch(/grid-column:\s*3/);
    expect(editorLoadingRule).toMatch(/min-width:\s*0/);
    expect(editorLoadingRule).toMatch(/min-height:\s*0/);
  });
});
