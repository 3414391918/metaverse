import { useLazyApprovalNavigationCoordinator } from "../../composables/useLazyApprovalNavigationCoordinator";
import { useWorkspaceResourceCoordinator } from "../../composables/useWorkspaceResourceCoordinator";
import type {
  EditorDraftState,
  WorkspaceDocument
} from "../../types/workspace";
import type { ApprovalNavigationTarget } from "../../utils/approvalNavigation";
export interface ResourcesRuntime {
  activeRightPanePreferenceKey: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["activeRightPanePreferenceKey"];
  disposeWorkspaceResources: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["dispose"];
  ensureCatalogDocumentLoaded: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["ensureCatalogDocumentLoaded"];
  ensureCatalogDocumentsLoaded: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["ensureCatalogDocumentsLoaded"];
  findResourceNodeIn: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["findResourceNodeIn"];
  liveWorkspaceDocuments: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["liveWorkspaceDocuments"];
  resourceNode: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["resourceNode"];
  selectResource: ReturnType<
    typeof useWorkspaceResourceCoordinator
  >["selectResource"];
  writingEditorViewModel: import("vue").ComputedRef<{
    document: Readonly<WorkspaceDocument>;
    resourceId: string;
    draftState: EditorDraftState | undefined;
    locked: boolean;
    lockedLabel: string | undefined;
    saving: boolean;
    manualSaving: boolean;
    autoSaveEnabled: boolean;
    defaultViewMode: "edit" | "preview";
    entrySearchItems: import("../../types/editorEntrySearch").EditorEntrySearchSource[];
  }>;
  navigateToApprovalTarget: (
    target: ApprovalNavigationTarget
  ) => Promise<boolean>;
  selectEditorEntrySearchResult: (documentId: string) => Promise<void>;
  prepareEditorEntrySearch: () => Promise<void>;
  selectLongEntrySearchResult: (fileId: string) => Promise<void>;
  disposeLazyApprovalNavigationCoordinator: ReturnType<
    typeof useLazyApprovalNavigationCoordinator
  >["dispose"];
}
