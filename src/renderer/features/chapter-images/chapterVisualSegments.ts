export interface ChapterVisualSegment {
  kind: "text" | "image" | "video" | "audio";
  start: number;
  end: number;
  source: string;
  url?: string;
  imageSource?: string;
  alt?: string;
}

export interface ChapterVisualSelection {
  start: number;
  end: number;
}

export interface ChapterVisualInput {
  content: string;
  selectionBefore: ChapterVisualSelection;
  selectionAfter: ChapterVisualSelection;
  inputType: string;
  timestamp: number;
}

export function splitChapterVisualSegments(
  content: string,
  resolveImageUrl: (source: string) => string | undefined
): ChapterVisualSegment[] {
  const segments: ChapterVisualSegment[] = [];
  const expression =
    /!video\[\]\((videos\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:mp4|webm))\)|!audio\[\]\((audio\/[A-Za-z0-9][A-Za-z0-9._-]*\.mp3)\)|!\[([^\]\n]*)\]\(([^)\n]+)\)/gi;
  let cursor = 0;
  for (const match of content.matchAll(expression)) {
    const start = match.index;
    const videoSource = match[1];
    const audioSource = match[2];
    const source = audioSource ?? videoSource ?? match[4] ?? "";
    const url = resolveImageUrl(source);
    if (!url) continue;
    segments.push({
      kind: "text",
      start: cursor,
      end: start,
      source: content.slice(cursor, start)
    });
    const end = start + match[0].length;
    segments.push({
      kind: audioSource ? "audio" : videoSource ? "video" : "image",
      start,
      end,
      source: match[0],
      url,
      imageSource: source,
      alt: match[3] ?? ""
    });
    cursor = end;
  }
  segments.push({
    kind: "text",
    start: cursor,
    end: content.length,
    source: content.slice(cursor)
  });
  return segments;
}

export function replaceChapterVisualText(
  content: string,
  segment: ChapterVisualSegment,
  replacement: string
): string {
  if (
    segment.kind !== "text" ||
    content.slice(segment.start, segment.end) !== segment.source
  )
    throw new Error("章节正文已变化，请重新定位编辑位置。");
  return (
    content.slice(0, segment.start) + replacement + content.slice(segment.end)
  );
}
