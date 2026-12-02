import { onBeforeUnmount, type ComponentPublicInstance } from "vue";
import {
  isLongWorkspaceEditorPort,
  type LongWorkspaceEditorPort
} from "./useLongWorkspaceSessionCoordinator";

export function useLongWorkspaceModuleEditorBridge(options: {
  publish(port: LongWorkspaceEditorPort | null): void;
}) {
  let currentEditorPort: LongWorkspaceEditorPort | null = null;

  function captureEditorPort(
    instance: Element | ComponentPublicInstance | null
  ): void {
    const nextPort = isLongWorkspaceEditorPort(instance) ? instance : null;
    if (nextPort === currentEditorPort) return;
    currentEditorPort = nextPort;
    options.publish(nextPort);
  }

  onBeforeUnmount(() => {
    if (!currentEditorPort) return;
    currentEditorPort = null;
    options.publish(null);
  });

  return {
    captureEditorPort
  };
}
