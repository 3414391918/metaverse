import {
  type FolderCatalogStoreContext,
  type FolderCatalogProjectDomain,
  type FolderCatalogStoreOptions,
  type OpenFolderCatalogProjectResult,
  type CreateShortBookAtDirectoryInput,
  type CreateScriptBookAtDirectoryInput,
  type CreateFolderLibraryInput,
  type CreateFolderLibraryGroupInput,
  type UpdateFolderBookInput,
  type SaveFolderDocumentInput,
  type CreateFolderLibraryEntryInput,
  type RemoveFolderLibraryEntryInput,
  type RemoveFolderLibraryEntryResult,
  type UnregisterFolderCatalogProjectInput,
  type UnregisterFolderCatalogProjectResult,
  type DeleteFolderCatalogProjectInput,
  type DeleteFolderCatalogProjectResult
} from "./folder-catalog-store/types";
import { createStoreContext } from "./folder-catalog-store/context";
import {
  type CatalogSnapshot,
  type CatalogIndexSnapshot,
  type CatalogReadDocumentInput,
  type CatalogReadDocumentResult,
  type ReadWritingContextInput,
  type ReadWritingContextResult,
  type WriteWritingContextInput,
  type WriteWritingContextResult,
  type CatalogDraftRecovery,
  type CreateShortBookInput,
  type ShortBook,
  type CreateScriptBookInput,
  type ScriptBook,
  type MaterialLibrary,
  type SkillLibrary,
  type UpdateLibraryInput,
  type MaterialLibraryGroup,
  type SkillLibraryGroup,
  type Book,
  type MutatePlotStructureInput,
  type MutateCharacterStructureInput,
  type UpdateLibraryGroupInput,
  type SaveDocumentResult,
  type CreateDraftSectionInput,
  type CatalogDraftSection,
  type CreateDraftSectionsInput,
  type CreateDraftSectionsResult,
  type DeleteDraftSectionInput,
  type DeleteDraftSectionResult,
  type MoveDraftSectionInput,
  type MoveDraftSectionResult,
  type SaveLibraryEntryInput,
  type MaterialEntry,
  type SkillEntry,
  type ImportLibraryEntriesInput,
  type ImportLibraryEntriesResult,
  type MoveLibraryEntryInput,
  type MoveLibraryEntryResult,
  type DuplicateCatalogProjectInput,
  type DuplicateCatalogProjectResult
} from "@deepwrite/contracts";
import {
  snapshot,
  indexSnapshot,
  readDocument,
  loadDraftRecovery,
  saveDraftRecovery,
  migrateSnapshot,
  syncSnapshot,
  getProjectRevision
} from "./folder-catalog-store/snapshot";
import {
  readWritingContext,
  writeWritingContext
} from "./folder-catalog-store/writing-context-access";
import {
  createShortBook,
  createScriptBook,
  createLibrary,
  updateLibrary,
  createLibraryGroup,
  importLegacyBook,
  importLegacyLibrary,
  openCatalogProject,
  openBookProject,
  openMaterialProject,
  openSkillProject,
  updateBook,
  updateLibraryGroup,
  unregisterProject,
  deleteProject,
  removeBook
} from "./folder-catalog-store/lifecycle";
import { type ImportedLegacyBook } from "./legacy-book-import";
import { type ImportedLegacyLibrary } from "./legacy-library-import";
import { mutatePlotStructure } from "./folder-catalog-store/plot-stages";
import { mutateCharacterStructure } from "./folder-catalog-store/character-structure";
import {
  saveDocument,
  createDraftSection,
  createDraftSections,
  deleteDraftSection,
  moveDraftSection
} from "./folder-catalog-store/draft-sections";
import {
  saveLibraryEntry,
  createLibraryEntry,
  importLibraryEntries,
  moveLibraryEntry,
  removeLibraryEntry
} from "./folder-catalog-store/library-entries";
import { duplicateProject } from "./folder-catalog-store/project-copy";

export class FolderCatalogStore {
  private readonly context: FolderCatalogStoreContext;
  readonly registryPath: string;
  readonly registryBackupPath: string;
  readonly projectsRoot: string;
  readonly draftRecoveryPath: string;
  readonly defaultProjectParents: Readonly<
    Record<FolderCatalogProjectDomain, string>
  >;
  constructor(options: FolderCatalogStoreOptions) {
    this.context = createStoreContext(options);
    this.registryPath = this.context.registryPath;
    this.registryBackupPath = this.context.registryBackupPath;
    this.projectsRoot = this.context.projectsRoot;
    this.draftRecoveryPath = this.context.draftRecoveryPath;
    this.defaultProjectParents = this.context.defaultProjectParents;
  }
  snapshot(): Promise<CatalogSnapshot> {
    return snapshot(this.context);
  }
  indexSnapshot(): Promise<CatalogIndexSnapshot> {
    return indexSnapshot(this.context);
  }
  readDocument(
    rawInput: CatalogReadDocumentInput
  ): Promise<CatalogReadDocumentResult> {
    return readDocument(this.context, rawInput);
  }
  readWritingContext(
    rawInput: ReadWritingContextInput
  ): Promise<ReadWritingContextResult> {
    return readWritingContext(this.context, rawInput);
  }
  writeWritingContext(
    rawInput: WriteWritingContextInput
  ): Promise<WriteWritingContextResult> {
    return writeWritingContext(this.context, rawInput);
  }
  loadDraftRecovery(): Promise<CatalogDraftRecovery> {
    return loadDraftRecovery(this.context);
  }
  saveDraftRecovery(rawDrafts: CatalogDraftRecovery): Promise<void> {
    return saveDraftRecovery(this.context, rawDrafts);
  }
  migrateSnapshot(rawSnapshot: CatalogSnapshot): Promise<CatalogSnapshot> {
    return migrateSnapshot(this.context, rawSnapshot);
  }
  syncSnapshot(rawSnapshot: CatalogSnapshot): Promise<CatalogSnapshot> {
    return syncSnapshot(this.context, rawSnapshot);
  }
  createShortBook(
    rawInput: CreateShortBookInput,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<ShortBook>>;
  createShortBook(
    rawInput: CreateShortBookAtDirectoryInput
  ): Promise<OpenFolderCatalogProjectResult<ShortBook>>;
  createShortBook(
    rawInput: CreateShortBookInput | CreateShortBookAtDirectoryInput,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<ShortBook>> {
    return createShortBook(this.context, rawInput, parentDirectory);
  }
  createScriptBook(
    rawInput: CreateScriptBookInput,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<ScriptBook>>;
  createScriptBook(
    rawInput: CreateScriptBookAtDirectoryInput
  ): Promise<OpenFolderCatalogProjectResult<ScriptBook>>;
  createScriptBook(
    rawInput: CreateScriptBookInput | CreateScriptBookAtDirectoryInput,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<ScriptBook>> {
    return createScriptBook(this.context, rawInput, parentDirectory);
  }
  createLibrary(
    rawInput: CreateFolderLibraryInput & {
      domain: "material";
    }
  ): Promise<OpenFolderCatalogProjectResult<MaterialLibrary>>;
  createLibrary(
    rawInput: CreateFolderLibraryInput & {
      domain: "skill";
    }
  ): Promise<OpenFolderCatalogProjectResult<SkillLibrary>>;
  createLibrary(
    rawInput: CreateFolderLibraryInput
  ): Promise<OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>>;
  createLibrary(
    rawInput: CreateFolderLibraryInput
  ): Promise<OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>> {
    return createLibrary(this.context, rawInput);
  }
  updateLibrary(
    rawInput: UpdateLibraryInput
  ): Promise<MaterialLibrary | SkillLibrary> {
    return updateLibrary(this.context, rawInput);
  }
  createLibraryGroup(
    rawInput: CreateFolderLibraryGroupInput
  ): Promise<
    OpenFolderCatalogProjectResult<MaterialLibraryGroup | SkillLibraryGroup>
  > {
    return createLibraryGroup(this.context, rawInput);
  }
  importLegacyBook(
    input: ImportedLegacyBook,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<ShortBook>> {
    return importLegacyBook(this.context, input, parentDirectory);
  }
  importLegacyLibrary(
    input: Extract<
      ImportedLegacyLibrary,
      {
        domain: "material";
      }
    >,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<MaterialLibrary>>;
  importLegacyLibrary(
    input: Extract<
      ImportedLegacyLibrary,
      {
        domain: "skill";
      }
    >,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<SkillLibrary>>;
  importLegacyLibrary(
    input: ImportedLegacyLibrary,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>>;
  importLegacyLibrary(
    input: ImportedLegacyLibrary,
    parentDirectory?: string
  ): Promise<OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>> {
    return importLegacyLibrary(this.context, input, parentDirectory);
  }
  openCatalogProject(
    projectDirectory: string,
    expectedDomain?: FolderCatalogProjectDomain,
    register = true
  ): Promise<OpenFolderCatalogProjectResult> {
    return openCatalogProject(
      this.context,
      projectDirectory,
      expectedDomain,
      register
    );
  }
  openBookProject(
    projectDirectory: string,
    register = true
  ): Promise<OpenFolderCatalogProjectResult<Book>> {
    return openBookProject(this.context, projectDirectory, register);
  }
  openMaterialProject(
    projectDirectory: string,
    register = true
  ): Promise<OpenFolderCatalogProjectResult<MaterialLibrary>> {
    return openMaterialProject(this.context, projectDirectory, register);
  }
  openSkillProject(
    projectDirectory: string,
    register = true
  ): Promise<OpenFolderCatalogProjectResult<SkillLibrary>> {
    return openSkillProject(this.context, projectDirectory, register);
  }
  updateBook(rawInput: UpdateFolderBookInput): Promise<Book> {
    return updateBook(this.context, rawInput);
  }
  mutatePlotStructure(rawInput: MutatePlotStructureInput): Promise<Book> {
    return mutatePlotStructure(this.context, rawInput);
  }
  mutateCharacterStructure(
    rawInput: MutateCharacterStructureInput
  ): Promise<Book> {
    return mutateCharacterStructure(this.context, rawInput);
  }
  updateLibraryGroup(
    rawInput: UpdateLibraryGroupInput
  ): Promise<MaterialLibraryGroup | SkillLibraryGroup> {
    return updateLibraryGroup(this.context, rawInput);
  }
  saveDocument(rawInput: SaveFolderDocumentInput): Promise<SaveDocumentResult> {
    return saveDocument(this.context, rawInput);
  }
  createDraftSection(
    rawInput: CreateDraftSectionInput
  ): Promise<CatalogDraftSection> {
    return createDraftSection(this.context, rawInput);
  }
  createDraftSections(
    rawInput: CreateDraftSectionsInput
  ): Promise<CreateDraftSectionsResult> {
    return createDraftSections(this.context, rawInput);
  }
  deleteDraftSection(
    rawInput: DeleteDraftSectionInput
  ): Promise<DeleteDraftSectionResult> {
    return deleteDraftSection(this.context, rawInput);
  }
  moveDraftSection(
    rawInput: MoveDraftSectionInput
  ): Promise<MoveDraftSectionResult> {
    return moveDraftSection(this.context, rawInput);
  }
  saveLibraryEntry(
    rawInput: SaveLibraryEntryInput
  ): Promise<MaterialEntry | SkillEntry> {
    return saveLibraryEntry(this.context, rawInput);
  }
  createLibraryEntry(
    rawInput: CreateFolderLibraryEntryInput & {
      domain: "material";
    }
  ): Promise<MaterialEntry>;
  createLibraryEntry(
    rawInput: CreateFolderLibraryEntryInput & {
      domain: "skill";
    }
  ): Promise<SkillEntry>;
  createLibraryEntry(
    rawInput: CreateFolderLibraryEntryInput
  ): Promise<MaterialEntry | SkillEntry>;
  createLibraryEntry(
    rawInput: CreateFolderLibraryEntryInput
  ): Promise<MaterialEntry | SkillEntry> {
    return createLibraryEntry(this.context, rawInput);
  }
  importLibraryEntries(
    rawInput: ImportLibraryEntriesInput
  ): Promise<ImportLibraryEntriesResult> {
    return importLibraryEntries(this.context, rawInput);
  }
  moveLibraryEntry(
    rawInput: MoveLibraryEntryInput
  ): Promise<MoveLibraryEntryResult> {
    return moveLibraryEntry(this.context, rawInput);
  }
  removeLibraryEntry(
    rawInput: RemoveFolderLibraryEntryInput
  ): Promise<RemoveFolderLibraryEntryResult> {
    return removeLibraryEntry(this.context, rawInput);
  }
  unregisterProject(
    rawInput: UnregisterFolderCatalogProjectInput
  ): Promise<UnregisterFolderCatalogProjectResult> {
    return unregisterProject(this.context, rawInput);
  }
  deleteProject(
    rawInput: DeleteFolderCatalogProjectInput
  ): Promise<DeleteFolderCatalogProjectResult> {
    return deleteProject(this.context, rawInput);
  }
  duplicateProject(
    rawInput: DuplicateCatalogProjectInput
  ): Promise<DuplicateCatalogProjectResult> {
    return duplicateProject(this.context, rawInput);
  }
  removeBook(bookId: string): Promise<{
    bookId: string;
    deleted: boolean;
  }> {
    return removeBook(this.context, bookId);
  }
  getProjectRevision(
    id: string,
    domain: FolderCatalogProjectDomain
  ): Promise<number> {
    return getProjectRevision(this.context, id, domain);
  }
}

export {
  CATALOG_PROJECT_DOMAINS,
  FolderCatalogConflictError
} from "./folder-catalog-store/types";

export type {
  FolderBookProjectManifest,
  FolderCurrentBookProjectManifest,
  FolderLegacyBookProjectManifest,
  FolderMaterialProjectManifest,
  FolderSkillProjectManifest,
  FolderCatalogProjectManifest,
  FolderCatalogProjectDomain,
  FolderCatalogResource,
  OpenFolderCatalogProjectResult,
  FolderCatalogStoreOptions,
  CreateShortBookAtDirectoryInput,
  CreateScriptBookAtDirectoryInput,
  FolderCatalogLibraryDomain,
  CreateFolderLibraryInput,
  CreateFolderLibraryGroupInput,
  CreateFolderLibraryEntryInput,
  RemoveFolderLibraryEntryInput,
  RemoveFolderLibraryEntryResult,
  FolderCatalogUnregisterDomain,
  UnregisterFolderCatalogProjectInput,
  UnregisterFolderCatalogProjectResult,
  DeleteFolderCatalogProjectInput,
  DeleteFolderCatalogProjectResult,
  SaveFolderDocumentInput,
  UpdateFolderBookInput
} from "./folder-catalog-store/types";

export {
  FolderBookProjectManifestSchema,
  FolderCurrentBookProjectManifestSchema,
  FolderLegacyBookProjectManifestSchema,
  FolderMaterialProjectManifestSchema,
  FolderSkillProjectManifestSchema,
  FolderMaterialGroupProjectManifestSchema,
  FolderSkillGroupProjectManifestSchema,
  FolderCatalogProjectManifestSchema
} from "./folder-catalog-store/types";

export { assertLegacyBookMigrationSourcesUnchanged } from "./folder-catalog-store/migrations";
