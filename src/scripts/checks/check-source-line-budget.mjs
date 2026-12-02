import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, resolve } from "node:path";

const repoRoot = resolve(import.meta.dirname, "../../..");

const LISTED_ORIGINALS = {
  "src/utilities/long-project-store.ts": 2000,
  "src/utilities/folder-catalog-store.ts": 2000,
  "src/renderer/components/LongWorkspaceEditor.vue": 2000,
  "src/renderer/styles.css": 2000,
  "src/packages/contracts/long-workspace-operations.ts": 2000,
  "src/packages/contracts/long-workspace.ts": 2000,
  "src/main/index.ts": 2000,
  "src/renderer/composables/useLongStructureTransactionsCoordinator.ts": 2000,
  "src/preload/index.ts": 2000,
  "src/packages/contracts/session.ts": 2000,
  "src/packages/contracts/catalog.ts": 2000,
  "src/utilities/write-claw-long-import.ts": 2000,
  "src/renderer/components/LongForeshadowingWorkspace.vue": 2000,
  "src/renderer/WorkspaceShell.vue": 2850
};

const DECLARED_EXCEPTIONS = {
  "src/renderer/WorkspaceShell.vue": 2850,
  "src/renderer/components/LongWorkspaceEditor.vue": 3689
};

const IN_PROGRESS_ALLOWLIST = [];

const NEW_MODULE_DIRECTORIES = [
  "src/packages/contracts/long-workspace",
  "src/packages/contracts/catalog",
  "src/packages/contracts/long-workspace-operations",
  "src/packages/contracts/session",
  "src/utilities/long-project-store",
  "src/utilities/folder-catalog-store",
  "src/utilities/write-claw-long-import",
  "src/renderer/styles",
  "src/renderer/composables/long-structure-transactions",
  "src/main/ipc"
];

const NEW_MODULE_FILES = [
  "src/preload/invoke.ts",
  "src/preload/catalog-api.ts",
  "src/preload/long-api.ts",
  "src/preload/settings-api.ts",
  "src/preload/extras-api.ts",
  "src/renderer/composables/useLongEditorPaneResize.ts",
  "src/renderer/composables/useLongEditorRecovery.ts",
  "src/renderer/composables/useLongEditorDocumentSession.ts",
  "src/renderer/composables/useLongEditorHistory.ts",
  "src/renderer/composables/useLongEditorStructureSelection.ts",
  "src/renderer/composables/useLongEditorFindReplace.ts",
  "src/renderer/composables/useLongEditorDeleteDialogs.ts",
  "src/renderer/composables/useForeshadowingFilters.ts",
  "src/renderer/composables/useForeshadowingMutations.ts",
  "src/renderer/components/LongForeshadowingWorkspace.css",
  "src/renderer/components/LongEditorFindReplaceBar.vue",
  "src/renderer/components/LongEditorDeleteDialogs.vue",
  "src/renderer/components/ForeshadowingFilterBar.vue",
  "src/renderer/components/ForeshadowingEditorDialog.vue",
  "src/renderer/components/ForeshadowingDeleteDialog.vue"
];

const SOURCE_EXTENSIONS = new Set([".ts", ".vue", ".css", ".mjs"]);
const TEST_PATTERN = /\.test(?:-support)?\./;
const NEW_FILE_BUDGET = 1500;
const TEST_FILE_BUDGET = 1500;

function posixPath(filePath) {
  return filePath.split("\\").join("/");
}

function countLines(source) {
  if (source.length === 0) return 0;
  const newlines = source.match(/\n/g);
  const newlineCount = newlines ? newlines.length : 0;
  return source.endsWith("\n") ? newlineCount : newlineCount + 1;
}

function isTestFile(relPath) {
  return TEST_PATTERN.test(relPath) || relPath.includes("/__tests__/");
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === "out" ||
      entry.name === "release"
    ) {
      continue;
    }
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath)));
      continue;
    }
    if (SOURCE_EXTENSIONS.has(extname(entry.name))) {
      files.push(fullPath);
    }
  }
  return files;
}

function isUnderNewModuleDirectory(relPath) {
  return NEW_MODULE_DIRECTORIES.some(
    (directory) => relPath === directory || relPath.startsWith(`${directory}/`)
  );
}

const allowlist = new Set(IN_PROGRESS_ALLOWLIST);
const listedBudget = new Map(Object.entries(LISTED_ORIGINALS));
const exceptionBudget = new Map(Object.entries(DECLARED_EXCEPTIONS));
const newModuleFiles = new Set(NEW_MODULE_FILES);

const scanRoots = [
  "main",
  "preload",
  "renderer",
  "utilities",
  "test-utils",
  "packages"
].map((directory) => resolve(repoRoot, "src", directory));

const files = [];
for (const root of scanRoots) {
  files.push(...(await collectFiles(root)));
}

const violations = [];
const reports = [];

for (const file of files.sort()) {
  const relPath = posixPath(relative(repoRoot, file));
  const source = await readFile(file, "utf8");
  const lines = countLines(source);

  if (isTestFile(relPath)) {
    reports.push({ relPath, lines, budget: TEST_FILE_BUDGET, kind: "test" });
    if (lines > TEST_FILE_BUDGET) {
      violations.push(
        `${relPath} has ${lines} lines (test source budget ${TEST_FILE_BUDGET})`
      );
    }
    continue;
  }

  if (listedBudget.has(relPath)) {
    const budget = exceptionBudget.get(relPath) ?? listedBudget.get(relPath);
    reports.push({ relPath, lines, budget, kind: "listed" });
    if (allowlist.has(relPath)) continue;
    if (lines > budget) {
      violations.push(
        `${relPath} has ${lines} lines (budget ${budget}${exceptionBudget.has(relPath) ? ", declared exception" : ""})`
      );
    }
    continue;
  }

  if (isUnderNewModuleDirectory(relPath) || newModuleFiles.has(relPath)) {
    reports.push({
      relPath,
      lines,
      budget: NEW_FILE_BUDGET,
      kind: "new-module"
    });
    if (lines > NEW_FILE_BUDGET) {
      violations.push(
        `${relPath} has ${lines} lines (new non-test source budget ${NEW_FILE_BUDGET})`
      );
    }
  }
}

if (violations.length > 0) {
  console.error(violations.join("\n"));
  process.exit(1);
}

const allowlistNote =
  allowlist.size === 0
    ? "in-progress allowlist empty"
    : `in-progress allowlist ${allowlist.size} path(s)`;
const exceptionNote = [...exceptionBudget.entries()]
  .map(([path, budget]) => `${path}<=${budget}`)
  .join(", ");

console.log(
  `Source line-budget check passed: tests <= ${TEST_FILE_BUDGET}; listed originals within budget (${allowlistNote}; declared exceptions: ${exceptionNote || "none"}); new non-test split modules <= ${NEW_FILE_BUDGET}.`
);
