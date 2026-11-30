// Venice accepts at most 20 function definitions for this model.
const gemmaLimit = 20;
const frequentTools = new Set([
  "read",
  "write",
  "edit",
  "read_image",
  "glob",
  "grep",
  "working_directory",
  "bash",
  "skill",
  "present",
  "ask_user_question",
  "web_search",
  "web_fetch",
  "create_goal",
  "get_goal",
  "update_goal",
  "exit_plan_mode",
  "todo_write",
  "subagent"
]);

const passThrough = (chunks) => chunks;

function wrapMessage(message, grouped, wrapperName) {
  if (message.role === "toolResult" && grouped.has(message.toolName))
    return { ...message, toolName: wrapperName };
  if (message.role !== "assistant") return message;
  return {
    ...message,
    content: message.content.map((block) =>
      block.type === "toolCall" && grouped.has(block.name)
        ? {
            ...block,
            name: wrapperName,
            arguments: { [block.name]: block.arguments }
          }
        : block
    )
  };
}

function unwrapCall(block, grouped) {
  let args;
  try {
    args = JSON.parse(block.arguments);
  } catch {
    return block;
  }
  if (!args || Array.isArray(args) || typeof args !== "object") return block;
  const names = Object.keys(args);
  if (names.length !== 1 || !grouped.has(names[0])) return block;
  const value = args[names[0]];
  if (!value || typeof value !== "object" || Array.isArray(value)) return block;
  return { ...block, name: names[0], arguments: JSON.stringify(value) };
}

// Keep the real tool id, name and arguments in the session and execution queue.
// Only the provider sees the combined function, including when replaying history.
async function* decodeCalls(chunks, grouped, wrapperName) {
  for await (const chunk of chunks) {
    if (
      chunk.type === "tool-call-delta" &&
      (!chunk.name || chunk.name === wrapperName)
    )
      continue;
    if (
      chunk.type === "block-end" &&
      chunk.block.type === "tool-call" &&
      chunk.block.name === wrapperName
    ) {
      const block = unwrapCall(chunk.block, grouped);
      yield {
        type: "tool-call-delta",
        index: chunk.index,
        id: block.id,
        name: block.name,
        argumentsDelta: block.arguments
      };
      yield { ...chunk, block };
    } else {
      yield chunk;
    }
  }
}

export function prepareVeniceTools(provider, model, context) {
  const tools = context.tools ?? [];
  if (
    provider !== "venice" ||
    model !== "gemma-4-uncensored" ||
    tools.length <= gemmaLimit
  )
    return { context, decode: passThrough };

  const ordered = [
    ...tools.filter((tool) => frequentTools.has(tool.name)),
    ...tools.filter((tool) => !frequentTools.has(tool.name))
  ];
  const direct = ordered.slice(0, gemmaLimit - 1);
  const overflow = ordered.slice(gemmaLimit - 1);
  const grouped = new Set(overflow.map((tool) => tool.name));
  let wrapperName = "metaverse_tools";
  while (tools.some((tool) => tool.name === wrapperName)) wrapperName += "_";

  const wrapper = {
    name: wrapperName,
    description:
      "Call one of the following tools. Set exactly one property using the tool name and its arguments.",
    parameters: {
      type: "object",
      properties: Object.fromEntries(
        overflow.map((tool) => [
          tool.name,
          { ...tool.parameters, description: tool.description }
        ])
      ),
      minProperties: 1,
      maxProperties: 1,
      additionalProperties: false
    }
  };
  return {
    context: {
      ...context,
      tools: [...direct, wrapper],
      messages: context.messages.map((message) =>
        wrapMessage(message, grouped, wrapperName)
      )
    },
    decode: (chunks) => decodeCalls(chunks, grouped, wrapperName)
  };
}
