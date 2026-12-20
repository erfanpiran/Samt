import type { AppTheme } from '../../src/shared/appearance';
import { contextBridge, ipcRenderer } from 'electron';
import {
  BRIDGE_GLOBAL_NAME,
  IPC_CHANNELS,
  type AllowedExternalUrl,
  type AppInfo,
  type DialogLanguage,
  type LabBridge,
  type LogLevel,
  type SaveCsvResult,
  type SaveImageResult,
} from '../../src/shared/bridge';
import type { CaptureRect, ProjectRequest, ProjectResult } from '../../src/shared/projectTransport';
import type { StellariumRequest, StellariumResult } from '../../src/shared/stellarium';

const bridge: LabBridge = Object.freeze({
  setAppearance: (mode: AppTheme, intensity:number): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.setAppearance,mode,intensity),
  stellarium: (request: StellariumRequest): Promise<StellariumResult> => ipcRenderer.invoke(IPC_CHANNELS.stellarium, request),
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(IPC_CHANNELS.getAppInfo),
  getAlwaysOnTop: (): Promise<boolean> => ipcRenderer.invoke(IPC_CHANNELS.getAlwaysOnTop),
  setAlwaysOnTop: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke(IPC_CHANNELS.setAlwaysOnTop, enabled === true),
  log: (level: LogLevel, message: string): void => {
    ipcRenderer.send(IPC_CHANNELS.log, level, String(message));
  },
  saveWindowImage: (language: DialogLanguage, rect?: CaptureRect): Promise<SaveImageResult> => ipcRenderer.invoke(IPC_CHANNELS.saveWindowImage, language, rect),
  saveSceneImage: (language: DialogLanguage, png: string): Promise<SaveImageResult> => ipcRenderer.invoke(IPC_CHANNELS.saveSceneImage, language, png),
  saveCsv: (language: DialogLanguage, suggestedName: string, csv: string): Promise<SaveCsvResult> => ipcRenderer.invoke(IPC_CHANNELS.saveCsv, language, suggestedName, csv),
  openExternal: (url: AllowedExternalUrl): Promise<boolean> => ipcRenderer.invoke(IPC_CHANNELS.openExternal, url),
  project: (request: ProjectRequest): Promise<ProjectResult> => ipcRenderer.invoke(IPC_CHANNELS.project, request),
  onCloseRequested: (listener: () => void): (() => void) => {
    const handler = () => listener(); ipcRenderer.on(IPC_CHANNELS.closeRequested, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.closeRequested, handler);
  },
  approveClose: (approved: boolean): void => ipcRenderer.send(IPC_CHANNELS.closeApproved, approved),
});

contextBridge.exposeInMainWorld(BRIDGE_GLOBAL_NAME, bridge);
