import { describe, expect, it } from "vitest";
import source from "./MarkdownContent.vue?raw";
import longEditorSource from "./LongWorkspaceEditor.vue?raw";

describe("MarkdownContent", () => {
  it("owns the shared safe Markdown rendering path", () => {
    expect(source).toContain(
      'import { renderMarkdown } from "../utils/renderMarkdown"'
    );
    expect(source).toContain('class="markdown-content"');
    expect(source).toContain('v-html="html"');
    expect(source).toContain("annotateHeadings?: boolean");
    expect(source).toContain("annotateHeadings: false");
  });

  it("does not mount a Markdown preview in the long-form editor", () => {
    expect(longEditorSource).not.toContain("<MarkdownContent");
  });
});
