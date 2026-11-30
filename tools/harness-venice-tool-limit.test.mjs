import { describe, expect, it } from "vitest";
import { prepareVeniceTools } from "../integrations/harness/venice-tool-limit.mjs";

const model = "gemma-4-uncensored";

function makeTools(count) {
  return Array.from({ length: count }, (_, index) => ({
    name: `tool_${index}`,
    description: `Read item ${index}`,
    parameters: {
      type: "object",
      properties: { item: { type: "string", description: `Item ${index}` } },
      required: ["item"],
      additionalProperties: false
    }
  }));
}

function wrapperFor(context, tools) {
  const originalNames = new Set(tools.map((tool) => tool.name));
  const wrappers = context.tools.filter(
    (tool) => !originalNames.has(tool.name)
  );
  expect(wrappers).toHaveLength(1);
  return wrappers[0];
}

function delta(index, id, name, argumentsDelta) {
  return { type: "tool-call-delta", index, id, name, argumentsDelta };
}

function end(index, id, name, args) {
  return {
    type: "block-end",
    index,
    block: { type: "tool-call", id, name, arguments: JSON.stringify(args) }
  };
}

async function decoded(adapter, chunks) {
  const output = [];
  for await (const chunk of adapter.decode(chunks)) output.push(chunk);
  return output;
}

describe("Venice Gemma tool declarations", () => {
  it.each([
    ["venice", model, 20],
    ["venice", "qwen-3-6-plus", 33],
    ["other", model, 33]
  ])("passes through %s/%s with %i tools", async (provider, modelId, count) => {
    const context = { messages: [], tools: makeTools(count) };
    const adapter = prepareVeniceTools(provider, modelId, context);
    expect(adapter.context).toEqual(context);
    const chunks = [delta(0, "c", "tool_0", "{}"), end(0, "c", "tool_0", {})];
    expect(await decoded(adapter, chunks)).toEqual(chunks);
  });

  it.each([21, 33])("keeps all %i tool schemas reachable", (count) => {
    const tools = makeTools(count);
    const context = { messages: [], tools };
    const { context: wire } = prepareVeniceTools("venice", model, context);
    expect(wire.tools.length).toBeLessThanOrEqual(20);
    const wrapper = wrapperFor(wire, tools);
    const grouped = wrapper.parameters.properties;
    for (const original of tools) {
      const direct = wire.tools.find((tool) => tool.name === original.name);
      if (direct) {
        expect(direct).toEqual(original);
        expect(grouped).not.toHaveProperty(original.name);
      } else {
        expect(grouped[original.name]).toMatchObject(original.parameters);
      }
    }
    expect(context.tools).toEqual(makeTools(count));
  });

  it("rewrites grouped calls and matching results only in the outgoing history", () => {
    const tools = makeTools(33);
    const prepare = (messages) =>
      prepareVeniceTools("venice", model, { tools, messages });
    const group = wrapperFor(prepare([]).context, tools);
    const [grouped] = Object.keys(group.parameters.properties);
    const direct = tools.find(
      (tool) => !(tool.name in group.parameters.properties)
    ).name;
    const args = { item: "a" };
    const messages = [
      {
        role: "assistant",
        content: [
          { type: "text", text: "Reading" },
          { type: "toolCall", id: "a", name: grouped, arguments: args },
          { type: "toolCall", id: "b", name: direct, arguments: args }
        ]
      },
      {
        role: "toolResult",
        toolCallId: "a",
        toolName: grouped,
        content: [{ type: "text", text: "one" }]
      },
      {
        role: "toolResult",
        toolCallId: "b",
        toolName: direct,
        content: [{ type: "text", text: "two" }]
      }
    ];
    const original = structuredClone(messages);
    const { context } = prepare(messages);
    expect(context.messages[0].content[1]).toEqual({
      type: "toolCall",
      id: "a",
      name: group.name,
      arguments: { [grouped]: args }
    });
    expect(context.messages[1]).toEqual({
      ...original[1],
      toolName: group.name
    });
    expect(context.messages[0].content[2]).toEqual(original[0].content[2]);
    expect(context.messages[2]).toEqual(original[2]);
    expect(messages).toEqual(original);
  });

  it("decodes interleaved tool calls under their own call IDs", async () => {
    const tools = makeTools(33);
    const adapter = prepareVeniceTools("venice", model, {
      messages: [],
      tools
    });
    const group = wrapperFor(adapter.context, tools);
    const [first, second] = Object.keys(group.parameters.properties);
    const a = { item: "first" };
    const b = { item: "second" };
    const chunks = [
      { type: "block-start", index: 0, blockType: "tool-call" },
      delta(0, "a", group.name, `{"${first}":`),
      { type: "block-start", index: 1, blockType: "tool-call" },
      delta(1, "b", group.name, `{"${second}":`),
      delta(0, "a", group.name, '{"item":"first"}}'),
      delta(1, "b", group.name, '{"item":"second"}}'),
      end(1, "b", group.name, { [second]: b }),
      end(0, "a", group.name, { [first]: a }),
      { type: "finish", reason: { kind: "tool-calls" } }
    ];
    const output = await decoded(adapter, chunks);
    expect(output.filter((chunk) => chunk.type === "block-end")).toEqual([
      end(1, "b", second, b),
      end(0, "a", first, a)
    ]);
    for (const [id, name, args] of [
      ["a", first, a],
      ["b", second, b]
    ]) {
      const parts = output.filter(
        (chunk) => chunk.type === "tool-call-delta" && chunk.id === id
      );
      expect(parts.map((chunk) => chunk.name)).toContain(name);
      expect(
        JSON.parse(parts.map((chunk) => chunk.argumentsDelta).join(""))
      ).toEqual(args);
    }
    expect(output.at(-1)).toEqual(chunks.at(-1));
  });

  it("never dispatches an unknown target or an ambiguous wrapped call", async () => {
    const tools = makeTools(33);
    const adapter = prepareVeniceTools("venice", model, {
      messages: [],
      tools
    });
    const group = wrapperFor(adapter.context, tools);
    const [first, second] = Object.keys(group.parameters.properties);
    for (const args of [
      { disabled_tool: { item: "x" } },
      { [first]: {}, [second]: {} },
      { [first]: "invalid" }
    ]) {
      const output = [];
      try {
        for await (const chunk of adapter.decode([
          end(0, "a", group.name, args)
        ])) {
          output.push(chunk);
        }
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
      const calls = output.filter((chunk) => chunk.block?.type === "tool-call");
      for (const call of calls) expect(call.block.name).toBe(group.name);
    }
  });
});
