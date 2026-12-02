import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
import { dialogueAudio } from "./long-project-store/dialogue-audio";
import { createLongProjectStoreContext } from "./long-project-store/store-context";
import {
  createFixture,
  describe,
  expect,
  it,
  join,
  readFile,
  readdir,
  writeFile
} from "./long-project-store.test-support";

describe("chapter dialogue audio", () => {
  it("attaches audio to the selected occurrence and refuses stale and duplicate insertions", async () => {
    const { projectStore, created } = await createFixture("chapter-dialogue");
    const chapter = created.book.workspaceIndex.chapters[0]!;
    const quote = "「来了。」";
    const content = `她说：${quote}他笑着重复：${quote}然后走开。`;
    const book = created.projectDirectory;
    const path = join(book, chapter.body.path);
    const audioPath = join(book, "sample.mp3");
    const bytes = Buffer.from("ID3 test fixture");
    await projectStore.writeDocument(book, {
      fileId: chapter.body.id,
      content
    });
    await writeFile(audioPath, bytes);
    const input = {
      chapterCardId: chapter.chapterCardId,
      expectedSha256: createHash("sha256").update(content).digest("hex"),
      quote,
      offset: content.lastIndexOf(quote)
    };
    const ctx = createLongProjectStoreContext();
    const run = (fields = {}) =>
      dialogueAudio(ctx, book, { ...input, ...fields });
    await expect(run({ offset: 0 })).rejects.toThrow("不匹配");
    await expect(run()).resolves.toMatchObject({
      alreadyInserted: false
    });
    await expect(
      run({
        expectedSha256: "0".repeat(64),
        audioPath
      })
    ).rejects.toThrow("已更新");
    const result = (await run({ audioPath })) as {
      reference: string;
      contentSha256: string;
    };
    expect(await readFile(path, "utf8")).toBe(
      content.replace("然后走开", result.reference + "然后走开")
    );
    const retry = { audioPath, expectedSha256: result.contentSha256 };
    await expect(run(retry)).resolves.toMatchObject({
      alreadyInserted: true,
      reference: result.reference
    });
    const directory = join(dirname(path), "audio");
    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    expect(await readFile(join(directory, files[0]!))).toEqual(bytes);
  });
  it("replaces only the selected audio occurrence and deletes files on their final reference", async () => {
    const { projectStore, created } = await createFixture("dialogue-edit");
    const chapter = created.book.workspaceIndex.chapters[0]!;
    const directory = created.projectDirectory;
    const audio = join(directory, dirname(chapter.body.path), "audio");
    await mkdir(audio);
    const oldFile = "original.mp3";
    const reference = `!audio[](audio/${oldFile})`;
    const content = "你好" + reference + "\n她重复：你好" + reference;
    await writeFile(join(audio, oldFile), Buffer.from("ID3 original"));
    await projectStore.writeDocument(directory, {
      fileId: chapter.body.id,
      content
    });
    const target = {
      bookId: created.book.id,
      chapterCardId: chapter.chapterCardId,
      filename: oldFile
    };
    const { revision } = await projectStore.readChapterAudio(directory, target);
    const edit = {
      ...target,
      offset: content.lastIndexOf(reference),
      expectedContent: content,
      expectedRevision: revision
    };
    await expect(
      projectStore.deleteChapterAudio(directory, {
        ...edit,
        expectedRevision: "f".repeat(64)
      })
    ).rejects.toThrow("变化");
    await expect(
      projectStore.deleteChapterAudio(directory, {
        ...edit,
        offset: edit.offset - 1
      })
    ).rejects.toThrow("变化");
    const bytes = Buffer.from("ID3 replacement");
    const replacement = await projectStore.replaceChapterAudio(directory, {
      ...edit,
      audioDataUrl: "data:audio/mpeg;base64," + bytes.toString("base64")
    });
    expect(replacement.content.slice(0, edit.offset)).toBe(
      content.slice(0, edit.offset)
    );
    expect(replacement.content.slice(edit.offset)).toBe(
      `!audio[](audio/${replacement.filename})`
    );
    expect(await readFile(join(audio, replacement.filename))).toEqual(bytes);
    expect(await readFile(join(audio, oldFile), "utf8")).toBe("ID3 original");
    await expect(
      projectStore.deleteChapterAudio(directory, edit)
    ).rejects.toThrow("变化");
    const deletion = await projectStore.deleteChapterAudio(directory, {
      ...edit,
      offset: content.indexOf(reference),
      expectedContent: replacement.content
    });
    expect(deletion.fileDeleted).toBe(true);
    expect(await readdir(audio)).toEqual([replacement.filename]);
    const removed = await projectStore.deleteChapterAudio(directory, {
      ...edit,
      filename: replacement.filename,
      expectedRevision: replacement.revision,
      offset: deletion.content.indexOf("!audio"),
      expectedContent: deletion.content
    });
    expect(removed.content).toBe("你好\n她重复：你好");
    expect(await readdir(audio)).toEqual([]);
  });
});
