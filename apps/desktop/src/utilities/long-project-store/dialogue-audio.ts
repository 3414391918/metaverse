import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join, posix } from "node:path";
import {
  LONG_WORKSPACE_INDEX_PATH,
  LONG_CHAPTER_AUDIO_MAX_BYTES,
  type LongDeleteChapterAudioInput,
  type LongReplaceChapterAudioInput,
  type LongReadChapterAudioInput,
  LongDeleteChapterAudioResultSchema,
  LongReplaceChapterAudioResultSchema,
  LongProjectManifestSchema,
  LongWorkspaceIndexSnapshotSchema,
  LongWriteDocumentInputSchema,
  longChapterImageDirectoryFromBodyPath
} from "@deepwrite/contracts";
import {
  commitProjectTransaction,
  type ProjectTransactionFileOperation,
  projectTransactionContentSha256
} from "../project-transaction";
import {
  readNoFollowFile,
  readSecureTextFile,
  secureDirectory,
  serializeJson,
  validateParentDirectories
} from "./io";
import { loadProject } from "./load-project";
import { updateChapterBodyStatus } from "./paths";
import type { LongProjectStoreContext } from "./store-context";
import {
  MANIFEST_PATH,
  MAX_DOCUMENT_BYTES,
  MAX_INDEX_BYTES,
  MAX_MANIFEST_BYTES,
  MAX_LEDGER_RECORD_BYTES
} from "./types";

interface DialogueAnchor {
  chapterCardId: string;
  expectedSha256: string;
  offset: number;
  quote: string;
  audioPath?: string;
}

const existingAudio =
  /^!audio\[\]\(audio\/([A-Za-z0-9][A-Za-z0-9._-]*\.mp3)\)/u;

function validateMp3(bytes: Buffer) {
  if (
    bytes.length < 4 ||
    !(
      bytes.toString("ascii", 0, 3) === "ID3" ||
      (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0)
    )
  ) {
    throw new Error("合成音频不是有效的 MP3 文件。");
  }
}

/** Check the exact spoken passage again inside the same transaction as its MP3. */
export async function dialogueAudio(
  ctx: LongProjectStoreContext,
  book: string,
  input: DialogueAnchor
) {
  const root = await secureDirectory(book, "小说项目目录");
  return ctx.runExclusive(root, async () => {
    const { loaded, chapter, body } = await loadChapterAudioState(
      ctx,
      root,
      input.chapterCardId
    );
    // The public read action hashes decoded text; the transaction guards the exact on-disk bytes.
    const contentSha256 = projectTransactionContentSha256(body.content);
    if (contentSha256 !== input.expectedSha256)
      throw new Error("章节正文已更新，请重新读取并定位台词。");
    const end = input.offset + input.quote.length;
    if (body.content.slice(input.offset, end) !== input.quote)
      throw new Error("当前指定位置与台词不匹配。");
    const following = body.content.slice(end);
    const attached = existingAudio.exec(following);
    const folder = posix.join(posix.dirname(chapter.body.path), "audio");
    if (attached) {
      const file = join(root, folder, attached[1]!);
      await validateParentDirectories(root, dirname(file));
      validateMp3(
        (
          await readNoFollowFile(
            file,
            LONG_CHAPTER_AUDIO_MAX_BYTES,
            "正文配音",
            root
          )
        ).bytes
      );
      return {
        alreadyInserted: true,
        reference: attached[0],
        contentSha256
      };
    }
    if (!input.audioPath) return { alreadyInserted: false, contentSha256 };
    if (!isAbsolute(input.audioPath))
      throw new Error("请使用合成音频文件的绝对路径。");
    const { bytes } = await readNoFollowFile(
      input.audioPath,
      LONG_CHAPTER_AUDIO_MAX_BYTES,
      "合成音频"
    );
    validateMp3(bytes);
    const filename = randomUUID() + ".mp3";
    const reference = `!audio[](audio/${filename})`;
    const content = body.content.slice(0, end) + reference + following;
    await commitAudioEdit(ctx, root, { loaded, chapter, body }, content, [
      {
        path: posix.join(folder, filename),
        content: bytes,
        expectedSha256: null
      }
    ]);
    return {
      alreadyInserted: false,
      reference,
      contentSha256: projectTransactionContentSha256(content)
    };
  });
}

async function loadChapterAudioState(
  ctx: LongProjectStoreContext,
  root: string,
  chapterCardId: string
) {
  const loaded = await loadProject(ctx, root);
  const chapter = loaded.index.chapters.find(
    (item) => item.chapterCardId === chapterCardId
  );
  if (!chapter || !longChapterImageDirectoryFromBodyPath(chapter.body.path))
    throw new Error("请指定小说中的有效章节。");
  const body = await readSecureTextFile(
    root,
    chapter.body.path,
    MAX_DOCUMENT_BYTES
  );
  return { loaded, chapter, body };
}

async function commitAudioEdit(
  ctx: LongProjectStoreContext,
  root: string,
  { loaded, chapter, body }: Awaited<ReturnType<typeof loadChapterAudioState>>,
  content: string,
  audioOperations: ProjectTransactionFileOperation[]
) {
  LongWriteDocumentInputSchema.shape.content.parse(content);
  const documentBytes = Buffer.from(content);
  const diskContent = body.bytes
    .subarray(0, 3)
    .equals(Buffer.from([0xef, 0xbb, 0xbf]))
    ? Buffer.concat([body.bytes.subarray(0, 3), documentBytes])
    : documentBytes;
  const timestamp = ctx.timestamp();
  chapter.body.updatedAt = timestamp;
  updateChapterBodyStatus(loaded.index, chapter.body.id, content);
  const index = serializeJson(
    LongWorkspaceIndexSnapshotSchema.parse({
      ...loaded.index,
      updatedAt: timestamp
    })
  );
  const manifest = serializeJson(
    LongProjectManifestSchema.parse({
      ...loaded.manifest,
      updatedAt: timestamp,
      workspaceIndexFile: {
        ...loaded.manifest.workspaceIndexFile,
        updatedAt: timestamp
      }
    })
  );
  if (
    diskContent.byteLength > MAX_DOCUMENT_BYTES ||
    Buffer.byteLength(index) > MAX_INDEX_BYTES ||
    Buffer.byteLength(manifest) > MAX_MANIFEST_BYTES
  )
    throw new Error("修改音频后项目文件超过大小限制。");
  await commitProjectTransaction({
    projectRoot: root,
    maxFileBytes: MAX_LEDGER_RECORD_BYTES,
    operations: [
      ...audioOperations,
      {
        path: chapter.body.path,
        content: diskContent,
        expectedSha256: body.sha256
      },
      {
        path: LONG_WORKSPACE_INDEX_PATH,
        content: index,
        expectedSha256: loaded.indexDisk.sha256
      },
      {
        path: MANIFEST_PATH,
        content: manifest,
        expectedSha256: loaded.manifestDisk.sha256
      }
    ]
  });
}

async function loadAttachedAudio(
  ctx: LongProjectStoreContext,
  root: string,
  input: LongReadChapterAudioInput
) {
  const state = await loadChapterAudioState(ctx, root, input.chapterCardId);
  if (state.loaded.book.id !== input.bookId)
    throw new Error("台词配音所属作品不一致。");
  const reference = `!audio[](audio/${input.filename})`;
  if (!state.body.content.includes(reference))
    throw new Error("当前章节中未找到该配音。");
  const folder = posix.join(posix.dirname(state.chapter.body.path), "audio");
  const relativePath = posix.join(folder, input.filename);
  const file = join(root, relativePath);
  await validateParentDirectories(root, dirname(file));
  const { bytes } = await readNoFollowFile(
    file,
    LONG_CHAPTER_AUDIO_MAX_BYTES,
    "台词配音",
    root
  );
  return {
    ...state,
    reference,
    relativePath,
    folder,
    revision: projectTransactionContentSha256(bytes)
  };
}

export async function readChapterAudio(
  ctx: LongProjectStoreContext,
  directory: string,
  input: LongReadChapterAudioInput
) {
  const root = await secureDirectory(directory, "小说项目目录");
  return ctx.runExclusive(root, async () => {
    const { revision } = await loadAttachedAudio(ctx, root, input);
    return { revision };
  });
}

async function editChapterAudio(
  ctx: LongProjectStoreContext,
  directory: string,
  input: LongDeleteChapterAudioInput,
  replacement?: Buffer
) {
  const root = await secureDirectory(directory, "小说项目目录");
  return ctx.runExclusive(root, async () => {
    const state = await loadAttachedAudio(ctx, root, input);
    if (
      state.revision !== input.expectedRevision ||
      state.body.content !== input.expectedContent ||
      !state.body.content.startsWith(state.reference, input.offset)
    )
      throw new Error("正文或配音已变化，请重新加载章节后重试。");
    const filename = replacement && randomUUID() + ".mp3";
    const marker = filename ? `!audio[](audio/${filename})` : "";
    const content =
      state.body.content.slice(0, input.offset) +
      marker +
      state.body.content.slice(input.offset + state.reference.length);
    // Directory may be case insensitive; keep the old audio for any surviving spelling.
    const fileDeleted = !content
      .toLowerCase()
      .includes(state.reference.toLowerCase());
    const audioOperations: ProjectTransactionFileOperation[] = [
      {
        path: state.relativePath,
        action: fileDeleted ? "delete" : "check",
        expectedSha256: state.revision
      }
    ];
    if (filename && replacement)
      audioOperations.push({
        path: posix.join(state.folder, filename),
        content: replacement,
        expectedSha256: null
      });
    await commitAudioEdit(ctx, root, state, content, audioOperations);
    const saved = await loadProject(ctx, root);
    const document = {
      bookId: input.bookId,
      file: saved.index.chapters.find(
        (item) => item.chapterCardId === input.chapterCardId
      )!.body,
      summary: saved.summary
    };
    const edit = {
      content,
      selectionOffset: input.offset + marker.length,
      document
    };
    return filename && replacement
      ? {
          ...edit,
          filename,
          revision: projectTransactionContentSha256(replacement)
        }
      : { ...edit, fileDeleted };
  });
}

export async function replaceChapterAudio(
  ctx: LongProjectStoreContext,
  directory: string,
  input: LongReplaceChapterAudioInput
) {
  const encoded = input.audioDataUrl.slice("data:audio/mpeg;base64,".length);
  const bytes = Buffer.from(encoded, "base64");
  if (
    bytes.length > LONG_CHAPTER_AUDIO_MAX_BYTES ||
    bytes.toString("base64") !== encoded
  )
    throw new Error("无效的 MP3 编码。");
  validateMp3(bytes);
  return LongReplaceChapterAudioResultSchema.parse(
    await editChapterAudio(ctx, directory, input, bytes)
  );
}

export async function deleteChapterAudio(
  ctx: LongProjectStoreContext,
  directory: string,
  input: LongDeleteChapterAudioInput
) {
  return LongDeleteChapterAudioResultSchema.parse(
    await editChapterAudio(ctx, directory, input)
  );
}
