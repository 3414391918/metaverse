---
name: virtual-world-voice-design
description: 为指定小说章节或选段中的人物台词配音，按角色复用或创建音色，把每段音频放到对应台词之后。
---

# 声音设计

用户指定书、章节，或其中的一段文字。交付物是已写入正文、能够播放的台词音频。使用本工具目录中的 Node.js 24+ CLI，由正在运行的元宇宙桌面应用调用 Fish Audio。用户只需在应用设置中保存一次 Fish Audio 密钥。不要向用户索要密钥或录音。

## 确定范围与说话人

1. 确认用户指定的小说绝对目录。用本工具的 `context` 获取章节、卷和人物编号；同名书籍、章节或选段有歧义时先询问。传入章卡编号再次调用 `context` 读取已保存的正文及版本 `sha256`。篇幅过长可用 `range` 分页。范围从零开始，按 JavaScript 字符串的 UTF-16 位置计算，包含 start、不含 end。
2. 逐句阅读选段及必要的上下文。区分对话、旁白、内心活动与引用文字；仅处理用户范围内实际说出的台词。依据发言提示、前后对话、人物关系判断说话人。同一句话出现多次时记录用户指定的那一次的位置。不能分辨说话人时请用户指明，不能用默认声线代替。选段外的文字只用于判断。没有台词则告知用户，无需调用语音服务。
3. 使用 `catalog` 检查**声音管理**中已有的音色。对照角色名、别名和音色标题，确认后填入 `voiceId`。同名有多个候选需要分辨；不确定时询问用户。前次由本工具创建的音色带书籍和人物的稳定标识，工具可以自动匹配；改名仍可复用。
4. 只为没有对应音色的人物设计新声线。用[创作工具](../creation/workspace.md)在同一本书中调用 `character.read` 获取其人物档案，按需要补读当前状态和人物关系。写出简短可听辨的音色说明（年龄感、音高、气息、口音、语速、说话习惯），结合用户特别要求和原文。不要把当前一句的临时情绪固定成角色永久声线。确无档案的次要人物可使用原文明确的角色称呼，依据已有的剧情描写设计；线索不足时先问用户。工具会用说明设计样本，自动保存为私有声音，随后本角色的台词都用同一音色。

## 合成并插入台词

调用方式：

```sh
node /工作目录/tools/voice-design/cli.mjs --book /小说绝对目录 --input /请求.json
```

也可用 `--input -` 从 stdin 读取 JSON。操作如下：

- `{"action":"schema"}` 查看各操作输入；`{"action":"catalog"}` 列出当前账号的声音。这两项无须 `--book`。
- `{"action":"context","input":{}}` 列出本书的章卡及人物。`{"action":"context","input":{"chapterCardId":"章卡编号","range":{"start":0,"end":100}}}` 读取该范围，省略 range 则读取整章。
- `dub` 一次提交同一章节内的台词。将 `context` 返回的完整正文哈希传入；用户指定选段时，提交同一个 `range`。每条 quote 必须逐字复制正文原文，一条只含一个人物连续说出的话，保留紧邻的引号和标点，不带“他说”、动作或旁白。重复台词须给出在完整正文中的 offset，可以用 context 的 start 加选段内 JS 字符串位置计算。正文中的 emoji 等字符可能占两个位置。

```json
{
  "action": "dub",
  "input": {
    "chapterCardId": "章卡编号",
    "expectedSha256": "从 context 返回的 sha256 原样复制",
    "range": { "start": 80, "end": 320 },
    "speakers": [
      { "characterId": "人物甲编号", "voiceId": "catalog 中已确认的声音 ID" },
      { "characterId": "人物乙编号", "instruction": "年轻女子，声音清亮偏低，语速平缓，吐字轻，收尾干净。" }
    ],
    "lines": [
      { "characterId": "人物甲编号", "quote": "「回去吧。」" },
      { "characterId": "人物乙编号", "quote": "「我还想再等一会儿。」" }
    ]
  }
}
```

如果角色没有独立档案，可在 speakers 中填 `{"characterId":"role:城西守门人","roleName":"城西守门人","instruction":"根据原文写出的设计说明"}`，对应 lines 使用同一编号。有档案的角色始终用其稳定人物编号。

工具先核对版本、范围和原文，再逐句合成，把 MP3 紧接在原文对应台词之后。同一位置已经有可用音频时自动跳过。正文变更或处理中断时，重新读取最新正文和版本，重新定位剩余台词后继续。不要盲目重发旧请求。已在声音管理创建的音色可以继续使用。

向用户报告处理了哪本书、哪一章或哪个选段、写入了多少条音频，以及跳过或待确认的台词。以返回的 `results` 和实际正文为准。

Fish Audio 接口说明：[声音设计](https://docs.fish.audio/features/voice-design)、[创建私有音色](https://docs.fish.audio/api-reference/endpoint/model/create-model)、[台词合成](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech)。
