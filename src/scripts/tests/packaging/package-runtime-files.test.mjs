import { describe, expect, it } from "vitest";
import {
  REQUIRED_RUNTIME_FILES,
  validateRuntimeFiles
} from "../../packaging/package-runtime-files.mjs";

describe("packaged Core storage worker inventory", () => {
  it.each(["metadata/tools/private.md", "out/toolkit/voice-design/SKILL.md"])(
    "rejects packaged workspace resources at %s",
    (file) => {
      expect(() =>
        validateRuntimeFiles([...REQUIRED_RUNTIME_FILES, file], () => "")
      ).toThrow(file);
    }
  );
  it("requires the window icon in the packaged renderer directory", () => {
    expect(() =>
      validateRuntimeFiles(
        REQUIRED_RUNTIME_FILES.filter((file) => !file.endsWith("app-icon.png")),
        () => ""
      )
    ).toThrow("out/renderer/app-icon.png");
  });
  it("follows relative shared chunks from the Core worker and rejects an omitted dependency", () => {
    const worker = "out/main/utilities/core-entry.js";
    const sources = new Map([
      [worker, 'import { Database } from "../chunks/storage.js";'],
      ["out/main/chunks/storage.js", 'import "./codec.js";']
    ]);
    expect(() =>
      validateRuntimeFiles(
        REQUIRED_RUNTIME_FILES,
        (file) => sources.get(file) ?? ""
      )
    ).toThrow("out/main/chunks/storage.js");
    expect(() =>
      validateRuntimeFiles(
        [...REQUIRED_RUNTIME_FILES, "out/main/chunks/storage.js"],
        (file) => sources.get(file) ?? ""
      )
    ).toThrow("out/main/chunks/codec.js");
    expect(
      validateRuntimeFiles(
        [
          ...REQUIRED_RUNTIME_FILES,
          "out/main/chunks/storage.js",
          "out/main/chunks/codec.js"
        ],
        (file) => sources.get(file) ?? ""
      ).checkedModules
    ).toBe(8);
  });
  it("ignores documentation import examples while checking executable module edges", () => {
    expect(
      validateRuntimeFiles(
        REQUIRED_RUNTIME_FILES,
        () => "/** @param {import('./request').default} value */"
      ).checkedModules
    ).toBe(6);
  });
});
