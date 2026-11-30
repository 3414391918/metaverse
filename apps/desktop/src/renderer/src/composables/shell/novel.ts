import type { ShellRuntimePorts } from "./runtimePorts";
import type { NovelRuntime } from "./novel.types";
import { deferShellAction } from "./deferShellAction";
import { useLongLedgerCommitDeletionCoordinator } from "../../composables/useLongLedgerCommitDeletionCoordinator";
import { computed } from "vue";
import {
  useLongWorkspaceSessionCoordinator,
  type LongWorkspaceEditorPort
} from "../../composables/useLongWorkspaceSessionCoordinator";
import { uiMessage } from "../../ui-feedback";
import { resolveLongWorkspaceApi } from "../../types/longWorkspace";

/** novel assembly for the novel and library workspace. */
export function useShellNovel(ports: ShellRuntimePorts): NovelRuntime {
  const activeLongRoot = computed(
    () => ports.state.activeLongSelection.value?.root ?? "worldbuilding"
  );
  const longEditorLocked = computed(() =>
    Boolean(ports.state.activeLongWorkspaceRefreshStatus.value?.pending)
  );
  const longEditorLockedReason = "正在同步小说工作区，编辑暂时锁定";

  const {
    editor: longWorkspaceEditor,
    loadBookList: loadLongBookList,
    saveActiveEditorChanges: saveActiveLongEditorChanges,
    saveActiveEditorBeforeLeaving: saveActiveLongEditorBeforeLeaving,
    openBook: openLongBook,
    refreshActiveWorkspace: refreshActiveLongWorkspace,
    selectWorkspaceFile: selectLongWorkspaceFile,
    selectCharacterTab: selectLongCharacterTab,
    selectPlotPointTab: selectLongPlotPointTab,
    selectChapterCardTab: selectLongChapterCardTab,
    handleFileContextChange: handleLongFileContextChange,
    handleDocumentSaved: handleLongDocumentSaved,
    retryActiveRefresh: retryActiveLongWorkspaceRefresh,
    refreshOnWindowFocus: refreshLongWorkspaceOnWindowFocus,
    invalidateRefresh: invalidateLongWorkspaceRefresh,
    deactivateActiveBook: deactivateActiveLongBook,
    clearActiveBook: clearActiveLongBook,
    activateOpenedBook: activateOpenedLongBook,
    dispose: disposeLongWorkspaceSession
  } = useLongWorkspaceSessionCoordinator({
    store: ports.state.longWorkspaceStore,
    state: {
      longBooks: ports.state.longBooks,
      activeBookId: ports.state.activeLongBookId,
      activeBookSummary: ports.state.activeLongBookSummary,
      workspaceIndex: ports.state.activeLongWorkspaceIndex,
      selection: ports.state.activeLongSelection,
      fileContext: ports.state.activeLongFileContext,
      refreshStatus: ports.state.longWorkspaceRefreshStatus,
      activeRefreshStatus: ports.state.activeLongWorkspaceRefreshStatus
    },
    api: resolveLongWorkspaceApi,
    isWorkspaceActive: () => ports.features.isLongWorkspaceActive.value,
    synchronizeSelectedResourceForLayout: deferShellAction(
      () => ports.tree.synchronizeSelectedLongResourceForLayout
    ),
    async selectFallbackAfterClear() {
      const fallback = ports.tree.resourceTreeSections.value
        .find(({ id }) => id === "creation")
        ?.nodes.find((node) => !node.longBookId);
      if (fallback) {
        await ports.resources.selectResource(fallback);
      } else {
        ports.state.selectedResourceId.value = "";
      }
    },
    notifications: uiMessage,
    scheduler: {
      setTimeout: (task, delayMs) => window.setTimeout(task, delayMs),
      clearTimeout: (handle) => window.clearTimeout(handle)
    }
  });

  const {
    request: requestDeleteLongLedgerCommit,
    close: closeDeleteLongLedgerCommit,
    confirm: confirmDeleteLongLedgerCommit
  } = useLongLedgerCommitDeletionCoordinator({
    api: resolveLongWorkspaceApi,
    activeBookId: ports.state.activeLongBookId,
    workspaceIndex: ports.state.activeLongWorkspaceIndex,
    target: ports.state.longLedgerCommitDelete,
    pending: ports.state.longBookActionPending,
    saveActiveEditorChanges: saveActiveLongEditorChanges,
    refreshActiveWorkspace: refreshActiveLongWorkspace,
    notifications: uiMessage
  });

  function updateLongWorkspaceEditorPort(
    port: LongWorkspaceEditorPort | null
  ): void {
    longWorkspaceEditor.value = port;
  }
  return {
    activeLongRoot,
    longEditorLocked,
    longEditorLockedReason,
    longWorkspaceEditor,
    loadLongBookList,
    saveActiveLongEditorChanges,
    saveActiveLongEditorBeforeLeaving,
    openLongBook,
    refreshActiveLongWorkspace,
    selectLongWorkspaceFile,
    selectLongCharacterTab,
    selectLongPlotPointTab,
    selectLongChapterCardTab,
    handleLongFileContextChange,
    handleLongDocumentSaved,
    retryActiveLongWorkspaceRefresh,
    refreshLongWorkspaceOnWindowFocus,
    invalidateLongWorkspaceRefresh,
    deactivateActiveLongBook,
    clearActiveLongBook,
    activateOpenedLongBook,
    disposeLongWorkspaceSession,
    requestDeleteLongLedgerCommit,
    closeDeleteLongLedgerCommit,
    confirmDeleteLongLedgerCommit,
    updateLongWorkspaceEditorPort
  };
}
