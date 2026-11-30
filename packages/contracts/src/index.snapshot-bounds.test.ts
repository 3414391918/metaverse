import { describe, expect, it } from "vitest";
import {
  ExpertDraftFileSnapshotSchema,
  ExpertDraftSchema,
  SHORT_WORKSPACE_FILE_MAX_CHARACTERS,
  ShortCharacterItemSnapshotSchema,
  ShortWorkspaceStageSnapshotSchema,
  createShortWorkspaceContentRevision
} from "./index";

describe("desktop contracts: text snapshot bounds", () => {
  it("uses one 32 MiB character boundary across stored and runtime text files", () => {
    const atLimit = "a".repeat(SHORT_WORKSPACE_FILE_MAX_CHARACTERS);
    const overLimit = `${atLimit}a`;
    const revision = "v1:0:811c9dc5";
    const draftSection = {
      id: "section-1",
      title: "第一节",
      wordCountRequirement: "",
      body: atLimit,
      characterState: ""
    };
    const draftFile = {
      documentId: "d".repeat(4_096),
      title: "第一节·正文",
      content: atLimit,
      revision
    };
    const stage = {
      stageId: "outline" as const,
      title: "大纲",
      content: atLimit,
      revision
    };
    expect(
      ExpertDraftSchema.safeParse({ sections: [draftSection] }).success
    ).toBe(true);
    expect(ExpertDraftFileSnapshotSchema.safeParse(draftFile).success).toBe(
      true
    );
    expect(
      ExpertDraftFileSnapshotSchema.safeParse({
        ...draftFile,
        title: "节".repeat(256),
        content: ""
      }).success
    ).toBe(true);
    expect(ShortWorkspaceStageSnapshotSchema.safeParse(stage).success).toBe(
      true
    );

    expect(
      ExpertDraftSchema.safeParse({
        sections: [{ ...draftSection, body: overLimit }]
      }).success
    ).toBe(false);
    expect(
      ExpertDraftFileSnapshotSchema.safeParse({
        ...draftFile,
        content: overLimit
      }).success
    ).toBe(false);
    expect(
      ExpertDraftFileSnapshotSchema.safeParse({
        ...draftFile,
        documentId: "d".repeat(4_097),
        content: ""
      }).success
    ).toBe(false);
    expect(
      ExpertDraftFileSnapshotSchema.safeParse({
        ...draftFile,
        title: "节".repeat(257),
        content: ""
      }).success
    ).toBe(false);
    expect(
      ShortWorkspaceStageSnapshotSchema.safeParse({
        ...stage,
        content: overLimit
      }).success
    ).toBe(false);
  });
  it("requires truthful truncation metadata across bounded text snapshots", () => {
    const revision = createShortWorkspaceContentRevision("前段");
    const bounded = { content: "前段", truncated: true, originalLength: 10 };
    expect(() =>
      ShortWorkspaceStageSnapshotSchema.parse({
        stageId: "outline",
        title: "大纲",
        revision,
        ...bounded
      })
    ).not.toThrow();
    expect(() =>
      ShortWorkspaceStageSnapshotSchema.parse({
        stageId: "outline",
        title: "大纲",
        revision,
        content: "前段",
        originalLength: 10
      })
    ).toThrow();
    expect(() =>
      ShortCharacterItemSnapshotSchema.parse({
        id: "character-1",
        title: "林默",
        order: 1,
        revision,
        ...bounded
      })
    ).not.toThrow();
    expect(() =>
      ShortCharacterItemSnapshotSchema.parse({
        id: "character-1",
        title: "林默",
        order: 1,
        revision,
        content: "前段",
        truncated: true
      })
    ).toThrow();
  });
});
