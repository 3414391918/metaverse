import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const runtime = createRequire(
  new URL("../../../harness/package.json", import.meta.url)
);
const harness = createRequire(runtime.resolve("@deepseek-ai/dsh/package.json"));
const { Context } = harness("@deepseek-ai/cordis");
const { BasicCompactionEngine } = harness("@deepseek-ai/dsh-compaction-basic");

describe("Harness compaction model routing", () => {
  it("uses the current selection for each summary and follows the chat model when cleared", async () => {
    const ctx = new Context();
    const stream = vi.fn(() => [
      { type: "text-delta", index: 0, text: "Test summary" },
      { type: "finish", reason: { kind: "stop" } }
    ]);
    let selection;
    ctx.reflect.provide("agentDefaultModel", {
      currentCompactionSelection: () => selection
    });
    ctx.reflect.provide("llm", { stream });
    ctx.reflect.provide("tokenMeter", {});
    ctx.reflect.provide("sessions", {});

    const fiber = ctx.plugin(BasicCompactionEngine, { auto: false });
    try {
      await fiber.await();
      const chat = { provider: "chat-provider", model: "chat-model" };
      const agent = {
        options: {},
        session: {
          id: "test-session",
          requestHeader: () => ({ config: chat }),
          toolHistory: () => []
        }
      };
      const engine = ctx.get("compaction");
      async function expectSummaryRoute(expected) {
        const result = await engine.summarize({ messages: [] }, agent);
        expect(stream).toHaveBeenLastCalledWith(
          expect.objectContaining({ ...expected, purpose: "compaction" })
        );
        expect(result).toMatchObject({
          ...expected,
          summary: [{ type: "text", text: "Test summary" }]
        });
      }

      await expectSummaryRoute(chat);
      selection = {
        summarizationProvider: "first-provider",
        summarizationModel: "first-model"
      };
      await expectSummaryRoute({
        provider: "first-provider",
        model: "first-model"
      });
      selection = {
        summarizationProvider: "second-provider",
        summarizationModel: "second-model"
      };
      await expectSummaryRoute({
        provider: "second-provider",
        model: "second-model"
      });
      selection = undefined;
      await expectSummaryRoute(chat);
    } finally {
      await fiber.dispose();
    }
  });
});
