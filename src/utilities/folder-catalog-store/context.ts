import {
  type FolderCatalogStoreOptions,
  type FolderCatalogStoreContext,
  REGISTRY_FILE,
  REGISTRY_BACKUP_FILE,
  DRAFT_RECOVERY_FILE,
  DEFAULT_MAX_MANIFEST_BYTES,
  DEFAULT_MAX_MARKDOWN_BYTES,
  DEFAULT_MAX_PROJECT_CONTENT_BYTES,
  DEFAULT_MAX_SNAPSHOT_CONTENT_BYTES,
  DEFAULT_MAX_DRAFT_RECOVERY_BYTES
} from "./types";
import { join } from "node:path";
import { CatalogSnapshotSchema } from "@deepwrite/contracts";

export function positiveByteLimit(
  value: number | undefined,
  fallback: number,
  label: string
): number {
  const limit = value ?? fallback;
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new Error(`${label} byte limit must be a positive safe integer.`);
  }
  return limit;
}

export function createStoreContext(
  options: FolderCatalogStoreOptions
): FolderCatalogStoreContext {
  const userDataPath = options.userDataPath.trim();
  if (!userDataPath) {
    throw new Error("FolderCatalogStore requires a user data path.");
  }
  const registryPath = join(userDataPath, REGISTRY_FILE);
  const registryBackupPath = join(userDataPath, REGISTRY_BACKUP_FILE);
  const draftRecoveryPath = join(userDataPath, DRAFT_RECOVERY_FILE);
  const projectsRoot =
    options.projectRoot ?? join(userDataPath, "catalog-projects");
  const defaultProjectParents = {
    book: join(projectsRoot, "books"),
    "material-library": join(projectsRoot, "materials"),
    "material-group": join(projectsRoot, "material-groups"),
    "skill-library": join(projectsRoot, "skills"),
    "skill-group": join(projectsRoot, "skill-groups")
  };
  const initialSnapshot = options.initialSnapshot
    ? CatalogSnapshotSchema.parse(structuredClone(options.initialSnapshot))
    : undefined;
  const now = options.now ?? (() => new Date().toISOString());
  const maxManifestBytes = positiveByteLimit(
    options.maxManifestBytes,
    DEFAULT_MAX_MANIFEST_BYTES,
    "manifest"
  );
  const maxMarkdownBytes = positiveByteLimit(
    options.maxMarkdownBytes,
    DEFAULT_MAX_MARKDOWN_BYTES,
    "Markdown"
  );
  const maxProjectContentBytes = positiveByteLimit(
    options.maxProjectContentBytes,
    DEFAULT_MAX_PROJECT_CONTENT_BYTES,
    "project content"
  );
  const maxSnapshotContentBytes = positiveByteLimit(
    options.maxSnapshotContentBytes,
    DEFAULT_MAX_SNAPSHOT_CONTENT_BYTES,
    "snapshot content"
  );
  const maxDraftRecoveryBytes = positiveByteLimit(
    options.maxDraftRecoveryBytes,
    DEFAULT_MAX_DRAFT_RECOVERY_BYTES,
    "draft recovery"
  );
  return {
    registryPath,
    registryBackupPath,
    projectsRoot,
    draftRecoveryPath,
    defaultProjectParents,
    initialSnapshot,
    now,
    maxManifestBytes,
    maxMarkdownBytes,
    maxProjectContentBytes,
    maxSnapshotContentBytes,
    maxDraftRecoveryBytes,
    writeChain: Promise.resolve()
  };
}
