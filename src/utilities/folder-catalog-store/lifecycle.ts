import {
  type FolderCatalogStoreContext,
  type CreateShortBookAtDirectoryInput,
  type OpenFolderCatalogProjectResult,
  type CreateScriptBookAtDirectoryInput,
  type CreateFolderLibraryInput,
  MANIFEST_FILE,
  type CreateFolderLibraryGroupInput,
  type FolderCatalogProjectDomain,
  type UpdateFolderBookInput,
  type FolderCurrentBookProjectManifest,
  FolderCurrentBookProjectManifestSchema,
  FolderMaterialGroupProjectManifestSchema,
  FolderSkillGroupProjectManifestSchema,
  type UnregisterFolderCatalogProjectInput,
  type UnregisterFolderCatalogProjectResult,
  type DeleteFolderCatalogProjectInput,
  type DeleteFolderCatalogProjectResult
} from "./types";
import {
  type CreateShortBookInput,
  type ShortBook,
  CreateShortBookInputSchema,
  type CreateScriptBookInput,
  type ScriptBook,
  CreateScriptBookInputSchema,
  type Book,
  type MaterialLibrary,
  type SkillLibrary,
  CreateLibraryInputSchema,
  type UpdateLibraryInput,
  UpdateLibraryInputSchema,
  MaterialLibraryProjectManifestSchema,
  SkillLibraryProjectManifestSchema,
  type MaterialLibraryGroup,
  type SkillLibraryGroup,
  CreateLibraryGroupInputSchema,
  ShortBookSchema,
  UpdateBookInputSchema,
  type UpdateLibraryGroupInput,
  UpdateLibraryGroupInputSchema
} from "@deepwrite/contracts";
import {
  isCreateAtDirectoryInput,
  isCreateScriptAtDirectoryInput,
  assertBookLibraryReferences,
  libraryProjectDomain,
  assertBaseRevision,
  assertUniqueGroupMembers,
  assertLibraryNotInAnotherGroup,
  assertProjectRevision,
  parseId,
  parseUnregisterDomain,
  registryDomainForUnregister,
  parseDeletableProjectDomain
} from "./assertions";
import {
  createNewShortBook,
  createNewScriptBook,
  assertCreationPlotStages
} from "./book-creation";
import {
  mutate,
  ensureRegistry,
  registerProject,
  findRegistration,
  bumpRegistry,
  readAfterWrites,
  writeRegistry
} from "./registry";
import { applyGlobalPlotStagesToNewBook } from "./plot-stages";
import { aggregateSnapshot } from "./snapshot";
import { writeNewResourceProject } from "./resource-files";
import {
  cleanupNewProjectDirectories,
  secureProjectRoot,
  atomicWriteJson,
  removeEmptyOrPartialProject
} from "./paths-io";
import { readProject, readManifest, readCurrentBookManifest } from "./manifest";
import { createCatalogId, randomHex8 } from "@deepwrite/shared";
import { join, dirname } from "node:path";
import { type ImportedLegacyBook } from "../legacy-book-import";
import { type ImportedLegacyLibrary } from "../legacy-library-import";
import { rename } from "node:fs/promises";

export async function createShortBook(
  store: FolderCatalogStoreContext,
  rawInput: CreateShortBookInput | CreateShortBookAtDirectoryInput,
  parentDirectory?: string
): Promise<OpenFolderCatalogProjectResult<ShortBook>> {
  const wrapped = isCreateAtDirectoryInput(rawInput);
  const input = CreateShortBookInputSchema.parse(
    wrapped ? rawInput.input : rawInput
  );
  const parent =
    (wrapped ? rawInput.parentDirectory : parentDirectory)?.trim() ||
    store.defaultProjectParents.book;
  return await createBookProject(
    store,
    parent,
    (now) => createNewShortBook(input, now),
    input.defaultPlotStageIds
  );
}

export async function createScriptBook(
  store: FolderCatalogStoreContext,
  rawInput: CreateScriptBookInput | CreateScriptBookAtDirectoryInput,
  parentDirectory?: string
): Promise<OpenFolderCatalogProjectResult<ScriptBook>> {
  const wrapped = isCreateScriptAtDirectoryInput(rawInput);
  const input = CreateScriptBookInputSchema.parse(
    wrapped ? rawInput.input : rawInput
  );
  const parent =
    (wrapped ? rawInput.parentDirectory : parentDirectory)?.trim() ||
    store.defaultProjectParents.book;
  return await createBookProject(
    store,
    parent,
    (now) => createNewScriptBook(input, now),
    input.defaultPlotStageIds
  );
}

export async function createBookProject<Resource extends Book>(
  store: FolderCatalogStoreContext,
  parentDirectory: string,
  createBook: (now: string) => Resource,
  defaultPlotStageIds?: readonly string[]
): Promise<OpenFolderCatalogProjectResult<Resource>> {
  return await mutate(store, async () => {
    const now = store.now();
    const registry = await ensureRegistry(store);
    assertCreationPlotStages(defaultPlotStageIds, registry.creativePlotStages);
    const book = applyGlobalPlotStagesToNewBook(
      createBook(now),
      registry.creativePlotStages,
      defaultPlotStageIds
    );
    const snapshot = await aggregateSnapshot(store, registry);
    assertBookLibraryReferences(book, snapshot);
    const projectDirectory = await writeNewResourceProject(
      store,
      "book",
      parentDirectory,
      book
    );
    try {
      await registerProject(store, registry, {
        id: book.id,
        domain: "book",
        projectDirectory,
        registeredAt: now
      });
    } catch (error: unknown) {
      await cleanupNewProjectDirectories([projectDirectory]);
      throw error;
    }
    return (await readProject(
      store,
      projectDirectory,
      "book"
    )) as OpenFolderCatalogProjectResult<Resource>;
  });
}

export async function createLibrary(
  store: FolderCatalogStoreContext,
  rawInput: CreateFolderLibraryInput
): Promise<OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>> {
  const input = CreateLibraryInputSchema.parse(rawInput);
  const parentDirectory =
    rawInput.parentDirectory?.trim() ||
    store.defaultProjectParents[
      input.domain === "material" ? "material-library" : "skill-library"
    ];
  return await mutate(store, async () => {
    const now = store.now();
    const resource: MaterialLibrary | SkillLibrary =
      input.domain === "material"
        ? {
            id: createCatalogId("material"),
            title: input.name,
            materialType: input.libraryType ?? "short",
            materialKind: input.materialKind,
            parentGenre: "",
            subGenre: "",
            overview: "",
            entries: [],
            createdAt: now,
            updatedAt: now
          }
        : {
            id: createCatalogId("skill"),
            title: input.name,
            skillType: input.libraryType ?? "short",
            skillKind: input.skillKind,
            overview: "",
            isBuiltin: false,
            entries: [],
            createdAt: now,
            updatedAt: now
          };
    const projectDomain = libraryProjectDomain(input.domain);
    const projectDirectory = await writeNewResourceProject(
      store,
      projectDomain,
      parentDirectory,
      resource
    );
    try {
      const registry = await ensureRegistry(store);
      await registerProject(store, registry, {
        id: resource.id,
        domain: projectDomain,
        projectDirectory,
        registeredAt: now
      });
    } catch (error: unknown) {
      await cleanupNewProjectDirectories([projectDirectory]);
      throw error;
    }
    return (await readProject(
      store,
      projectDirectory,
      projectDomain
    )) as OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>;
  });
}

export async function updateLibrary(
  store: FolderCatalogStoreContext,
  rawInput: UpdateLibraryInput
): Promise<MaterialLibrary | SkillLibrary> {
  const input = UpdateLibraryInputSchema.parse(rawInput);
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const projectDirectory = await secureProjectRoot(
      findRegistration(
        registry,
        input.libraryId,
        libraryProjectDomain(input.domain)
      ).projectDirectory
    );
    const manifest = await readManifest(
      store,
      projectDirectory,
      input.domain === "material"
        ? "deepwrite.material-library"
        : "deepwrite.skill-library",
      input.libraryId
    );
    if (!input.force)
      assertBaseRevision(input.baseProjectRevision, manifest.revision);
    if (manifest.kind === "deepwrite.skill-library" && manifest.isBuiltin) {
      throw new Error("内置技能库不能修改。");
    }
    const now = store.now();
    const next =
      manifest.kind === "deepwrite.material-library"
        ? MaterialLibraryProjectManifestSchema.parse({
            ...manifest,
            title: input.title ?? manifest.title,
            overview: input.overview ?? manifest.overview,
            revision: manifest.revision + 1,
            updatedAt: now
          })
        : SkillLibraryProjectManifestSchema.parse({
            ...manifest,
            title: input.title ?? manifest.title,
            overview: input.overview ?? manifest.overview,
            revision: manifest.revision + 1,
            updatedAt: now
          });
    await atomicWriteJson(
      join(projectDirectory, MANIFEST_FILE),
      next,
      store.maxManifestBytes
    );
    await bumpRegistry(store, registry, now);
    return (
      await readProject(
        store,
        projectDirectory,
        libraryProjectDomain(input.domain)
      )
    ).resource as MaterialLibrary | SkillLibrary;
  });
}

export async function createLibraryGroup(
  store: FolderCatalogStoreContext,
  rawInput: CreateFolderLibraryGroupInput
): Promise<
  OpenFolderCatalogProjectResult<MaterialLibraryGroup | SkillLibraryGroup>
> {
  const input = CreateLibraryGroupInputSchema.parse(rawInput);
  const projectDomain =
    input.domain === "material" ? "material-group" : "skill-group";
  const parentDirectory =
    rawInput.parentDirectory?.trim() ||
    store.defaultProjectParents[projectDomain];
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const snapshot = await aggregateSnapshot(store, registry);
    if (input.domain === "material") {
      assertUniqueGroupMembers(Object.values(input.members));
      const libraries = new Map(
        snapshot.materials.map((library) => [library.id, library])
      );
      for (const [kind, libraryId] of Object.entries(input.members)) {
        if (!libraryId) continue;
        const library = libraries.get(libraryId);
        if (!library) {
          throw new Error(`新建素材分组引用了不存在的素材库：${libraryId}`);
        }
        if (library.materialKind !== "mixed" && library.materialKind !== kind) {
          throw new Error(`素材库“${library.title}”不能放入${kind}分类。`);
        }
        assertLibraryNotInAnotherGroup(
          snapshot.materialGroups,
          libraryId,
          "素材"
        );
      }
    } else {
      assertUniqueGroupMembers(Object.values(input.members));
      const libraries = new Map(
        snapshot.skills.map((library) => [library.id, library])
      );
      for (const [kind, libraryId] of Object.entries(input.members)) {
        if (!libraryId) continue;
        const library = libraries.get(libraryId);
        if (!library) {
          throw new Error(`新建技能分组引用了不存在的技能库：${libraryId}`);
        }
        if (library.skillKind !== kind) {
          throw new Error(`技能库“${library.title}”不能放入${kind}分类。`);
        }
        assertLibraryNotInAnotherGroup(snapshot.skillGroups, libraryId, "技能");
      }
    }
    const now = store.now();
    const resource: MaterialLibraryGroup | SkillLibraryGroup =
      input.domain === "material"
        ? {
            id: createCatalogId("material-group"),
            title: input.name,
            members: { ...input.members },
            createdAt: now,
            updatedAt: now
          }
        : {
            id: createCatalogId("skill-group"),
            title: input.name,
            members: { ...input.members },
            createdAt: now,
            updatedAt: now
          };
    const projectDirectory = await writeNewResourceProject(
      store,
      projectDomain,
      parentDirectory,
      resource
    );
    try {
      await registerProject(store, registry, {
        id: resource.id,
        domain: projectDomain,
        projectDirectory,
        registeredAt: now
      });
    } catch (error: unknown) {
      await cleanupNewProjectDirectories([projectDirectory]);
      throw error;
    }
    return (await readProject(
      store,
      projectDirectory,
      projectDomain
    )) as OpenFolderCatalogProjectResult<
      MaterialLibraryGroup | SkillLibraryGroup
    >;
  });
}

export async function importLegacyBook(
  store: FolderCatalogStoreContext,
  input: ImportedLegacyBook,
  parentDirectory?: string
): Promise<OpenFolderCatalogProjectResult<ShortBook>> {
  const parent = parentDirectory?.trim() || store.defaultProjectParents.book;
  return await mutate(store, async () => {
    const now = store.now();
    const book = ShortBookSchema.parse({
      id: createCatalogId("book"),
      title: input.title,
      bookType: "short",
      genre: input.genre,
      status: input.status,
      linkedMaterialIdsByKind: structuredClone(input.linkedMaterialIdsByKind),
      linkedSkillIdsByKind: structuredClone(input.linkedSkillIdsByKind),
      documents: input.documents.map((document) => ({
        ...document,
        createdAt: now,
        updatedAt: now
      })),
      createdAt: now,
      updatedAt: now
    });
    const projectDirectory = await writeNewResourceProject(
      store,
      "book",
      parent,
      book
    );
    try {
      const registry = await ensureRegistry(store);
      await registerProject(store, registry, {
        id: book.id,
        domain: "book",
        projectDirectory,
        registeredAt: now
      });
    } catch (error: unknown) {
      await cleanupNewProjectDirectories([projectDirectory]);
      throw error;
    }
    return (await readProject(
      store,
      projectDirectory,
      "book"
    )) as OpenFolderCatalogProjectResult<ShortBook>;
  });
}

export async function importLegacyLibrary(
  store: FolderCatalogStoreContext,
  input: ImportedLegacyLibrary,
  parentDirectory?: string
): Promise<OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>> {
  const projectDomain = libraryProjectDomain(input.domain);
  const parent =
    parentDirectory?.trim() || store.defaultProjectParents[projectDomain];
  return await mutate(store, async () => {
    const now = store.now();
    const resource: MaterialLibrary | SkillLibrary =
      input.domain === "material"
        ? {
            ...input.library,
            id: createCatalogId("material"),
            entries: input.library.entries.map((entry) => ({
              ...entry,
              id: createCatalogId("material-entry"),
              createdAt: now,
              updatedAt: now
            })),
            createdAt: now,
            updatedAt: now
          }
        : {
            ...input.library,
            id: createCatalogId("skill"),
            isBuiltin: false,
            entries: input.library.entries.map((entry) => ({
              ...entry,
              id: createCatalogId("skill-entry"),
              createdAt: now,
              updatedAt: now
            })),
            createdAt: now,
            updatedAt: now
          };
    const projectDirectory = await writeNewResourceProject(
      store,
      projectDomain,
      parent,
      resource
    );
    try {
      const registry = await ensureRegistry(store);
      await registerProject(store, registry, {
        id: resource.id,
        domain: projectDomain,
        projectDirectory,
        registeredAt: now
      });
    } catch (error: unknown) {
      await cleanupNewProjectDirectories([projectDirectory]);
      throw error;
    }
    return (await readProject(
      store,
      projectDirectory,
      projectDomain
    )) as OpenFolderCatalogProjectResult<MaterialLibrary | SkillLibrary>;
  });
}

export async function openCatalogProject(
  store: FolderCatalogStoreContext,
  projectDirectory: string,
  expectedDomain?: FolderCatalogProjectDomain,
  register = true
): Promise<OpenFolderCatalogProjectResult> {
  if (!register) {
    return await readAfterWrites(store, () =>
      readProject(store, projectDirectory, expectedDomain)
    );
  }
  return await mutate(store, async () => {
    const opened = await readProject(store, projectDirectory, expectedDomain);
    const registry = await ensureRegistry(store);
    await registerProject(store, registry, {
      id: opened.resource.id,
      domain: opened.domain,
      projectDirectory: opened.projectDirectory,
      registeredAt: store.now()
    });
    return opened;
  });
}

export async function openBookProject(
  store: FolderCatalogStoreContext,
  projectDirectory: string,
  register = true
): Promise<OpenFolderCatalogProjectResult<Book>> {
  return (await openCatalogProject(
    store,
    projectDirectory,
    "book",
    register
  )) as OpenFolderCatalogProjectResult<Book>;
}

export async function openMaterialProject(
  store: FolderCatalogStoreContext,
  projectDirectory: string,
  register = true
): Promise<OpenFolderCatalogProjectResult<MaterialLibrary>> {
  return (await openCatalogProject(
    store,
    projectDirectory,
    "material-library",
    register
  )) as OpenFolderCatalogProjectResult<MaterialLibrary>;
}

export async function openSkillProject(
  store: FolderCatalogStoreContext,
  projectDirectory: string,
  register = true
): Promise<OpenFolderCatalogProjectResult<SkillLibrary>> {
  return (await openCatalogProject(
    store,
    projectDirectory,
    "skill-library",
    register
  )) as OpenFolderCatalogProjectResult<SkillLibrary>;
}

export async function updateBook(
  store: FolderCatalogStoreContext,
  rawInput: UpdateFolderBookInput
): Promise<Book> {
  const input = UpdateBookInputSchema.parse(rawInput);
  if (input.baseProjectRevision !== undefined) {
    assertProjectRevision(input.baseProjectRevision);
  }
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const registration = findRegistration(registry, input.bookId, "book");
    const opened = await readProject(
      store,
      registration.projectDirectory,
      "book",
      input.bookId
    );
    const manifest = await readCurrentBookManifest(
      store,
      opened.projectDirectory,
      input.bookId
    );
    if (!input.force) {
      assertBaseRevision(input.baseProjectRevision, manifest.revision);
    }
    const now = store.now();
    const next = {
      ...manifest,
      revision: manifest.revision + 1,
      title: input.title ?? manifest.title,
      genre: input.genre ?? manifest.genre,
      status: input.status ?? manifest.status,
      linkedMaterialIdsByKind:
        input.linkedMaterialIdsByKind === undefined
          ? manifest.linkedMaterialIdsByKind
          : {
              character: [...(input.linkedMaterialIdsByKind.character ?? [])],
              gimmick: [...(input.linkedMaterialIdsByKind.gimmick ?? [])],
              plot: [...(input.linkedMaterialIdsByKind.plot ?? [])],
              draft: [...(input.linkedMaterialIdsByKind.draft ?? [])],
              other: [...(input.linkedMaterialIdsByKind.other ?? [])]
            },
      linkedSkillIdsByKind:
        input.linkedSkillIdsByKind === undefined
          ? manifest.linkedSkillIdsByKind
          : {
              general: [...(input.linkedSkillIdsByKind.general ?? [])],
              plot: [...(input.linkedSkillIdsByKind.plot ?? [])],
              style: [...(input.linkedSkillIdsByKind.style ?? [])],
              other: [...(input.linkedSkillIdsByKind.other ?? [])]
            },
      updatedAt: now
    } satisfies FolderCurrentBookProjectManifest;
    const validated = FolderCurrentBookProjectManifestSchema.parse(next);
    const snapshot = await aggregateSnapshot(store, registry);
    assertBookLibraryReferences(validated, snapshot);
    await atomicWriteJson(
      join(opened.projectDirectory, MANIFEST_FILE),
      validated,
      store.maxManifestBytes
    );
    await bumpRegistry(store, registry, now);
    return (await readProject(store, opened.projectDirectory, "book"))
      .resource as Book;
  });
}

export async function updateLibraryGroup(
  store: FolderCatalogStoreContext,
  rawInput: UpdateLibraryGroupInput
): Promise<MaterialLibraryGroup | SkillLibraryGroup> {
  const input = UpdateLibraryGroupInputSchema.parse(rawInput);
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const projectDomain =
      input.domain === "material" ? "material-group" : "skill-group";
    const registration = findRegistration(
      registry,
      input.groupId,
      projectDomain
    );
    const opened = await readProject(
      store,
      registration.projectDirectory,
      projectDomain,
      input.groupId
    );
    const manifest = await readManifest(
      store,
      opened.projectDirectory,
      input.domain === "material"
        ? "deepwrite.material-group"
        : "deepwrite.skill-group",
      input.groupId
    );
    if (!input.force) {
      assertBaseRevision(input.baseProjectRevision, manifest.revision);
    }
    const snapshot = await aggregateSnapshot(store, registry);
    assertUniqueGroupMembers(Object.values(input.members));
    if (input.domain === "material") {
      const libraries = new Map(
        snapshot.materials.map((library) => [library.id, library])
      );
      for (const [kind, libraryId] of Object.entries(input.members)) {
        if (!libraryId) continue;
        const library = libraries.get(libraryId);
        if (!library) {
          throw new Error(`素材分组引用了不存在的素材库：${libraryId}`);
        }
        if (library.materialKind !== "mixed" && library.materialKind !== kind) {
          throw new Error(`素材库“${library.title}”不能放入${kind}分类。`);
        }
        assertLibraryNotInAnotherGroup(
          snapshot.materialGroups,
          libraryId,
          "素材",
          input.groupId
        );
      }
    } else {
      const libraries = new Map(
        snapshot.skills.map((library) => [library.id, library])
      );
      for (const [kind, libraryId] of Object.entries(input.members)) {
        if (!libraryId) continue;
        const library = libraries.get(libraryId);
        if (!library) {
          throw new Error(`技能分组引用了不存在的技能库：${libraryId}`);
        }
        if (library.skillKind !== kind) {
          throw new Error(`技能库“${library.title}”不能放入${kind}分类。`);
        }
        assertLibraryNotInAnotherGroup(
          snapshot.skillGroups,
          libraryId,
          "技能",
          input.groupId
        );
      }
    }
    const now = store.now();
    const next = {
      ...manifest,
      revision: manifest.revision + 1,
      title: input.title ?? manifest.title,
      members: { ...input.members },
      updatedAt: now
    };
    const validated =
      input.domain === "material"
        ? FolderMaterialGroupProjectManifestSchema.parse(next)
        : FolderSkillGroupProjectManifestSchema.parse(next);
    await atomicWriteJson(
      join(opened.projectDirectory, MANIFEST_FILE),
      validated,
      store.maxManifestBytes
    );
    await bumpRegistry(store, registry, now);
    return (await readProject(store, opened.projectDirectory, projectDomain))
      .resource as MaterialLibraryGroup | SkillLibraryGroup;
  });
}

export async function unregisterProject(
  store: FolderCatalogStoreContext,
  rawInput: UnregisterFolderCatalogProjectInput
): Promise<UnregisterFolderCatalogProjectResult> {
  const projectId = parseId(rawInput.projectId);
  const domain = parseUnregisterDomain(rawInput.domain);
  const registryDomain = registryDomainForUnregister(domain);
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const projects = registry.projects.filter(
      (project) =>
        !(project.id === projectId && project.domain === registryDomain)
    );
    const unregistered = projects.length !== registry.projects.length;
    if (unregistered) {
      const now = store.now();
      await writeRegistry(store, {
        ...registry,
        revision: registry.revision + 1,
        updatedAt: now,
        projects
      });
    }
    return { projectId, domain, unregistered };
  });
}

export async function deleteProject(
  store: FolderCatalogStoreContext,
  rawInput: DeleteFolderCatalogProjectInput
): Promise<DeleteFolderCatalogProjectResult> {
  const projectId = parseId(rawInput.projectId);
  const domain = parseDeletableProjectDomain(rawInput.domain);
  const registryDomain = registryDomainForUnregister(domain);
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const registration = registry.projects.find(
      (project) => project.id === projectId && project.domain === registryDomain
    );
    if (!registration) {
      return { projectId, domain, deleted: false };
    }
    const projectDirectory = await secureProjectRoot(
      registration.projectDirectory
    );
    await readProject(store, projectDirectory, registryDomain, projectId);
    const stagedDeletion = join(
      dirname(projectDirectory),
      `.deepwrite-deleting-${randomHex8()}`
    );
    await rename(projectDirectory, stagedDeletion);
    try {
      const now = store.now();
      await writeRegistry(store, {
        ...registry,
        revision: registry.revision + 1,
        updatedAt: now,
        projects: registry.projects.filter(
          (project) =>
            !(project.id === projectId && project.domain === registryDomain)
        )
      });
    } catch (error: unknown) {
      await rename(stagedDeletion, projectDirectory);
      throw error;
    }
    await removeEmptyOrPartialProject(stagedDeletion);
    return { projectId, domain, deleted: true };
  });
}

export async function removeBook(
  store: FolderCatalogStoreContext,
  bookId: string
): Promise<{
  bookId: string;
  deleted: boolean;
}> {
  const result = await unregisterProject(store, {
    projectId: bookId,
    domain: "book"
  });
  return { bookId: result.projectId, deleted: result.unregistered };
}
