import { describe, expect, it } from "vitest";
import {
  UtilityInboundMessageSchema,
  UtilityOutboundMessageSchema,
  createEnvelope
} from "./index";

describe("desktop contracts: utility events", () => {
  it("validates command and event messages at the Utility boundary", () => {
    const command = createEnvelope("system.health", {}, { id: "cmd_utility" });
    const event = createEnvelope(
      "system.ready",
      { status: "ok", checkedAt: new Date().toISOString(), workers: [] },
      { id: "evt_ready" }
    );

    expect(
      UtilityInboundMessageSchema.parse({
        kind: "utility.command.request",
        requestId: "request_1",
        command
      }).kind
    ).toBe("utility.command.request");
    expect(
      UtilityOutboundMessageSchema.parse({
        kind: "utility.command.event",
        worker: "core",
        requestId: "request_1",
        event
      }).kind
    ).toBe("utility.command.event");

    // The internal command bridge between the removed agent/tool workers and
    // core is gone; core is the only worker left in the process contract.
    for (const worker of ["agent", "tool"]) {
      expect(
        UtilityOutboundMessageSchema.safeParse({
          kind: "utility.ready",
          worker,
          pid: 1234,
          startedAt: "2026-08-17T07:58:00.000Z"
        }).success
      ).toBe(false);
    }
    expect(
      UtilityOutboundMessageSchema.safeParse({
        kind: "utility.internal.command.request",
        worker: "agent",
        target: "core",
        requestId: "internal_request_1",
        parentRequestId: "request_1",
        timeoutMs: 5_000,
        command
      }).success
    ).toBe(false);
    expect(
      UtilityInboundMessageSchema.safeParse({
        kind: "utility.internal.command.result",
        worker: "agent",
        target: "core",
        requestId: "internal_request_1",
        parentRequestId: "request_1",
        result: {
          status: "accepted",
          requestId: command.id,
          payload: { status: "ok" }
        }
      }).success
    ).toBe(false);
  });
});
