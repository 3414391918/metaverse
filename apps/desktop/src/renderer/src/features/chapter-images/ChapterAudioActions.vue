<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { LongWriteDocumentResult } from "@deepwrite/contracts";
import AssetDialog from "../character-assets/CharacterAssetDialog.vue";
import type { ChapterImageContext } from "./useChapterImageActions";
import type { ChapterVisualSegment } from "./chapterVisualSegments";
import { uiMessage } from "../../ui-feedback";

const props = defineProps<{
  context?: ChapterImageContext | undefined;
  disabled: boolean;
  content: string;
  savedContent?: string | undefined;
}>();
const emit = defineEmits<{
  changed: [
    result: {
      document: LongWriteDocumentResult;
      content: string;
      selectionOffset: number;
    },
    previous: string,
    message: string
  ];
  busy: [busy: boolean];
}>();
interface Selected {
  bookId: string;
  chapterCardId: string;
  filename: string;
  offset: number;
  expectedContent: string;
}
const menu = shallowRef<(Selected & { x: number; y: number }) | null>(null);
const panel = ref<HTMLElement | null>(null);
const dialog = shallowRef<(Selected & { mode: "replace" | "delete" }) | null>(
  null
);
const revision = ref("");
const busy = ref(false);
const file = shallowRef<File>();
const preview = ref("");
function clearFile() {
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = "";
  file.value = undefined;
}
function close() {
  menu.value = null;
  dialog.value = null;
  revision.value = "";
  clearFile();
}
watch(() => [props.context?.bookId, props.context?.chapterCardId], close);
onBeforeUnmount(clearFile);
async function open(event: MouseEvent, segment: ChapterVisualSegment) {
  if (!props.context || props.disabled || segment.kind !== "audio") return;
  const filename = /^audio\/([A-Za-z0-9][A-Za-z0-9._-]*\.mp3)$/iu.exec(
    segment.imageSource ?? ""
  )?.[1];
  if (!filename) return;
  menu.value = {
    ...props.context,
    filename,
    offset: segment.start,
    expectedContent: props.content,
    x: Math.max(8, Math.min(event.clientX, window.innerWidth - 170)),
    y: Math.max(8, Math.min(event.clientY, window.innerHeight - 98))
  };
  await nextTick();
  panel.value?.querySelector<HTMLButtonElement>("button")?.focus();
}
function api() {
  if (!window.deepwrite?.long) throw new Error("桌面音频服务不可用。");
  return window.deepwrite.long;
}
async function begin(mode: "replace" | "delete") {
  const selected = menu.value;
  close();
  if (!selected || props.disabled) return;
  if (
    props.content !== props.savedContent ||
    props.content !== selected.expectedContent
  ) {
    uiMessage.error("请先保存当前正文，再操作音频。");
    return;
  }
  const current = { ...selected, mode };
  dialog.value = current;
  try {
    const snapshot = await api().readChapterAudio({
      bookId: selected.bookId,
      chapterCardId: selected.chapterCardId,
      filename: selected.filename
    });
    if (dialog.value === current) revision.value = snapshot.revision;
  } catch (error) {
    if (dialog.value !== current) return;
    close();
    uiMessage.error(error instanceof Error ? error.message : "读取音频失败。");
  }
}
function selectFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const candidate = input.files?.[0];
  input.value = "";
  if (!candidate) return;
  clearFile();
  if (
    !/\.mp3$/iu.test(candidate.name) ||
    !candidate.size ||
    candidate.size > 32 * 1024 * 1024
  ) {
    uiMessage.error("请选择不超过 32 MB 的 MP3 音频。");
    return;
  }
  file.value = candidate;
  preview.value = URL.createObjectURL(candidate);
}
function asMp3DataUrl(selected: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("音频文件读取失败。"));
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("音频文件读取失败。"));
    reader.readAsDataURL(new Blob([selected], { type: "audio/mpeg" }));
  });
}
async function confirm() {
  const selected = dialog.value;
  if (!selected || !revision.value || busy.value || props.disabled) return;
  if (
    selected.expectedContent !== props.savedContent ||
    selected.expectedContent !== props.content
  ) {
    close();
    uiMessage.error("正文已更新，请重新选择音频。");
    return;
  }
  const input = {
    bookId: selected.bookId,
    chapterCardId: selected.chapterCardId,
    filename: selected.filename,
    offset: selected.offset,
    expectedContent: selected.expectedContent,
    expectedRevision: revision.value
  };
  const replacement = file.value;
  if (selected.mode === "replace" && !replacement) return;
  busy.value = true;
  emit("busy", true);
  try {
    const result =
      selected.mode === "replace" && replacement
        ? await api().replaceChapterAudio({
            ...input,
            audioDataUrl: await asMp3DataUrl(replacement)
          })
        : await api().deleteChapterAudio(input);
    emit(
      "changed",
      result,
      selected.expectedContent,
      selected.mode === "replace" ? "音频已替换并保存" : "音频已删除并保存"
    );
    close();
  } catch (error) {
    uiMessage.error(error instanceof Error ? error.message : "音频操作失败。");
  } finally {
    busy.value = false;
    emit("busy", false);
  }
}
defineExpose({ open });
</script>

<template>
  <Teleport to="body">
    <div
      v-if="menu"
      class="chapter-image-menu-dismiss"
      @mousedown.self="close"
      @contextmenu.prevent="close"
      @keydown.esc.stop="close"
    >
      <div
        ref="panel"
        class="chapter-image-menu"
        role="menu"
        aria-label="正文音频操作"
        :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
      >
        <button type="button" role="menuitem" @click="begin('replace')">
          替换音频
        </button>
        <button type="button" role="menuitem" @click="begin('delete')">
          删除音频
        </button>
      </div>
    </div>
  </Teleport>
  <AssetDialog
    v-if="dialog"
    :title="dialog.mode === 'replace' ? '替换音频' : '删除音频'"
    :busy="busy"
    @close="!busy && close()"
  >
    <div v-if="dialog.mode === 'replace'" class="chapter-image-replacement">
      <label
        >选择 MP3 音频（最多 32 MB）<input
          type="file"
          accept="audio/mpeg,.mp3"
          :disabled="busy"
          @change="selectFile"
      /></label>
      <audio v-if="preview" :src="preview" controls aria-label="试听替换音频" />
    </div>
    <p v-else>删除这处台词的音频？没有其他引用时，音频文件也会删除。</p>
    <template #actions>
      <button type="button" :disabled="busy" @click="close">取消</button>
      <button
        type="button"
        class="chapter-image-confirm"
        :disabled="!revision || busy || (dialog.mode === 'replace' && !file)"
        @click="confirm"
      >
        {{
          busy
            ? "正在保存…"
            : dialog.mode === "replace"
              ? "确认替换"
              : "确认删除"
        }}
      </button>
    </template>
  </AssetDialog>
</template>

<style scoped src="./chapter-image-actions.css" />
<style scoped>
label {
  display: grid;
  gap: 8px;
}
p {
  margin: 0;
}
</style>
