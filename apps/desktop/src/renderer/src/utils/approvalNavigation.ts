import type {
  LongWorkspaceIndexSnapshot,
  LongWorkspaceRoot,
  LongBookSummary
} from "@deepwrite/contracts";
import {
  createLongChapterCardVolumeSelection,
  createLongChapterSelection,
  createLongCharacterGroupSelection,
  createLongCharacterOverviewSelection,
  createLongContinuitySelection,
  createLongPlotPointVolumeSelection,
  reconcileLongWorkspaceSelection,
  type LongWorkspaceSelection
} from "../types/longWorkspace";
import { createLongRootSelection } from "./longWorkspaceResourceTree";

export type LongApprovalNavigationCandidate =
  | { kind: "file"; fileId: string }
  | { kind: "worldbuilding"; categoryId: string; itemId?: string }
  | { kind: "character"; characterId: string }
  | { kind: "character-group"; groupId: string }
  | { kind: "volume"; volumeId: string }
  | { kind: "arc"; arcId: string }
  | {
      kind: "chapter-card";
      chapterCardId: string;
      view: "card" | "draft" | "continuity";
    }
  | { kind: "story-plot"; storyPlotId: string }
  | { kind: "placement"; placementId: string }
  | { kind: "foreshadowing"; threadId?: string; beatId?: string }
  | { kind: "root"; root: LongWorkspaceRoot };

export type ApprovalNavigationTarget =
  | {
      kind: "document";
      workspaceId: string;
      documentId: string;
    }
  | {
      kind: "library";
      domain: "material" | "skill";
      libraryId: string;
      entryId?: string;
      documentId: string;
    }
  | {
      kind: "draft-section";
      workspaceId: string;
      sectionId?: string;
      fileKind: "body" | "character-state";
    }
  | {
      kind: "character-item";
      workspaceId: string;
      itemId?: string;
    }
  | {
      kind: "long";
      bookId: string;
      candidates: LongApprovalNavigationCandidate[];
    };

export interface LongApprovalEditorFocus {
  fileId?: string;
  bookLineVolumeId?: string;
  foreshadowingThreadId?: string;
  foreshadowingBeatId?: string;
}

export interface ResolvedLongApprovalNavigation {
  selection: LongWorkspaceSelection;
  focus?: LongApprovalEditorFocus;
  /** Index of the first candidate that still exists in the latest snapshot. */
  candidateIndex: number;
}

type ResolvedLongApprovalCandidate = Omit<
  ResolvedLongApprovalNavigation,
  "candidateIndex"
>;

function baseSelection(
  summary: LongBookSummary,
  key: string,
  root: LongWorkspaceRoot,
  title: string,
  preferredRole: LongWorkspaceSelection["preferredRole"] = "content"
): LongWorkspaceSelection {
  return {
    key,
    root,
    title,
    breadcrumbs: [summary.title, title],
    files: [],
    preferredRole
  };
}

function bookLineSelection(
  summary: LongBookSummary,
  index: LongWorkspaceIndexSnapshot
): LongWorkspaceSelection | undefined {
  return reconcileLongWorkspaceSelection(
    summary,
    index,
    baseSelection(
      summary,
      "plot-design:book-line",
      "plot_design",
      "全书故事线",
      "book-line"
    )
  );
}

function foreshadowingSelection(
  summary: LongBookSummary,
  index: LongWorkspaceIndexSnapshot
): LongWorkspaceSelection | undefined {
  return reconcileLongWorkspaceSelection(
    summary,
    index,
    baseSelection(
      summary,
      "plot-design:foreshadowing",
      "plot_design",
      "伏笔总览",
      "book-line"
    )
  );
}

function resolveLongFileNavigation(
  summary: LongBookSummary,
  index: LongWorkspaceIndexSnapshot,
  fileId: string
): ResolvedLongApprovalCandidate | undefined {
  if (index.bookLine.id === fileId) {
    const selection = bookLineSelection(summary, index);
    return selection
      ? {
          selection: {
            ...selection,
            preferredFileId: fileId,
            bookLineVolumeId: null
          },
          focus: { fileId }
        }
      : undefined;
  }
  if (index.characterOverview?.id === fileId) {
    const selection = createLongCharacterOverviewSelection(summary, index);
    return selection
      ? {
          selection: { ...selection, preferredFileId: fileId },
          focus: { fileId }
        }
      : undefined;
  }
  for (const category of index.worldbuilding) {
    const matchesCategory =
      (category.format === "text" && category.file.id === fileId) ||
      (category.format === "list" &&
        (category.overview?.id === fileId ||
          category.items.some(({ file }) => file.id === fileId)));
    if (!matchesCategory) continue;
    const selection = reconcileLongWorkspaceSelection(
      summary,
      index,
      baseSelection(
        summary,
        `worldbuilding:${category.id}`,
        "worldbuilding",
        category.title
      )
    );
    if (!selection) return undefined;
    const item =
      category.format === "list"
        ? category.items.find(({ file }) => file.id === fileId)
        : undefined;
    return {
      selection: {
        ...selection,
        preferredFileId: fileId,
        ...(category.format === "list"
          ? { worldbuildingItemId: item?.id ?? null }
          : {})
      },
      focus: { fileId }
    };
  }
  for (const entry of index.characterFiles) {
    if (![entry.coreProfile.id, entry.relationships.id].includes(fileId)) {
      continue;
    }
    const character =
      index.characters?.find(({ id }) => id === entry.characterId) ??
      summary.navigation.characters.find(({ id }) => id === entry.characterId);
    if (!character) return undefined;
    return {
      selection: {
        ...createLongCharacterGroupSelection(
          summary,
          index,
          character.group,
          character.id
        ),
        preferredFileId: fileId
      },
      focus: { fileId }
    };
  }
  for (const chapter of index.chapters) {
    if (chapter.body.id === fileId) {
      const selection = createLongChapterSelection(
        summary,
        index,
        chapter.chapterCardId
      );
      return selection
        ? {
            selection: { ...selection, preferredFileId: fileId },
            focus: { fileId }
          }
        : undefined;
    }
    if (chapter.card.id === fileId) {
      const card = index.plot.chapterCards.find(
        ({ id }) => id === chapter.chapterCardId
      );
      if (!card) return undefined;
      const selection = createLongChapterCardVolumeSelection(
        summary,
        index,
        card.volumeId,
        card.id
      );
      return selection
        ? {
            selection: { ...selection, preferredFileId: fileId },
            focus: { fileId }
          }
        : undefined;
    }
    const continuityFiles = [
      chapter.characterState,
      chapter.handoff,
      chapter.foreshadowingChanges,
      ...(chapter.worldReveals ? [chapter.worldReveals] : []),
      ...chapter.characterContinuity.flatMap((entry) => [
        entry.currentState,
        entry.history
      ])
    ];
    if (!continuityFiles.some(({ id }) => id === fileId)) continue;
    const selection = createLongContinuitySelection(
      summary,
      index,
      chapter.chapterCardId
    );
    return selection
      ? {
          selection: { ...selection, preferredFileId: fileId },
          focus: { fileId }
        }
      : undefined;
  }
  for (const storyPlot of index.plot.storyPlots ?? []) {
    if (storyPlot.file.id !== fileId) continue;
    const arc = index.plot.arcs.find(({ id }) => id === storyPlot.arcId);
    if (!arc) return undefined;
    const selection = createLongPlotPointVolumeSelection(
      summary,
      index,
      arc.volumeId,
      arc.id
    );
    return selection
      ? {
          selection: { ...selection, preferredFileId: fileId },
          focus: { fileId }
        }
      : undefined;
  }
  for (const commit of index.ledger.commits) {
    if (commit.recordFile.id !== fileId) continue;
    const selection = createLongContinuitySelection(
      summary,
      index,
      commit.chapterCardId
    );
    return selection ? { selection } : undefined;
  }
  return undefined;
}

function resolveLongCandidate(
  summary: LongBookSummary,
  index: LongWorkspaceIndexSnapshot,
  candidate: LongApprovalNavigationCandidate
): ResolvedLongApprovalCandidate | undefined {
  if (candidate.kind === "file") {
    return resolveLongFileNavigation(summary, index, candidate.fileId);
  }
  if (candidate.kind === "root") {
    return { selection: createLongRootSelection(summary, candidate.root) };
  }
  if (candidate.kind === "worldbuilding") {
    const category = index.worldbuilding.find(
      ({ id }) => id === candidate.categoryId
    );
    if (!category) return undefined;
    const selection = reconcileLongWorkspaceSelection(
      summary,
      index,
      baseSelection(
        summary,
        `worldbuilding:${category.id}`,
        "worldbuilding",
        category.title
      )
    );
    if (!selection) return undefined;
    const item = candidate.itemId
      ? category.format === "list"
        ? category.items.find(({ id }) => id === candidate.itemId)
        : undefined
      : undefined;
    const fileId =
      item?.file.id ??
      (category.format === "text"
        ? category.file.id
        : (category.overview?.id ?? category.items[0]?.file.id));
    return {
      selection: {
        ...selection,
        ...(category.format === "list"
          ? { worldbuildingItemId: item?.id ?? null }
          : {}),
        ...(fileId ? { preferredFileId: fileId } : {})
      },
      ...(fileId ? { focus: { fileId } } : {})
    };
  }
  if (candidate.kind === "character") {
    const character =
      index.characters?.find(({ id }) => id === candidate.characterId) ??
      summary.navigation.characters.find(
        ({ id }) => id === candidate.characterId
      );
    if (!character) return undefined;
    return {
      selection: createLongCharacterGroupSelection(
        summary,
        index,
        character.group,
        character.id
      )
    };
  }
  if (candidate.kind === "character-group") {
    if (!index.characterTypes.some(({ id }) => id === candidate.groupId)) {
      return undefined;
    }
    return {
      selection: createLongCharacterGroupSelection(
        summary,
        index,
        candidate.groupId
      )
    };
  }
  if (candidate.kind === "volume") {
    if (!index.plot.volumes.some(({ id }) => id === candidate.volumeId)) {
      return undefined;
    }
    const selection = bookLineSelection(summary, index);
    return selection
      ? {
          selection: { ...selection, bookLineVolumeId: candidate.volumeId },
          focus: { bookLineVolumeId: candidate.volumeId }
        }
      : undefined;
  }
  if (candidate.kind === "arc") {
    const arc = index.plot.arcs.find(({ id }) => id === candidate.arcId);
    if (!arc) return undefined;
    const selection = createLongPlotPointVolumeSelection(
      summary,
      index,
      arc.volumeId,
      arc.id
    );
    return selection ? { selection } : undefined;
  }
  if (candidate.kind === "chapter-card") {
    const chapter = index.plot.chapterCards.find(
      ({ id }) => id === candidate.chapterCardId
    );
    if (!chapter) return undefined;
    if (candidate.view === "draft") {
      const selection = createLongChapterSelection(summary, index, chapter.id);
      return selection ? { selection } : undefined;
    }
    if (candidate.view === "continuity") {
      const selection = createLongContinuitySelection(
        summary,
        index,
        chapter.id
      );
      if (selection) return { selection };
    }
    const selection = createLongChapterCardVolumeSelection(
      summary,
      index,
      chapter.volumeId,
      chapter.id
    );
    return selection ? { selection } : undefined;
  }
  if (candidate.kind === "story-plot") {
    const storyPlot = (index.plot.storyPlots ?? []).find(
      ({ id }) => id === candidate.storyPlotId
    );
    if (!storyPlot) return undefined;
    return resolveLongFileNavigation(summary, index, storyPlot.file.id);
  }
  if (candidate.kind === "placement") {
    const placement = index.plot.narrativePlacements.find(
      ({ id }) => id === candidate.placementId
    );
    if (!placement) return undefined;
    return resolveLongCandidate(summary, index, {
      kind: "chapter-card",
      chapterCardId: placement.chapterCardId,
      view: "card"
    });
  }
  const thread = candidate.threadId
    ? index.plot.foreshadowing.find(({ id }) => id === candidate.threadId)
    : candidate.beatId
      ? index.plot.foreshadowing.find(({ beats }) =>
          beats.some(({ id }) => id === candidate.beatId)
        )
      : undefined;
  if ((candidate.threadId || candidate.beatId) && !thread) return undefined;
  if (
    candidate.beatId &&
    !thread?.beats.some(({ id }) => id === candidate.beatId)
  ) {
    return undefined;
  }
  const selection = foreshadowingSelection(summary, index);
  return selection
    ? {
        selection,
        focus: {
          ...(thread ? { foreshadowingThreadId: thread.id } : {}),
          ...(candidate.beatId ? { foreshadowingBeatId: candidate.beatId } : {})
        }
      }
    : undefined;
}

export function resolveLongApprovalNavigation(
  target: Extract<ApprovalNavigationTarget, { kind: "long" }>,
  summary: LongBookSummary,
  index: LongWorkspaceIndexSnapshot
): ResolvedLongApprovalNavigation | undefined {
  for (const [candidateIndex, candidate] of target.candidates.entries()) {
    const resolved = resolveLongCandidate(summary, index, candidate);
    if (resolved) return { ...resolved, candidateIndex };
  }
  return undefined;
}
