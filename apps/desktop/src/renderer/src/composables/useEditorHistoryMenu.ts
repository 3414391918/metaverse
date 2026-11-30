import { onBeforeUnmount, watch } from "vue";
import {
  registerTextMenuExtension,
  type TextMenuHistory
} from "./nativeTextContextMenu";

export function useEditorHistoryMenu(options: {
  history: TextMenuHistory;
  source():
    { resourceId: string; documentId: string; content: string } | undefined;
}) {
  let release: (() => void) | undefined;
  function closeSelectionAction() {
    release?.();
    release = undefined;
  }
  watch(options.source, closeSelectionAction);
  onBeforeUnmount(closeSelectionAction);
  function handleEditorContextMenu(event: MouseEvent) {
    closeSelectionAction();
    const source = options.source();
    if (!source || !(event.currentTarget instanceof HTMLTextAreaElement))
      return;
    release = registerTextMenuExtension(event, {
      history: options.history,
      valid() {
        const current = options.source();
        return (
          current?.documentId === source.documentId &&
          current.resourceId === source.resourceId &&
          current.content === source.content
        );
      }
    });
  }
  return { handleEditorContextMenu, closeSelectionAction };
}
