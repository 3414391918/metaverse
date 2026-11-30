import { describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { runVoiceAction } from "../toolkit/defaults/voice-design/voice-design.mjs";

const novel = {
  bookId: "book",
  characters: [
    { id: "alice", name: "林岚" },
    { id: "bob", name: "苏白" }
  ],
  chapters: [{ chapterCardId: "one", body: { id: "body" } }]
};

function fixture(content, alreadyInserted = false) {
  let version = "original";
  const workspace = vi.fn(async (action, input) => {
    if (action === "index") return { workspaceIndex: novel };
    if (action === "read") return { content, sha256: version };
    expect(input.expectedSha256).toBe(version);
    if (action === "dialogue.audio.inspect") return { alreadyInserted };
    expect(action).toBe("dialogue.audio.insert");
    expect(await readFile(input.audioPath, "utf8")).toBe("audio");
    version += ".updated";
    return { contentSha256: version, reference: "audio-ref" };
  });
  const call = vi.fn(async (request) => {
    if (request.action === "catalog")
      return { items: [{ id: "old", title: "林岚的声音" }] };
    if (request.action === "design") return { id: "new", title: request.title };
    return Buffer.from("audio");
  });
  return {
    call,
    run: (lines, input = {}) =>
      runVoiceAction(
        {
          action: "dub",
          input: {
            chapterCardId: "one",
            expectedSha256: "original",
            lines,
            ...input
          }
        },
        workspace,
        call
      )
  };
}

describe("chapter voice dubbing", () => {
  const one = { quote: "「快走。」", characterId: "alice" };
  const two = { quote: "「等等。」", characterId: "bob" };
  const three = { quote: "「来了。」", characterId: "bob" };
  it("reuses an existing voice, creates one for the second speaker and synthesizes only speech", async () => {
    const { call, run } = fixture(one.quote + two.quote + three.quote);
    const result = await run([one, two, three], {
      speakers: [{ characterId: "bob", instruction: "声音沉稳。" }]
    });
    expect(result.results.map((item) => item.voiceId)).toEqual([
      "old",
      "new",
      "new"
    ]);
    const requests = call.mock.calls.map(([request]) => request);
    expect(requests.filter((r) => r.action === "design")).toHaveLength(1);
    expect(
      requests.filter((r) => r.action === "synthesize").map((r) => r.text)
    ).toEqual(["来了。", "等等。", "快走。"]);
  });
  it("does not call Fish Audio for attached dialogue", async () => {
    const { call, run } = fixture(one.quote, true);
    const { results } = await run([one]);
    expect(results[0].status).toBe("existing");
    expect(call).not.toHaveBeenCalled();
  });
  it("rejects stale, ambiguous and out-of-range anchors before charging", async () => {
    const { call, run } = fixture(one.quote + two.quote + one.quote);
    await expect(run([one], { expectedSha256: "stale" })).rejects.toThrow(
      "版本"
    );
    await expect(run([one])).rejects.toThrow("重复");
    await expect(
      run([two], { range: { start: 0, end: one.quote.length } })
    ).rejects.toThrow("范围");
    expect(call).not.toHaveBeenCalled();
  });
});
