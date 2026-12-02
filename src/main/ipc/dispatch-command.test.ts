import { describe, expect, it } from "vitest";
import { CommandEnvelopeSchema, createEnvelope } from "@deepwrite/contracts";

describe("desktop IPC accepts only supported commands", () => {
  it.each([
    "models.list",
    "modelUsage.query",
    "session.prompt",
    "rendererState.load"
  ])("rejects %s during command validation", (type) => {
    expect(
      CommandEnvelopeSchema.safeParse(
        createEnvelope(type, {}, { id: "retired" })
      ).success
    ).toBe(false);
  });
});
