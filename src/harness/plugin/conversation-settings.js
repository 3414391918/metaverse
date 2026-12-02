/** Session preferences use the same live forms and model catalog as the main UI. */
export function createConversationSettings(
  React,
  ctx,
  { t, useSource, report }
) {
  const { createElement: h, useState, useRef, useEffect } = React;
  function CompactionModelSetting() {
    const form = ctx.configForms.get("agent-default-model");
    const settings = useSource(form);
    const adapters = useSource(ctx.configForms.get("llm-pi-ai"));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const groups = Object.entries(adapters.value?.providers ?? {})
      .filter(([, provider]) => provider.models?.length)
      .map(([id, provider]) => ({
        id,
        name: provider.displayName || id,
        models: provider.models
      }));
    const provider = settings.value?.summarizationProvider;
    const model = settings.value?.summarizationModel;
    const value = provider && model ? JSON.stringify([provider, model]) : "";
    const missing =
      value &&
      !groups.some(
        (group) =>
          group.id === provider &&
          group.models.some((entry) => entry.id === model)
      );
    const change = async (event) => {
      const [nextProvider, nextModel] = event.target.value
        ? JSON.parse(event.target.value)
        : ["", ""];
      setSaving(true);
      setError("");
      try {
        const saved = await form.mutate([
          { op: "set", path: ["summarizationProvider"], value: nextProvider },
          { op: "set", path: ["summarizationModel"], value: nextModel }
        ]);
        if (!saved) setError(t("无法保存压缩模型"));
      } catch (reason) {
        setError(String(reason.message ?? reason));
      } finally {
        setSaving(false);
      }
    };
    return h(
      React.Fragment,
      null,
      h(
        "label",
        null,
        t("上下文压缩模型"),
        h(
          "select",
          {
            className: "mv-model-select",
            value,
            disabled:
              saving ||
              settings.status !== "ready" ||
              !settings.writable ||
              adapters.status !== "ready",
            onChange: change
          },
          h("option", { value: "" }, t("跟随会话模型")),
          missing &&
            h(
              "option",
              { value, disabled: true },
              model + " · " + t("所选模型已不可用")
            ),
          groups.map((group) =>
            h(
              "optgroup",
              { key: group.id, label: group.name },
              group.models.map((entry) =>
                h(
                  "option",
                  {
                    key: entry.id,
                    value: JSON.stringify([group.id, entry.id])
                  },
                  entry.name || entry.id
                )
              )
            )
          )
        )
      ),
      (error || adapters.status === "unavailable") &&
        h(
          "div",
          { className: "mv-error", role: "alert" },
          error || t("加载模型失败")
        )
    );
  }
  function SettingsDialog({ renderSlot, close }) {
    const form = ctx.configForms.get("ui-settings");
    const state = useSource(form);
    const dialog = useRef(null);
    useEffect(() => {
      const previous = document.activeElement;
      const key = (e) => {
        if (
          e.defaultPrevented ||
          dialog.current?.querySelector(
            '[aria-haspopup="menu"][aria-expanded="true"]'
          )
        )
          return;
        if (e.key === "Escape") close();
        if (e.key !== "Tab") return;
        const controls = [
          ...dialog.current.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]'
          )
        ].filter((el) => el.getClientRects().length);
        const first = controls[0],
          last = controls.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      };
      document.addEventListener("keydown", key);
      return () => {
        document.removeEventListener("keydown", key);
        previous?.focus();
      };
    }, [close]);
    return h(
      "div",
      {
        className: "mv-backdrop",
        onMouseDown: (e) => {
          if (e.target === e.currentTarget) close();
        }
      },
      h(
        "section",
        {
          className: "mv-dialog",
          ref: dialog,
          role: "dialog",
          "aria-modal": true,
          "aria-label": t("会话设置")
        },
        h(
          "header",
          null,
          h("strong", null, t("会话设置")),
          h(
            "button",
            {
              onClick: close,
              "aria-label": t("关闭会话设置"),
              autoFocus: true
            },
            t("关闭")
          )
        ),
        renderSlot("settings.general.item", {}, { only: "transcript-view" }),
        h(
          "label",
          null,
          t("显示代码工作视图"),
          h("input", {
            type: "checkbox",
            checked: state.value?.enabled === true,
            disabled: !state.writable,
            onChange: (e) => {
              void form.set("enabled", e.target.checked).catch(report);
            }
          })
        ),
        renderSlot("settings.general.item", {}, { only: "composer-enter" }),
        h(CompactionModelSetting)
      )
    );
  }
  return SettingsDialog;
}
