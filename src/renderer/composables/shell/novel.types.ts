import { useLongLedgerCommitDeletionCoordinator } from "../../composables/useLongLedgerCommitDeletionCoordinator";
import {
  useLongWorkspaceSessionCoordinator,
  type LongWorkspaceEditorPort
} from "../../composables/useLongWorkspaceSessionCoordinator";
export interface NovelRuntime {
  activeLongRoot: import("vue").ComputedRef<
    import("../../types/longWorkspace").LongWorkspaceSelection["root"]
  >;
  longEditorLocked: import("vue").ComputedRef<boolean>;
  longEditorLockedReason: string;
  longWorkspaceEditor: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["editor"];
  loadLongBookList: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["loadBookList"];
  saveActiveLongEditorChanges: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["saveActiveEditorChanges"];
  saveActiveLongEditorBeforeLeaving: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["saveActiveEditorBeforeLeaving"];
  openLongBook: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["openBook"];
  refreshActiveLongWorkspace: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["refreshActiveWorkspace"];
  selectLongWorkspaceFile: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["selectWorkspaceFile"];
  selectLongCharacterTab: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["selectCharacterTab"];
  selectLongPlotPointTab: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["selectPlotPointTab"];
  selectLongChapterCardTab: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["selectChapterCardTab"];
  handleLongFileContextChange: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["handleFileContextChange"];
  handleLongDocumentSaved: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["handleDocumentSaved"];
  retryActiveLongWorkspaceRefresh: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["retryActiveRefresh"];
  refreshLongWorkspaceOnWindowFocus: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["refreshOnWindowFocus"];
  invalidateLongWorkspaceRefresh: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["invalidateRefresh"];
  deactivateActiveLongBook: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["deactivateActiveBook"];
  clearActiveLongBook: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["clearActiveBook"];
  activateOpenedLongBook: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["activateOpenedBook"];
  disposeLongWorkspaceSession: ReturnType<
    typeof useLongWorkspaceSessionCoordinator
  >["dispose"];
  requestDeleteLongLedgerCommit: ReturnType<
    typeof useLongLedgerCommitDeletionCoordinator
  >["request"];
  closeDeleteLongLedgerCommit: ReturnType<
    typeof useLongLedgerCommitDeletionCoordinator
  >["close"];
  confirmDeleteLongLedgerCommit: ReturnType<
    typeof useLongLedgerCommitDeletionCoordinator
  >["confirm"];
  updateLongWorkspaceEditorPort: (port: LongWorkspaceEditorPort | null) => void;
}
