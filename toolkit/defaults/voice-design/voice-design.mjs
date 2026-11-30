import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const schema = {
  context: {
    chapterCardId: "可选；省略时列出章节",
    range: "可选，正文 UTF-16 的 {start,end}，左闭右开"
  },
  catalog: {},
  dub: {
    chapterCardId: "章卡 ID",
    expectedSha256: "context 返回的完整正文版本",
    range: "可选，仅处理 {start,end} 内原文",
    lines: [
      {
        quote: "完整的单句原文，可含引号",
        offset: "重复台词必填，其他情况可省略",
        characterId: "人物 ID"
      }
    ],
    speakers: [
      {
        characterId: "人物 ID",
        voiceId: "已有音色 ID（可选）",
        roleName:
          "无独立档案时填写原文中能确定的称呼，并使用 role:称呼 作为 characterId",
        instruction: "缺少音色时，按人物设定撰写的设计说明"
      }
    ]
  }
};

async function bridge(payload) {
  const env = process.env;
  let url = env.METAVERSE_VOICE_BRIDGE_URL;
  let token = env.METAVERSE_VOICE_BRIDGE_TOKEN;
  if (!url && !token) {
    try {
      ({ url, token } = JSON.parse(
        await readFile(
          new URL("../../.metaverse/voice-bridge.json", import.meta.url),
          "utf8"
        )
      ));
    } catch {
      throw new Error("请打开元宇宙应用并选中本工具所在的工作目录，然后重试。");
    }
  }
  if (
    typeof url !== "string" ||
    !/^http:\/\/127\.0\.0\.1:\d+\/voice$/.test(url) ||
    typeof token !== "string" ||
    !token
  )
    throw new Error("本机声音服务配置无效，请重新打开应用。");
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new Error("无法连接元宇宙声音服务，请确认桌面应用正在运行。");
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(
      typeof detail.error === "string"
        ? detail.error
        : `声音服务失败（HTTP ${response.status}）`
    );
  }
  if (payload.action !== "synthesize") return response.json();
  if (!response.headers.get("content-type")?.startsWith("audio/mpeg"))
    throw new Error("声音服务未返回 MP3 音频。");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) throw new Error("台词音频为空。");
  return bytes;
}

function selectRange(content, range = { start: 0, end: content.length }) {
  if (
    !Number.isSafeInteger(range?.start) ||
    !Number.isSafeInteger(range?.end) ||
    range.start < 0 ||
    range.end < range.start ||
    range.end > content.length
  )
    throw new Error("选段范围不在正文之内。");
  return range;
}

function locate(content, range, line) {
  const { quote } = line;
  if (typeof quote !== "string" || !quote.trim())
    throw new Error("台词原文不能为空。");
  let offset = line.offset;
  if (offset === undefined) {
    const segment = content.slice(range.start, range.end);
    const first = segment.indexOf(quote);
    if (first < 0) throw new Error("在指定范围内未找到台词。");
    if (segment.indexOf(quote, first + 1) >= 0)
      throw new Error("范围内有重复台词，请根据 context 填写准确的 offset。");
    offset = range.start + first;
  }
  if (
    !Number.isSafeInteger(offset) ||
    offset < range.start ||
    offset + quote.length > range.end ||
    !content.startsWith(quote, offset)
  )
    throw new Error("台词与指定位置的正文原文不符。");
  const pairs = {
    "「": "」",
    "『": "』",
    "“": "”",
    "‘": "’",
    '"': '"',
    "'": "'"
  };
  let text = quote.trim();
  if (pairs[text[0]] === text.at(-1)) text = text.slice(1, -1).trim();
  if (!text || /[\r\n]/.test(text))
    throw new Error("每条台词须为非空的单段原文。");
  return { offset, quote, text, characterId: line.characterId };
}

function resolveSpeaker(bookId, character, specification, items) {
  // A stable suffix distinguishes namesakes across books and survives character renames.
  const id = createHash("sha256")
    .update(JSON.stringify([bookId, character.id]))
    .digest("hex")
    .slice(0, 16);
  const suffix = `〔${id}〕`;
  const title = character.name.slice(0, 90) + suffix;
  const explicit = specification?.voiceId;
  if (explicit !== undefined) {
    const voice = items.find((item) => item.id === explicit);
    if (!voice)
      throw new Error(`${character.name} 的指定音色已不在声音管理中。`);
    return { voice };
  }
  let matches = items.filter((item) => item.title.endsWith(suffix));
  if (!matches.length) {
    const names = [character.name, ...(character.aliases || [])].flatMap(
      (name) => [name, name + "的声音"]
    );
    matches = items.filter((item) => names.includes(item.title));
  }
  if (matches.length > 1)
    throw new Error(
      `${character.name} 对应多个音色，请在 speakers 中指定 voiceId。`
    );
  if (matches.length) return { voice: matches[0] };
  const instruction = specification?.instruction?.trim();
  if (!instruction || instruction.length > 2000)
    throw new Error(
      `${character.name} 没有已匹配的音色，请选择已有 voiceId，或读取人物档案后提供 1～2000 字的设计说明。`
    );
  return { title, instruction };
}

export async function runVoiceAction(request, workspace, call = bridge) {
  const { action, input = {} } = request;
  if (action === "schema") return { schema };
  if (action === "catalog") return call({ action });
  if (!["context", "dub"].includes(action))
    throw new Error("未知操作，请先读取 schema。");
  const { workspaceIndex: index } = await workspace("index");
  const characters = index.characters.map(({ id, name, aliases }) => ({
    id,
    name,
    aliases
  }));
  if (action === "context" && !input.chapterCardId) {
    return {
      bookId: index.bookId,
      chapters: index.plot.chapterCards.map(
        ({ id, title, narrativeOrder, volumeId }) => ({
          id,
          title,
          narrativeOrder,
          volumeId
        })
      ),
      characters
    };
  }
  const chapter = index.chapters.find(
    (item) => item.chapterCardId === input.chapterCardId
  );
  if (!chapter) throw new Error("在指定书籍中找不到这章正文。");
  const { content, sha256 } = await workspace("read", {
    fileId: chapter.body.id,
    full: true
  });
  const range = selectRange(content, input.range);
  if (action === "context")
    return {
      bookId: index.bookId,
      chapterCardId: chapter.chapterCardId,
      sha256,
      range,
      content: content.slice(range.start, range.end),
      characters
    };
  if (input.expectedSha256 !== sha256)
    throw new Error(
      "正文版本不符。请重新读取目标段落、核对台词和位置后再提交。"
    );
  if (!Array.isArray(input.lines) || !input.lines.length)
    throw new Error("请提交指定范围内的台词。");
  const lines = input.lines
    .map((line) => locate(content, range, line))
    .sort((a, b) => b.offset - a.offset);
  const selections = new Map();
  for (const speaker of input.speakers ?? []) {
    if (selections.has(speaker.characterId))
      throw new Error("同一人物重复指定了音色。");
    if (speaker.roleName !== undefined) {
      const name = speaker.roleName?.trim();
      if (!name || name.length > 120 || speaker.characterId !== "role:" + name)
        throw new Error("无档案角色须使用 role:称呼 作为人物编号。");
      if (characters.some((c) => c.name === name || c.aliases?.includes(name)))
        throw new Error("这位角色已有档案，请使用现有人物 ID。");
      characters.push({ id: speaker.characterId, name, aliases: [] });
    }
    selections.set(speaker.characterId, speaker);
  }
  let nextOffset = range.end;
  for (const line of lines) {
    if (!characters.some((character) => character.id === line.characterId))
      throw new Error("说话人不属于这本书的人物档案。");
    if (line.offset + line.quote.length > nextOffset)
      throw new Error("台词位置有重叠。");
    nextOffset = line.offset;
  }
  // Check every anchor before designing or synthesizing anything.
  const results = [],
    pending = [];
  let currentHash = sha256;
  for (const line of lines) {
    const anchor = {
      chapterCardId: chapter.chapterCardId,
      quote: line.quote,
      offset: line.offset
    };
    const state = await workspace("dialogue.audio.inspect", {
      ...anchor,
      expectedSha256: currentHash
    });
    if (state.alreadyInserted)
      results.push({
        offset: line.offset,
        characterId: line.characterId,
        reference: state.reference,
        status: "existing"
      });
    else pending.push({ line, anchor });
  }
  if (pending.length) {
    const { items } = await call({ action: "catalog" });
    const plans = new Map();
    for (const id of new Set(pending.map(({ line }) => line.characterId))) {
      plans.set(
        id,
        resolveSpeaker(
          index.bookId,
          characters.find((c) => c.id === id),
          selections.get(id),
          items
        )
      );
    }
    const temp = await mkdtemp(join(tmpdir(), "metaverse-dialogue-"));
    try {
      for (const { line, anchor } of pending) {
        const plan = plans.get(line.characterId);
        if (!plan.voice)
          plan.voice = await call({
            action: "design",
            title: plan.title,
            instruction: plan.instruction
          });
        const bytes = await call({
          action: "synthesize",
          voiceId: plan.voice.id,
          text: line.text
        });
        const audioPath = join(temp, "line.mp3");
        await writeFile(audioPath, bytes, { mode: 0o600 });
        const saved = await workspace("dialogue.audio.insert", {
          ...anchor,
          expectedSha256: currentHash,
          audioPath
        });
        currentHash = saved.contentSha256;
        results.push({
          offset: line.offset,
          characterId: line.characterId,
          voiceId: plan.voice.id,
          reference: saved.reference,
          status: saved.alreadyInserted ? "existing" : "inserted"
        });
      }
    } catch (error) {
      throw new Error(
        `本次已插入 ${results.filter((r) => r.status === "inserted").length} 段。请从最新正文继续，已配音位置会跳过。\n${error.message}`,
        { cause: error }
      );
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }
  return {
    chapterCardId: chapter.chapterCardId,
    contentSha256: currentHash,
    results: results.sort((a, b) => a.offset - b.offset)
  };
}
