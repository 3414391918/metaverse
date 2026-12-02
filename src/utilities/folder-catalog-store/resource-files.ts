import {
  type FolderCatalogProjectDomain,
  type FolderCatalogResource,
  type FolderCatalogProjectManifest,
  FolderCurrentBookProjectManifestSchema,
  FolderMaterialProjectManifestSchema,
  FolderSkillProjectManifestSchema,
  FolderMaterialGroupProjectManifestSchema,
  FolderSkillGroupProjectManifestSchema,
  type FolderCatalogStoreContext,
  MANIFEST_FILE
} from "./types";
import {
  type Book,
  type BookProjectDocumentManifest,
  type BookProjectDraftSectionManifest,
  type MaterialLibrary,
  type SkillLibrary,
  type MaterialLibraryGroup,
  type SkillLibraryGroup
} from "@deepwrite/contracts";
import {
  assertTextByteLength,
  uniqueRelativeMarkdownPath,
  portableContentPathKey,
  atomicWriteText,
  uniqueRelativeMarkdownPathWithSuffix,
  readProjectMarkdown,
  secureDirectory,
  availableProjectDirectory,
  atomicWriteJson,
  secureProjectRoot,
  removeEmptyOrPartialProject
} from "./paths-io";
import { join } from "node:path";
import { kindForDomain } from "./assertions";
import { mkdir, rename } from "node:fs/promises";
import { randomHex8 } from "@deepwrite/shared";
import { initializeWritingContextFile } from "./writing-context";

export async function writeResourceContents(
  projectDirectory: string,
  domain: FolderCatalogProjectDomain,
  resource: FolderCatalogResource,
  maxMarkdownBytes: number
): Promise<FolderCatalogProjectManifest> {
  const common = {
    schemaVersion: 1 as const,
    revision: 0,
    id: resource.id,
    title: resource.title,
    createdAt: resource.createdAt,
    updatedAt: resource.updatedAt
  };
  switch (domain) {
    case "book": {
      const book = resource as Book;
      const used = new Set<string>();
      const documents: BookProjectDocumentManifest[] = [];
      for (const document of book.documents) {
        assertTextByteLength(
          document.content,
          maxMarkdownBytes,
          "Markdown content"
        );
        const path = await uniqueRelativeMarkdownPath(
          projectDirectory,
          "stages",
          document.id,
          used
        );
        used.add(portableContentPathKey(path));
        await atomicWriteText(join(projectDirectory, path), document.content);
        documents.push({
          id: document.id,
          title: document.title,
          path,
          createdAt: document.createdAt,
          updatedAt: document.updatedAt
        });
      }
      const sections: BookProjectDraftSectionManifest[] = [];
      for (const section of book.draft.sections) {
        assertTextByteLength(
          section.body.content,
          maxMarkdownBytes,
          "Draft body Markdown content"
        );
        assertTextByteLength(
          section.characterState.content,
          maxMarkdownBytes,
          "Draft character-state Markdown content"
        );
        const bodyPath = await uniqueRelativeMarkdownPathWithSuffix(
          projectDirectory,
          "stages/draft",
          section.id,
          ".body.md",
          used
        );
        used.add(portableContentPathKey(bodyPath));
        const characterStatePath = await uniqueRelativeMarkdownPathWithSuffix(
          projectDirectory,
          "stages/draft",
          section.id,
          ".state.md",
          used
        );
        used.add(portableContentPathKey(characterStatePath));
        await atomicWriteText(
          join(projectDirectory, bodyPath),
          section.body.content
        );
        await atomicWriteText(
          join(projectDirectory, characterStatePath),
          section.characterState.content
        );
        sections.push({
          id: section.id,
          title: section.title,
          wordCountRequirement: section.wordCountRequirement,
          body: {
            id: section.body.id,
            title: section.body.title,
            path: bodyPath,
            createdAt: section.body.createdAt,
            updatedAt: section.body.updatedAt
          },
          characterState: {
            id: section.characterState.id,
            title: section.characterState.title,
            path: characterStatePath,
            createdAt: section.characterState.createdAt,
            updatedAt: section.characterState.updatedAt
          },
          createdAt: section.createdAt,
          updatedAt: section.updatedAt
        });
      }
      return FolderCurrentBookProjectManifestSchema.parse({
        ...common,
        schemaVersion: 4,
        kind: kindForDomain(domain),
        bookType: book.bookType,
        genre: book.genre,
        status: book.status,
        linkedMaterialIdsByKind: book.linkedMaterialIdsByKind,
        linkedSkillIdsByKind: book.linkedSkillIdsByKind,
        characterStructure: book.characterStructure,
        plotStages: book.plotStages,
        documents,
        draft: {
          id: book.draft.id,
          title: book.draft.title,
          sections,
          createdAt: book.draft.createdAt,
          updatedAt: book.draft.updatedAt
        }
      });
    }
    case "material-library": {
      const material = resource as MaterialLibrary;
      const used = new Set<string>();
      const entries = [];
      await mkdir(join(projectDirectory, "entries"), {
        recursive: true,
        mode: 0o700
      });
      for (const entry of material.entries) {
        assertTextByteLength(entry.body, maxMarkdownBytes, "Markdown content");
        const path = await uniqueRelativeMarkdownPath(
          projectDirectory,
          "entries",
          entry.id,
          used
        );
        used.add(portableContentPathKey(path));
        await atomicWriteText(join(projectDirectory, path), entry.body);
        entries.push({
          id: entry.id,
          stageId: entry.stageId,
          title: entry.title,
          path,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt
        });
      }
      return FolderMaterialProjectManifestSchema.parse({
        ...common,
        kind: kindForDomain(domain),
        materialType: material.materialType,
        materialKind: material.materialKind,
        parentGenre: material.parentGenre,
        subGenre: material.subGenre,
        overview: material.overview,
        entries
      });
    }
    case "skill-library": {
      const skill = resource as SkillLibrary;
      const used = new Set<string>();
      const entries = [];
      await mkdir(join(projectDirectory, "entries"), {
        recursive: true,
        mode: 0o700
      });
      for (const entry of skill.entries) {
        assertTextByteLength(entry.body, maxMarkdownBytes, "Markdown content");
        const path = await uniqueRelativeMarkdownPath(
          projectDirectory,
          "entries",
          entry.id,
          used
        );
        used.add(portableContentPathKey(path));
        await atomicWriteText(join(projectDirectory, path), entry.body);
        entries.push({
          id: entry.id,
          stageId: entry.stageId,
          title: entry.title,
          path,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
          ...(entry.marketplaceSource
            ? { marketplaceSource: entry.marketplaceSource }
            : {}),
          ...(entry.sourceCommonSkillId === undefined
            ? {}
            : { sourceCommonSkillId: entry.sourceCommonSkillId }),
          ...(entry.sourceSkillId === undefined
            ? {}
            : { sourceSkillId: entry.sourceSkillId }),
          ...(entry.sourceSkillEntryId === undefined
            ? {}
            : { sourceSkillEntryId: entry.sourceSkillEntryId })
        });
      }
      return FolderSkillProjectManifestSchema.parse({
        ...common,
        kind: kindForDomain(domain),
        skillType: skill.skillType,
        skillKind: skill.skillKind,
        overview: skill.overview,
        isBuiltin: skill.isBuiltin,
        ...(skill.marketplaceSource
          ? { marketplaceSource: skill.marketplaceSource }
          : {}),
        entries
      });
    }
    case "material-group": {
      const group = resource as MaterialLibraryGroup;
      return FolderMaterialGroupProjectManifestSchema.parse({
        ...common,
        kind: kindForDomain(domain),
        members: group.members
      });
    }
    case "skill-group": {
      const group = resource as SkillLibraryGroup;
      return FolderSkillGroupProjectManifestSchema.parse({
        ...common,
        kind: kindForDomain(domain),
        members: group.members,
        ...(group.marketplaceSource
          ? { marketplaceSource: group.marketplaceSource }
          : {})
      });
    }
  }
}

export async function readProjectMarkdownContents(
  projectDirectory: string,
  items: ReadonlyArray<{
    path: string;
  }>,
  maxMarkdownBytes: number,
  maxProjectContentBytes: number
): Promise<string[]> {
  const contents: string[] = [];
  let totalBytes = 0;
  for (const item of items) {
    const content = await readProjectMarkdown(
      projectDirectory,
      item.path,
      maxMarkdownBytes
    );
    totalBytes += Buffer.byteLength(content, "utf8");
    if (totalBytes > maxProjectContentBytes) {
      throw new Error(
        `项目 Markdown 总量超过 ${maxProjectContentBytes} 字节安全上限。`
      );
    }
    contents.push(content);
  }
  return contents;
}

export async function writeNewResourceProject(
  store: FolderCatalogStoreContext,
  domain: FolderCatalogProjectDomain,
  parentDirectory: string,
  resource: FolderCatalogResource
): Promise<string> {
  await mkdir(parentDirectory, { recursive: true, mode: 0o700 });
  const secureParent = await secureDirectory(parentDirectory, "project parent");
  const finalDirectory = await availableProjectDirectory(
    secureParent,
    resource.title
  );
  const stagingDirectory = join(
    secureParent,
    `.deepwrite-project-${process.pid}-${randomHex8()}.tmp`
  );
  await mkdir(stagingDirectory, { mode: 0o700 });
  let promoted = false;
  try {
    const manifest = await writeResourceContents(
      stagingDirectory,
      domain,
      resource,
      store.maxMarkdownBytes
    );
    if (domain === "book") {
      await initializeWritingContextFile(
        stagingDirectory,
        (resource as Book).bookType
      );
    }
    await atomicWriteJson(
      join(stagingDirectory, MANIFEST_FILE),
      manifest,
      store.maxManifestBytes
    );
    await rename(stagingDirectory, finalDirectory);
    promoted = true;
    return await secureProjectRoot(finalDirectory);
  } catch (error: unknown) {
    await removeEmptyOrPartialProject(
      promoted ? finalDirectory : stagingDirectory
    );
    throw error;
  }
}
