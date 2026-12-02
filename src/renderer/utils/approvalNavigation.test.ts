import { describe, expect, it } from "vitest";
import type {
  LongBookSummary,
  LongWorkspaceIndexSnapshot
} from "@deepwrite/contracts";
import { resolveLongApprovalNavigation } from "./approvalNavigation";

describe("long approval navigation against the latest index", () => {
  const file = {
    id: "world_item_file",
    path: "world/rules/item.md",
    revision: "revision_world_item"
  };
  const summary = {
    id: "long_book",
    title: "测试小说",
    navigation: {
      worldbuilding: [],
      characters: [],
      characterTypes: [],
      volumes: [],
      arcs: [],
      chapterCards: []
    }
  } as unknown as LongBookSummary;
  const index = {
    bookLine: {
      id: "book_line",
      path: "plot/book-line.md",
      revision: "revision_book_line"
    },
    characterOverview: null,
    characterTypes: [],
    characters: [],
    characterFiles: [],
    worldbuilding: [
      {
        id: "world_rules",
        title: "规则",
        order: 1,
        format: "list",
        overview: null,
        items: [
          {
            id: "world_item",
            title: "魔法规则",
            order: 1,
            file
          }
        ]
      }
    ],
    chapters: [],
    plot: {
      volumes: [],
      arcs: [],
      chapterCards: [],
      storyPlots: [],
      narrativePlacements: [],
      foreshadowing: []
    },
    ledger: { commits: [] }
  } as unknown as LongWorkspaceIndexSnapshot;

  it("resolves an exact worldbuilding file", () => {
    const resolved = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [
          { kind: "file", fileId: file.id },
          { kind: "root", root: "worldbuilding" }
        ]
      },
      summary,
      index
    );
    expect(resolved?.selection.key).toBe("worldbuilding:world_rules");
    expect(resolved?.selection.worldbuildingItemId).toBe("world_item");
    expect(resolved?.selection.preferredFileId).toBe(file.id);
    expect(resolved?.focus).toEqual({ fileId: file.id });
    expect(resolved?.candidateIndex).toBe(0);
  });

  it("falls back to the requested parent when the exact file is gone", () => {
    const resolved = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [
          { kind: "file", fileId: "missing_file" },
          { kind: "root", root: "worldbuilding" }
        ]
      },
      summary,
      index
    );
    expect(resolved?.selection.key).toBe("root:worldbuilding");
    expect(resolved?.candidateIndex).toBe(1);
  });

  it("focuses exact character files and keeps the character selected", () => {
    const characterFile = {
      id: "character_core",
      path: "characters/hero/core.md",
      revision: "revision_character_core"
    };
    const characterSummary = {
      ...summary,
      navigation: {
        ...summary.navigation,
        characters: [
          {
            id: "character_hero",
            name: "主角",
            group: "protagonist",
            order: 1
          }
        ]
      }
    } as unknown as LongBookSummary;
    const characterIndex = {
      ...index,
      characterTypes: [{ id: "protagonist", title: "主角", order: 1 }],
      characterFiles: [
        {
          characterId: "character_hero",
          coreProfile: characterFile,
          relationships: {
            id: "character_relationships",
            path: "characters/hero/relationships.md",
            revision: "revision_relationships"
          },
          currentState: {
            id: "character_state",
            path: "characters/hero/state.md",
            revision: "revision_state"
          },
          history: {
            id: "character_history",
            path: "characters/hero/history.md",
            revision: "revision_history"
          }
        }
      ]
    } as unknown as LongWorkspaceIndexSnapshot;
    const resolved = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [
          { kind: "file", fileId: characterFile.id },
          { kind: "root", root: "character_design" }
        ]
      },
      characterSummary,
      characterIndex
    );
    expect(resolved?.selection.characterId).toBe("character_hero");
    expect(resolved?.selection.preferredFileId).toBe(characterFile.id);
    expect(resolved?.focus).toEqual({ fileId: characterFile.id });

    const staleCharacterSummary = {
      ...characterSummary,
      navigation: {
        ...characterSummary.navigation,
        characters: []
      }
    } as unknown as LongBookSummary;
    const staleResolved = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [
          { kind: "file", fileId: characterFile.id },
          { kind: "root", root: "character_design" }
        ]
      },
      staleCharacterSummary,
      {
        ...characterIndex,
        characters: [
          {
            id: "character_hero",
            name: "主角",
            group: "protagonist",
            order: 1
          }
        ]
      } as unknown as LongWorkspaceIndexSnapshot
    );
    expect(staleResolved?.selection.characterId).toBe("character_hero");
    expect(staleResolved?.selection.preferredFileId).toBe(characterFile.id);
  });

  it("focuses chapter body and continuity files in their exact editor tabs", () => {
    const chapterBody = {
      id: "chapter_body",
      path: "draft/chapter.md",
      revision: "revision_chapter_body"
    };
    const handoff = {
      id: "chapter_handoff",
      path: "continuity/handoff.md",
      revision: "revision_handoff"
    };
    const chapterSummary = {
      ...summary,
      navigation: {
        ...summary.navigation,
        volumes: [{ id: "volume_one", title: "第一卷", order: 1 }],
        chapterCards: [
          {
            id: "chapter_one",
            title: "第一章",
            volumeId: "volume_one",
            narrativeOrder: 1
          }
        ]
      }
    } as unknown as LongBookSummary;
    const chapterIndex = {
      ...index,
      chapters: [
        {
          chapterCardId: "chapter_one",
          body: chapterBody,
          card: {
            id: "chapter_card",
            path: "plot/chapter-card.md",
            revision: "revision_chapter_card"
          },
          characterState: {
            id: "chapter_state",
            path: "continuity/state.md",
            revision: "revision_state"
          },
          handoff,
          foreshadowingChanges: {
            id: "chapter_foreshadowing",
            path: "continuity/foreshadowing.md",
            revision: "revision_foreshadowing"
          },
          worldReveals: null,
          characterContinuity: [],
          bodyStatus: "written",
          commitId: null
        }
      ],
      plot: {
        ...index.plot,
        volumes: [{ id: "volume_one", title: "第一卷", order: 1 }],
        chapterCards: [
          {
            id: "chapter_one",
            title: "第一章",
            volumeId: "volume_one",
            narrativeOrder: 1
          }
        ]
      }
    } as unknown as LongWorkspaceIndexSnapshot;
    const draft = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [{ kind: "file", fileId: chapterBody.id }]
      },
      chapterSummary,
      chapterIndex
    );
    const continuity = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [{ kind: "file", fileId: handoff.id }]
      },
      chapterSummary,
      chapterIndex
    );
    expect(draft?.selection.key).toBe("chapter:chapter_one");
    expect(draft?.selection.preferredFileId).toBe(chapterBody.id);
    expect(continuity?.selection.key).toBe("continuity:chapter_one");
    expect(continuity?.selection.preferredFileId).toBe(handoff.id);
  });

  it("selects the exact volume for a structure proposal", () => {
    const volumeSummary = {
      ...summary,
      navigation: {
        ...summary.navigation,
        volumes: [{ id: "volume_one", title: "第一卷", order: 1 }]
      }
    } as unknown as LongBookSummary;
    const volumeIndex = {
      ...index,
      plot: {
        ...index.plot,
        volumes: [{ id: "volume_one", title: "第一卷", order: 1 }]
      }
    } as unknown as LongWorkspaceIndexSnapshot;
    const resolved = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [{ kind: "volume", volumeId: "volume_one" }]
      },
      volumeSummary,
      volumeIndex
    );
    expect(resolved?.selection.key).toBe("plot-design:book-line");
    expect(resolved?.selection.bookLineVolumeId).toBe("volume_one");
    expect(resolved?.focus).toEqual({ bookLineVolumeId: "volume_one" });
  });

  it("resolves a chapter body from the index when book navigation is stale", () => {
    const chapterBody = {
      id: "chapter_body",
      path: "draft/chapter.md",
      revision: "revision_chapter_body"
    };
    const staleSummary = {
      ...summary,
      navigation: {
        ...summary.navigation,
        volumes: [],
        chapterCards: []
      }
    } as unknown as LongBookSummary;
    const chapterIndex = {
      ...index,
      chapters: [
        {
          chapterCardId: "chapter_one",
          body: chapterBody,
          card: {
            id: "chapter_card",
            path: "plot/chapter-card.md",
            revision: "revision_chapter_card"
          },
          characterState: {
            id: "chapter_state",
            path: "continuity/state.md",
            revision: "revision_state"
          },
          handoff: {
            id: "chapter_handoff",
            path: "continuity/handoff.md",
            revision: "revision_handoff"
          },
          foreshadowingChanges: {
            id: "chapter_foreshadowing",
            path: "continuity/foreshadowing.md",
            revision: "revision_foreshadowing"
          },
          worldReveals: null,
          characterContinuity: [],
          bodyStatus: "written",
          commitId: null
        }
      ],
      plot: {
        ...index.plot,
        volumes: [{ id: "volume_one", title: "第一卷", order: 1 }],
        chapterCards: [
          {
            id: "chapter_one",
            title: "第一章",
            volumeId: "volume_one",
            narrativeOrder: 1
          }
        ]
      }
    } as unknown as LongWorkspaceIndexSnapshot;
    const resolved = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [
          { kind: "file", fileId: chapterBody.id },
          { kind: "root", root: "draft" }
        ]
      },
      staleSummary,
      chapterIndex
    );
    expect(resolved?.selection.key).toBe("chapter:chapter_one");
    expect(resolved?.selection.preferredFileId).toBe(chapterBody.id);
    expect(resolved?.candidateIndex).toBe(0);
  });

  it("keeps a worldbuilding category when the exact item is gone", () => {
    const resolved = resolveLongApprovalNavigation(
      {
        kind: "long",
        bookId: "long_book",
        candidates: [
          {
            kind: "worldbuilding",
            categoryId: "world_rules",
            itemId: "missing_item"
          },
          { kind: "root", root: "worldbuilding" }
        ]
      },
      summary,
      index
    );
    expect(resolved?.selection.key).toBe("worldbuilding:world_rules");
    expect(resolved?.selection.worldbuildingItemId).toBeNull();
    expect(resolved?.candidateIndex).toBe(0);
  });
});
