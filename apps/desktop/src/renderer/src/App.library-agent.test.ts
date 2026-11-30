import { describe, expect, it } from "vitest";
import appSource from "./test-support/workspaceShellSource";
import settingsCoordinatorSource from "./composables/useSettingsFeatureCoordinator.ts?raw";

describe("library management agent wiring", () => {
  it("loads and saves both library agent settings without loading the catalog again", () => {
    expect(appSource).toContain("loadLibraryAgentSettings,");
    expect(appSource).toContain("saveLibraryAgentSettings,");
    expect(appSource).toMatch(/\bresetLibraryAgentSettings\b/u);
    expect(settingsCoordinatorSource).toContain("api.libraryAgents.list()");
    expect(settingsCoordinatorSource).toContain(
      "settingsStore.ensureLibraryAgentsLoaded"
    );
    expect(settingsCoordinatorSource).toContain(
      "api.libraryAgents.save(settings)"
    );
    expect(settingsCoordinatorSource).toContain(
      "api.libraryAgents.reset(domain)"
    );
    expect(settingsCoordinatorSource).not.toMatch(
      /saveLibraryAgentSettings[\s\S]{0,900}catalog\.snapshot\(/u
    );
  });
});
