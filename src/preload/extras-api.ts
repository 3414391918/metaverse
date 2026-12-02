import { ipcRenderer } from "electron";
import {
  APP_ALERT_ACKNOWLEDGE_DESKTOP_CHANNEL,
  APP_ALERT_GET_CHANNEL,
  AppAlertDesktopRevisionSchema,
  AppAlertSnapshotSchema,
  UPDATE_CHECK_CHANNEL,
  UPDATE_DOWNLOAD_CHANNEL,
  UPDATE_GET_STATE_CHANNEL,
  UPDATE_INSTALL_CHANNEL,
  UPDATE_STATE_EVENT_CHANNEL,
  UpdateStateSchema,
  type AppAlertSnapshot,
  type DeepWriteApi,
  type UpdateState
} from "@deepwrite/contracts";
export async function getUpdateState(): Promise<UpdateState> {
  return UpdateStateSchema.parse(
    await ipcRenderer.invoke(UPDATE_GET_STATE_CHANNEL)
  );
}
export async function checkForUpdates(): Promise<UpdateState> {
  return UpdateStateSchema.parse(
    await ipcRenderer.invoke(UPDATE_CHECK_CHANNEL)
  );
}
export async function downloadUpdate(): Promise<UpdateState> {
  return UpdateStateSchema.parse(
    await ipcRenderer.invoke(UPDATE_DOWNLOAD_CHANNEL)
  );
}
export async function installUpdate(): Promise<void> {
  await ipcRenderer.invoke(UPDATE_INSTALL_CHANNEL);
}
export async function getAppAlerts(): Promise<AppAlertSnapshot> {
  return AppAlertSnapshotSchema.parse(
    await ipcRenderer.invoke(APP_ALERT_GET_CHANNEL)
  );
}
export async function acknowledgeDesktopAlert(
  rawRevision: string
): Promise<void> {
  const revision = AppAlertDesktopRevisionSchema.parse(rawRevision);
  await ipcRenderer.invoke(APP_ALERT_ACKNOWLEDGE_DESKTOP_CHANNEL, revision);
}
export const updates: DeepWriteApi["updates"] = {
  getState: getUpdateState,
  check: checkForUpdates,
  download: downloadUpdate,
  install: installUpdate,
  subscribe(listener: (state: UpdateState) => void): () => void {
    const handler = (
      _event: Electron.IpcRendererEvent,
      rawState: unknown
    ): void => {
      const parsed = UpdateStateSchema.safeParse(rawState);
      if (!parsed.success) {
        console.warn("DeepWrite discarded an invalid update state event.");
        return;
      }
      listener(parsed.data);
    };
    ipcRenderer.on(UPDATE_STATE_EVENT_CHANNEL, handler);
    return () =>
      ipcRenderer.removeListener(UPDATE_STATE_EVENT_CHANNEL, handler);
  }
};
export const appAlerts: DeepWriteApi["appAlerts"] = {
  get: getAppAlerts,
  acknowledgeDesktop: acknowledgeDesktopAlert
};
