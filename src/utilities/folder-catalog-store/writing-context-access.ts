import { type FolderCatalogStoreContext } from "./types";
import {
  type ReadWritingContextInput,
  type ReadWritingContextResult,
  ReadWritingContextInputSchema,
  ReadWritingContextResultSchema,
  type WriteWritingContextInput,
  type WriteWritingContextResult,
  WriteWritingContextInputSchema,
  WriteWritingContextResultSchema
} from "@deepwrite/contracts";
import {
  readAfterWrites,
  ensureRegistry,
  findRegistration,
  mutate
} from "./registry";
import { secureProjectRoot } from "./paths-io";
import { readCurrentBookManifest } from "./manifest";
import {
  readOrCreateWritingContext,
  writeWritingContextFile
} from "./writing-context";

export async function readWritingContext(
  store: FolderCatalogStoreContext,
  rawInput: ReadWritingContextInput
): Promise<ReadWritingContextResult> {
  const input = ReadWritingContextInputSchema.parse(rawInput);
  return await readAfterWrites(store, async () => {
    const registry = await ensureRegistry(store);
    const registration = findRegistration(registry, input.bookId, "book");
    const projectDirectory = await secureProjectRoot(
      registration.projectDirectory
    );
    const manifest = await readCurrentBookManifest(
      store,
      projectDirectory,
      input.bookId
    );
    const result = await readOrCreateWritingContext(
      projectDirectory,
      manifest.bookType
    );
    return ReadWritingContextResultSchema.parse({
      bookId: input.bookId,
      workspaceType: manifest.bookType,
      ...result
    });
  });
}

export async function writeWritingContext(
  store: FolderCatalogStoreContext,
  rawInput: WriteWritingContextInput
): Promise<WriteWritingContextResult> {
  const input = WriteWritingContextInputSchema.parse(rawInput);
  return await mutate(store, async () => {
    const registry = await ensureRegistry(store);
    const registration = findRegistration(registry, input.bookId, "book");
    const projectDirectory = await secureProjectRoot(
      registration.projectDirectory
    );
    const manifest = await readCurrentBookManifest(
      store,
      projectDirectory,
      input.bookId
    );
    await writeWritingContextFile(projectDirectory, input.content);
    return WriteWritingContextResultSchema.parse({
      bookId: input.bookId,
      workspaceType: manifest.bookType
    });
  });
}
