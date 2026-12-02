/** Session restoration selects an internal panel; it must not navigate host settings. */
export function sessionPanelPatch(currentScreen, panelId) {
  const settings = ["models", "plugins", "presets"].includes(currentScreen);
  return {
    activePanelId: panelId,
    screen: settings
      ? currentScreen
      : panelId === "plugins"
        ? "plugins"
        : "assistant"
  };
}

/** Match the sidebar's visibility rules for blanks and subagent conversations. */
export function assistantSessionView(workspace, sessions) {
  if (!workspace || sessions.phase !== "ready") return "loading";
  if (
    Object.values(sessions.byId).some(
      (session) => session.retainedBy.mainView > 0
    )
  )
    return "conversation";
  const hasHistory = workspace.sessionIds.some((id) => {
    const session = sessions.byId[id];
    return session && !session.blank && session.origin !== "subagent";
  });
  return hasHistory ? "unselected" : "empty";
}
