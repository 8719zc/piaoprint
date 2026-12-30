import { contextBridge, ipcRenderer } from 'electron'
import type { PersistedPreferences, PiaoPrintBridge, PrintJobPayload, SaveBinaryOptions } from '../shared/types'

const api: PiaoPrintBridge = {
  getAppInfo: () => ipcRenderer.invoke('app:get-info'),
  loadPreferences: () => ipcRenderer.invoke('settings:load'),
  savePreferences: (prefs: PersistedPreferences) => ipcRenderer.invoke('settings:save', prefs),
  selectLocalFiles: () => ipcRenderer.invoke('dialog:select-files'),
  selectLocalFolder: () => ipcRenderer.invoke('dialog:select-folder'),
  downloadUrls: (urls: string[]) => ipcRenderer.invoke('invoice:download-urls', urls),
  listPrinters: () => ipcRenderer.invoke('printer:list'),
  savePdf: (bytes: Uint8Array, defaultFileName: string) =>
    ipcRenderer.invoke('pdf:save', { bytes, defaultFileName }),
  saveBinaryFile: (options: SaveBinaryOptions) => ipcRenderer.invoke('file:save-binary', options),
  printPages: (payload: PrintJobPayload) => ipcRenderer.invoke('pdf:print', payload),
  openPath: (targetPath: string) => ipcRenderer.invoke('shell:open-path', targetPath),
  showItemInFolder: (targetPath: string) => ipcRenderer.invoke('shell:show-in-folder', targetPath),
}

contextBridge.exposeInMainWorld('piaoprint', api)
