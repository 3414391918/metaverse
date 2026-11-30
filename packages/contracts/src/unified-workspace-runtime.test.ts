import { describe, expect, it } from "vitest";
import { CommandEnvelopeSchema } from "./system";
import { createEnvelope } from "./envelope";

describe("unified creation runtime boundary", () => {
  it.each([
    "learningImitationSettings.list",
    "longBookAnalysisSettings.list",
    "shortBookAnalysisSettings.list",
    "bookTemplates.list",
    "workspaceAgents.list",
    "catalog.createShortBook",
    "catalog.createScriptBook",
    "manuscript.exportShort",
    "deviceSync.workspace.list"
  ])("does not expose the retired %s command", (type) => {
    expect(
      CommandEnvelopeSchema.safeParse(
        createEnvelope(
          type,
          {},
          { id: "retired_command", correlationId: "retired_command" }
        )
      ).success
    ).toBe(false);
  });
});
