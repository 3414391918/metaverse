#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { runVoiceAction } from "./voice-design.mjs";

try {
  const args = process.argv.slice(2);
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (
      !["--book", "--input"].includes(args[i]) ||
      !args[i + 1] ||
      options[args[i]]
    )
      throw new Error(
        "用法：node cli.mjs [--book /小说目录] --input /请求.json（或 --input -）"
      );
    options[args[i]] = args[i + 1];
  }
  if (!options["--input"]) throw new Error("缺少 --input 请求文件或 -");
  let source = "";
  if (options["--input"] === "-") {
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) source += chunk;
  } else source = await readFile(options["--input"], "utf8");
  const request = JSON.parse(source);
  const book = options["--book"];
  if (
    ["context", "dub"].includes(request?.action) &&
    (!book || !isAbsolute(book))
  )
    throw new Error("请通过 --book 指定小说目录的绝对路径。");
  // Load the workspace engine only for book actions. Schema and catalog work independently.
  const workspace = async (action, input = {}) => {
    const { runWorkspaceAction } = await import("./runtime/engine.mjs");
    return runWorkspaceAction(book, { action, input });
  };
  console.log(JSON.stringify(await runVoiceAction(request, workspace)));
} catch (error) {
  console.error(
    JSON.stringify({
      error: error instanceof Error ? error.message : "声音设计失败"
    })
  );
  process.exitCode = 1;
}
