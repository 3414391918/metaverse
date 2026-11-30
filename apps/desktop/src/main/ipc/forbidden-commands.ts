const FORBIDDEN_RENDERER_COMMAND_TYPES = new Set<string>([
  "long.createBookAtPath",
  "long.previewLegacySyncAtPath",
  "long.applyLegacySyncAtPath",
  "long.importPortableAtPath",
  "long.previewContinuationImportAtPath",
  "long.importContinuationAtPath",
  "long.openAtPath",
  "long.importCharacterAssetsAtPaths",
  "catalog.createLibraryAtPath",
  "catalog.createLibraryGroupAtPath",
  "catalog.openProjectAtPath",
  "catalog.importLegacyLibraryAtPath"
]);

export function isForbiddenRendererCommand(type: string): boolean {
  return FORBIDDEN_RENDERER_COMMAND_TYPES.has(type);
}
