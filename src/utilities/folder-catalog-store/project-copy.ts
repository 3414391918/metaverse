import {
  type Book,
  BookSchema,
  type MaterialLibrary,
  type SkillLibrary,
  MaterialLibrarySchema,
  SkillLibrarySchema,
  type DuplicateCatalogProjectInput,
  type DuplicateCatalogProjectResult,
  DuplicateCatalogProjectInputSchema,
  type MaterialLibraryGroup,
  MaterialLibraryGroupSchema,
  type SkillLibraryGroup,
  SkillLibraryGroupSchema
} from "@deepwrite/contracts";
import { createCatalogId } from "@deepwrite/shared";
import {
  type FolderCatalogStoreContext,
  type DuplicateProjectWritePlan,
  type FolderCatalogResource,
  type RegistryProject
} from "./types";
import {
  mutate,
  ensureRegistry,
  findRegistration,
  writeRegistry
} from "./registry";
import { aggregateSnapshot } from "./snapshot";
import { nextCopyTitle } from "../copy-title";
import {
  readOrCreateWritingContext,
  writeWritingContextFile
} from "./writing-context";
import { dirname } from "node:path";
import { libraryProjectDomain } from "./assertions";
import { writeNewResourceProject } from "./resource-files";
import { cleanupNewProjectDirectories } from "./paths-io";

export function duplicateBookResource(
  source: Book,
  title: string,
  now: string
): Book {
  const { projectRevision: _projectRevision, ...copyable } = source;
  return BookSchema.parse({
    ...structuredClone(copyable),
    id: createCatalogId("book"),
    title,
    createdAt: now,
    updatedAt: now
  });
}

export function duplicateLibraryResource(
  source: MaterialLibrary,
  title: string,
  now: string
): MaterialLibrary;

export function duplicateLibraryResource(
  source: SkillLibrary,
  title: string,
  now: string
): SkillLibrary;

export function duplicateLibraryResource(
  source: MaterialLibrary | SkillLibrary,
  title: string,
  now: string
): MaterialLibrary | SkillLibrary;

export function duplicateLibraryResource(
  source: MaterialLibrary | SkillLibrary,
  title: string,
  now: string
): MaterialLibrary | SkillLibrary {
  const { projectRevision: _projectRevision, ...copyable } = source;
  if ("materialType" in copyable) {
    return MaterialLibrarySchema.parse({
      ...structuredClone(copyable),
      id: createCatalogId("material"),
      title,
      createdAt: now,
      updatedAt: now
    });
  }
  return SkillLibrarySchema.parse({
    ...structuredClone(copyable),
    id: createCatalogId("skill"),
    title,
    isBuiltin: false,
    createdAt: now,
    updatedAt: now
  });
}

export async function duplicateProject(
  store: FolderCatalogStoreContext,
  rawInput: DuplicateCatalogProjectInput
): Promise<DuplicateCatalogProjectResult> {
  const input = DuplicateCatalogProjectInputSchema.parse(rawInput);
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const snapshot = await aggregateSnapshot(store, registry);
    const now = store.now();
    const plans: DuplicateProjectWritePlan[] = [];
    const copiedMemberLibraryIds: string[] = [];
    const materialTitles = snapshot.materials.map(({ title }) => title);
    const skillTitles = snapshot.skills.map(({ title }) => title);
    let primaryResource: FolderCatalogResource;
    if (input.domain === "book") {
      const source = snapshot.books.find(({ id }) => id === input.projectId);
      if (!source) throw new Error("未找到要复制的创作空间。");
      const registration = findRegistration(registry, source.id, "book");
      const title = nextCopyTitle(
        source.title,
        snapshot.books.map((book) => book.title)
      );
      primaryResource = duplicateBookResource(source, title, now);
      const sourceWritingContext = await readOrCreateWritingContext(
        registration.projectDirectory,
        source.bookType
      );
      plans.push({
        domain: "book",
        parentDirectory: dirname(registration.projectDirectory),
        resource: primaryResource,
        writingContext: sourceWritingContext.content
      });
    } else if (input.domain === "material" || input.domain === "skill") {
      const registryDomain = libraryProjectDomain(input.domain);
      const libraries =
        input.domain === "material" ? snapshot.materials : snapshot.skills;
      const source = libraries.find(({ id }) => id === input.projectId);
      if (!source) throw new Error("未找到要复制的资料库。");
      const registration = findRegistration(
        registry,
        source.id,
        registryDomain
      );
      const titlePool =
        input.domain === "material" ? materialTitles : skillTitles;
      const title = nextCopyTitle(source.title, titlePool);
      primaryResource = duplicateLibraryResource(source, title, now);
      plans.push({
        domain: registryDomain,
        parentDirectory:
          input.domain === "skill" && "isBuiltin" in source && source.isBuiltin
            ? store.defaultProjectParents["skill-library"]
            : dirname(registration.projectDirectory),
        resource: primaryResource
      });
    } else if (input.domain === "material-group") {
      const source = snapshot.materialGroups.find(
        ({ id }) => id === input.projectId
      );
      if (!source) throw new Error("未找到要复制的素材分组。");
      const sourceGroupRegistration = findRegistration(
        registry,
        source.id,
        "material-group"
      );
      const copiedBySourceId = new Map<string, MaterialLibrary>();
      const members: MaterialLibraryGroup["members"] = {};
      for (const [kind, libraryId] of Object.entries(source.members)) {
        if (!libraryId) continue;
        let copied = copiedBySourceId.get(libraryId);
        if (!copied) {
          const library = snapshot.materials.find(({ id }) => id === libraryId);
          if (!library) {
            throw new Error(`素材分组成员不存在或不可读取：${libraryId}`);
          }
          const registration = findRegistration(
            registry,
            library.id,
            "material-library"
          );
          const title = nextCopyTitle(library.title, materialTitles);
          materialTitles.push(title);
          copied = duplicateLibraryResource(library, title, now);
          copiedBySourceId.set(libraryId, copied);
          copiedMemberLibraryIds.push(copied.id);
          plans.push({
            domain: "material-library",
            parentDirectory: dirname(registration.projectDirectory),
            resource: copied
          });
        }
        members[kind as keyof MaterialLibraryGroup["members"]] = copied.id;
      }
      const title = nextCopyTitle(
        source.title,
        snapshot.materialGroups.map((group) => group.title)
      );
      primaryResource = MaterialLibraryGroupSchema.parse({
        id: createCatalogId("material-group"),
        title,
        members,
        createdAt: now,
        updatedAt: now
      });
      plans.push({
        domain: "material-group",
        parentDirectory: dirname(sourceGroupRegistration.projectDirectory),
        resource: primaryResource
      });
    } else {
      const source = snapshot.skillGroups.find(
        ({ id }) => id === input.projectId
      );
      if (!source) throw new Error("未找到要复制的技能分组。");
      const sourceGroupRegistration = findRegistration(
        registry,
        source.id,
        "skill-group"
      );
      const copiedBySourceId = new Map<string, SkillLibrary>();
      const members: SkillLibraryGroup["members"] = {};
      for (const [kind, libraryId] of Object.entries(source.members)) {
        if (!libraryId) continue;
        let copied = copiedBySourceId.get(libraryId);
        if (!copied) {
          const library = snapshot.skills.find(({ id }) => id === libraryId);
          if (!library) {
            throw new Error(`技能分组成员不存在或不可读取：${libraryId}`);
          }
          const registration = findRegistration(
            registry,
            library.id,
            "skill-library"
          );
          const title = nextCopyTitle(library.title, skillTitles);
          skillTitles.push(title);
          copied = duplicateLibraryResource(library, title, now);
          copiedBySourceId.set(libraryId, copied);
          copiedMemberLibraryIds.push(copied.id);
          plans.push({
            domain: "skill-library",
            parentDirectory: library.isBuiltin
              ? store.defaultProjectParents["skill-library"]
              : dirname(registration.projectDirectory),
            resource: copied
          });
        }
        members[kind as keyof SkillLibraryGroup["members"]] = copied.id;
      }
      const title = nextCopyTitle(
        source.title,
        snapshot.skillGroups.map((group) => group.title)
      );
      primaryResource = SkillLibraryGroupSchema.parse({
        id: createCatalogId("skill-group"),
        title,
        members,
        createdAt: now,
        updatedAt: now
      });
      plans.push({
        domain: "skill-group",
        parentDirectory: dirname(sourceGroupRegistration.projectDirectory),
        resource: primaryResource
      });
    }
    const createdProjectDirectories: string[] = [];
    const registrations: RegistryProject[] = [];
    try {
      for (const plan of plans) {
        const projectDirectory = await writeNewResourceProject(
          store,
          plan.domain,
          plan.parentDirectory,
          plan.resource
        );
        if (plan.writingContext !== undefined) {
          await writeWritingContextFile(projectDirectory, plan.writingContext);
        }
        createdProjectDirectories.push(projectDirectory);
        registrations.push({
          id: plan.resource.id,
          domain: plan.domain,
          projectDirectory,
          registeredAt: now
        });
      }
      await writeRegistry(store, {
        ...registry,
        revision: registry.revision + 1,
        updatedAt: now,
        projects: [...registry.projects, ...registrations]
      });
    } catch (error: unknown) {
      try {
        await cleanupNewProjectDirectories(createdProjectDirectories);
      } catch (cleanupError: unknown) {
        throw new AggregateError(
          [error, cleanupError],
          "复制项目失败，且无法完整清理未注册副本。"
        );
      }
      throw error;
    }
    return {
      sourceProjectId: input.projectId,
      projectId: primaryResource.id,
      domain: input.domain,
      title: primaryResource.title,
      copiedMemberLibraryIds
    };
  });
}
