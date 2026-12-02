import { describe, expect, it } from "vitest";
import {
  CommandEnvelopeSchema,
  PROTOCOL_VERSION,
  SystemHealthPayloadSchema,
  UtilityWorkerNameSchema,
  createEnvelope
} from "./index";

const REMOVED_EXECUTION_COMMAND_TYPES = [
  "session.prompt",
  "session.abort",
  "session.user_input_response",
  "agent.prompt",
  "agent.abort",
  "agent.user_input_response",
  "agent.model_test",
  "agent.model_capacity",
  "models.list",
  "models.refreshFree",
  "models.setFreeModelEnabled",
  "models.refreshOfficial",
  "models.queryOfficialBalance",
  "models.saveOfficialToken",
  "models.clearOfficialToken",
  "models.setOfficialModelEnabled",
  "models.save",
  "models.test",
  "models.resolveCapacity",
  "models.listRemote",
  "models.saveSiteOfficialToken",
  "models.clearSiteOfficialToken",
  "models.refreshSiteOfficial",
  "models.querySiteOfficialQuota",
  "models.setSiteOfficialModelEnabled",
  "models.mergeSiteOfficialQuota",
  "modelUsage.query",
  "revisionAnalysisSettings.list",
  "revisionAnalysisSettings.save",
  "revisionAnalysisSettings.reset"
] as const;

describe("desktop contracts: commands and prompts", () => {
  it("creates a versioned command envelope with a correlation id", () => {
    const envelope = createEnvelope("system.health", {}, { id: "cmd_health" });

    expect(CommandEnvelopeSchema.parse(envelope)).toMatchObject({
      protocolVersion: PROTOCOL_VERSION,
      id: "cmd_health",
      type: "system.health",
      context: { correlationId: "cmd_health" }
    });
  });

  it("rejects unknown protocol versions", () => {
    const envelope = createEnvelope("system.health", {}, { id: "cmd_health" });

    expect(() =>
      CommandEnvelopeSchema.parse({ ...envelope, protocolVersion: 2 })
    ).toThrow();
  });

  it("no longer accepts the removed agent/Pi execution commands", () => {
    for (const type of REMOVED_EXECUTION_COMMAND_TYPES) {
      const envelope = createEnvelope(type, {}, { id: `cmd_${type}` });
      expect(CommandEnvelopeSchema.safeParse(envelope).success).toBe(false);
    }
  });

  it("keeps only the core utility worker in the process contract", () => {
    expect(UtilityWorkerNameSchema.parse("core")).toBe("core");
    for (const worker of ["agent", "tool"]) {
      expect(UtilityWorkerNameSchema.safeParse(worker).success).toBe(false);
    }

    expect(
      SystemHealthPayloadSchema.parse({
        status: "ok",
        checkedAt: new Date().toISOString(),
        workers: [{ name: "core", status: "ok", pid: 1000, details: {} }]
      }).workers
    ).toHaveLength(1);
    expect(
      SystemHealthPayloadSchema.safeParse({
        status: "ok",
        checkedAt: new Date().toISOString(),
        workers: [
          { name: "core", status: "ok", details: {} },
          { name: "agent", status: "ok", details: {} }
        ]
      }).success
    ).toBe(false);
  });
});
