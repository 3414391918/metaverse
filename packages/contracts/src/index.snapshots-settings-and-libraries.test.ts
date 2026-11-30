import { describe, expect, it } from "vitest";
import {
  AppearanceSettingsSchema,
  AppearanceSettingsSnapshotSchema,
  CommandEnvelopeSchema,
  DEFAULT_LIBRARY_AGENT_SETTINGS,
  LibraryAgentSettingsInputSchema,
  createDefaultAppearanceSettings,
  createEnvelope,
  listAppearanceEditorFontFamilyOptions,
  listAppearanceUiFontFamilyOptions,
  resolveAppearanceEditorFontStack,
  resolveAppearanceUiFontStack
} from "./index";

describe("DeepWrite desktop contracts: snapshots-settings-and-libraries", () => {
  it("validates complete library-agent settings and configuration commands", () => {
    expect(
      DEFAULT_LIBRARY_AGENT_SETTINGS.agents.map(({ domain }) => domain)
    ).toEqual(["material", "skill"]);
    const input = {
      agents: DEFAULT_LIBRARY_AGENT_SETTINGS.agents.map((agent) => ({
        domain: agent.domain,
        systemPrompt: agent.systemPrompt,
        readAccess: {
          skills: agent.readAccess.skills.map((skill) => ({ ...skill }))
        }
      }))
    };
    expect(LibraryAgentSettingsInputSchema.parse(input)).toEqual(input);
    expect(
      LibraryAgentSettingsInputSchema.safeParse({
        agents: [input.agents[0], input.agents[0]]
      }).success
    ).toBe(false);
    expect(
      CommandEnvelopeSchema.parse(
        createEnvelope("libraryAgents.save", input, { id: "library-save" })
      ).type
    ).toBe("libraryAgents.save");
    expect(
      CommandEnvelopeSchema.parse(
        createEnvelope(
          "libraryAgents.reset",
          { domain: "skill" },
          { id: "library-reset" }
        )
      ).type
    ).toBe("libraryAgents.reset");
  });

  it("accepts appearance list and save commands with durable settings payloads", () => {
    const settings = createDefaultAppearanceSettings();
    settings.light.uiFontSize = 16.5;
    settings.mode = "dark";

    expect(
      CommandEnvelopeSchema.parse(
        createEnvelope("appearance.list", {}, { id: "appearance-list" })
      ).type
    ).toBe("appearance.list");
    expect(
      CommandEnvelopeSchema.parse(
        createEnvelope("appearance.save", settings, { id: "appearance-save" })
      )
    ).toMatchObject({
      type: "appearance.save",
      payload: {
        mode: "dark",
        light: { uiFontSize: 16.5 }
      }
    });
    expect(
      AppearanceSettingsSnapshotSchema.parse({
        persisted: true,
        settings
      })
    ).toMatchObject({
      persisted: true,
      settings: {
        mode: "dark",
        light: { uiFontSize: 16.5 },
        uiFontFamily: "system",
        editorFontFamily: "song"
      }
    });
  });

  it("defaults missing appearance font families and rejects unknown ids", () => {
    const settings = createDefaultAppearanceSettings();
    const parsed = AppearanceSettingsSchema.parse({
      mode: settings.mode,
      light: settings.light,
      dark: settings.dark
    });
    expect(parsed.uiFontFamily).toBe("system");
    expect(parsed.editorFontFamily).toBe("song");
    expect(resolveAppearanceUiFontStack("sans")).toContain("PingFang SC");
    expect(resolveAppearanceEditorFontStack("kai")).toContain("Kaiti SC");
    expect(resolveAppearanceUiFontStack("missing")).toBe(
      resolveAppearanceUiFontStack("system")
    );
    expect(
      listAppearanceUiFontFamilyOptions().map((option) => option.value)
    ).toEqual(["system", "sans", "yuan"]);
    expect(
      listAppearanceEditorFontFamilyOptions().map((option) => option.value)
    ).toEqual(["song", "kai", "fangsong", "sans", "yuan"]);
    expect(
      AppearanceSettingsSchema.safeParse({
        ...settings,
        uiFontFamily: "comic-sans"
      } as unknown).success
    ).toBe(false);
    expect(
      AppearanceSettingsSchema.safeParse({
        ...settings,
        editorFontFamily: "times"
      } as unknown).success
    ).toBe(false);
  });
});
