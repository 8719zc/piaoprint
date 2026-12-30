import type {
  ColorPrintMode,
  CutLineStyle,
  LayoutSettings,
  PaperOrientation,
  PaperSize,
  PerPageMode,
  PersistedPreferences,
  PresetTemplateId,
  PrintPreferences,
  ViewPreferences,
} from '@shared/types'
import { createDefaultLayoutSettings } from './layoutEngine'

export const PREFERENCES_SCHEMA_VERSION = 1
const LOCAL_STORAGE_KEY = 'piaoprint:user-preferences:v1'

const VALID_PRESETS = new Set<PresetTemplateId>([
  'wps_2up_a4',
  'wps_4up_a4',
  'wps_1up_a4',
  'wps_mixed_compact',
  'wps_a5_single',
  'custom',
])
const VALID_PAPERS = new Set<PaperSize>(['A4', 'A5'])
const VALID_ORIENTATIONS = new Set<PaperOrientation>(['portrait', 'landscape'])
const VALID_PER_PAGE = new Set<PerPageMode>([1, 2, 4])
const VALID_COLOR_MODES = new Set<ColorPrintMode>(['original', 'grayscale', 'enhance'])
const VALID_CUT_STYLES = new Set<CutLineStyle>(['none', 'dashed', 'corner'])

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback
  return Math.max(min, Math.min(max, val))
}

export function createDefaultPrintPreferences(): PrintPreferences {
  return {
    deviceName: '',
    copies: 1,
    color: true,
    silent: false,
  }
}

export function createDefaultViewPreferences(): ViewPreferences {
  return {
    zoom: 0.92,
    viewMode: 'scroll',
  }
}

export function createDefaultPersistedPreferences(): PersistedPreferences {
  return {
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    updatedAt: Date.now(),
    layout: createDefaultLayoutSettings(),
    view: createDefaultViewPreferences(),
    print: createDefaultPrintPreferences(),
  }
}

/**
 * 将磁盘或 localStorage 读取到的部分/旧版配置安全合并为完整合法的 PersistedPreferences
 */
export function sanitizePreferences(raw: unknown): PersistedPreferences {
  const defaults = createDefaultPersistedPreferences()
  if (!raw || typeof raw !== 'object') {
    return defaults
  }

  const obj = raw as Partial<PersistedPreferences>
  const rawLayout = (obj.layout && typeof obj.layout === 'object' ? obj.layout : {}) as Partial<LayoutSettings>
  const rawView = (obj.view && typeof obj.view === 'object' ? obj.view : {}) as Partial<ViewPreferences>
  const rawPrint = (obj.print && typeof obj.print === 'object' ? obj.print : {}) as Partial<PrintPreferences>

  const defL = defaults.layout
  const layout: LayoutSettings = {
    presetId: VALID_PRESETS.has(rawLayout.presetId as PresetTemplateId)
      ? (rawLayout.presetId as PresetTemplateId)
      : defL.presetId,
    paperSize: VALID_PAPERS.has(rawLayout.paperSize as PaperSize)
      ? (rawLayout.paperSize as PaperSize)
      : defL.paperSize,
    orientation: VALID_ORIENTATIONS.has(rawLayout.orientation as PaperOrientation)
      ? (rawLayout.orientation as PaperOrientation)
      : defL.orientation,
    perPage: VALID_PER_PAGE.has(rawLayout.perPage as PerPageMode)
      ? (rawLayout.perPage as PerPageMode)
      : defL.perPage,
    autoTrim: typeof rawLayout.autoTrim === 'boolean' ? rawLayout.autoTrim : defL.autoTrim,
    trimPaddingMm: clampNumber(rawLayout.trimPaddingMm, defL.trimPaddingMm, 0, 6),
    autoRotate: typeof rawLayout.autoRotate === 'boolean' ? rawLayout.autoRotate : defL.autoRotate,
    cutLineStyle: VALID_CUT_STYLES.has(rawLayout.cutLineStyle as CutLineStyle)
      ? (rawLayout.cutLineStyle as CutLineStyle)
      : defL.cutLineStyle,
    showBorder: typeof rawLayout.showBorder === 'boolean' ? rawLayout.showBorder : defL.showBorder,
    marginTopMm: clampNumber(rawLayout.marginTopMm, defL.marginTopMm, 2, 30),
    marginRightMm: clampNumber(rawLayout.marginRightMm, defL.marginRightMm, 2, 30),
    marginBottomMm: clampNumber(rawLayout.marginBottomMm, defL.marginBottomMm, 2, 30),
    marginLeftMm: clampNumber(rawLayout.marginLeftMm, defL.marginLeftMm, 2, 30),
    bindingMarginMm: clampNumber(rawLayout.bindingMarginMm, defL.bindingMarginMm, 0, 30),
    gapMm: clampNumber(rawLayout.gapMm, defL.gapMm, 0, 25),
    colorMode: VALID_COLOR_MODES.has(rawLayout.colorMode as ColorPrintMode)
      ? (rawLayout.colorMode as ColorPrintMode)
      : defL.colorMode,
    showHeaderFooter:
      typeof rawLayout.showHeaderFooter === 'boolean'
        ? rawLayout.showHeaderFooter
        : defL.showHeaderFooter,
    headerTitle: typeof rawLayout.headerTitle === 'string' ? rawLayout.headerTitle : defL.headerTitle,
    showPageNumber:
      typeof rawLayout.showPageNumber === 'boolean' ? rawLayout.showPageNumber : defL.showPageNumber,
    showPageAmount:
      typeof rawLayout.showPageAmount === 'boolean' ? rawLayout.showPageAmount : defL.showPageAmount,
    includeSummaryCover:
      typeof rawLayout.includeSummaryCover === 'boolean'
        ? rawLayout.includeSummaryCover
        : defL.includeSummaryCover,
    coverDepartment:
      typeof rawLayout.coverDepartment === 'string' ? rawLayout.coverDepartment : defL.coverDepartment,
    coverApplicant:
      typeof rawLayout.coverApplicant === 'string' ? rawLayout.coverApplicant : defL.coverApplicant,
    coverRemark: typeof rawLayout.coverRemark === 'string' ? rawLayout.coverRemark : defL.coverRemark,
  }

  const view: ViewPreferences = {
    zoom: Math.round(clampNumber(rawView.zoom, defaults.view.zoom, 0.55, 1.45) * 100) / 100,
    viewMode: rawView.viewMode === 'single' ? 'single' : 'scroll',
  }

  const print: PrintPreferences = {
    deviceName: typeof rawPrint.deviceName === 'string' ? rawPrint.deviceName : '',
    copies: Math.round(clampNumber(rawPrint.copies, 1, 1, 99)),
    color: typeof rawPrint.color === 'boolean' ? rawPrint.color : true,
    silent: typeof rawPrint.silent === 'boolean' ? rawPrint.silent : false,
  }

  return {
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
    layout,
    view,
    print,
  }
}

/**
 * 首帧同步从 localStorage 读取（避免界面加载闪烁）
 */
export function loadLocalPreferencesSync(): PersistedPreferences | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return null
    return sanitizePreferences(JSON.parse(raw))
  } catch {
    return null
  }
}

/**
 * 双写保存：同步写入 localStorage，并异步持久化到 Electron userData 本地 JSON 文件
 */
export async function persistPreferences(prefs: PersistedPreferences): Promise<void> {
  const payload: PersistedPreferences = {
    ...prefs,
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    updatedAt: Date.now(),
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload))
    }
  } catch {
    // ignore storage quota errors
  }

  if (typeof window !== 'undefined' && window.piaoprint) {
    try {
      await window.piaoprint.savePreferences(payload)
    } catch {
      // ignore IPC errors
    }
  }
}

/**
 * 从 Electron 本地配置文件读取权威配置（如文件更新于 localStorage 或 localStorage 为空时优先采用）
 */
export async function loadAuthoritativePreferences(): Promise<PersistedPreferences | null> {
  const local = loadLocalPreferencesSync()
  if (typeof window !== 'undefined' && window.piaoprint) {
    try {
      const diskRaw = await window.piaoprint.loadPreferences()
      if (diskRaw) {
        const disk = sanitizePreferences(diskRaw)
        if (!local || disk.updatedAt >= local.updatedAt) {
          // 顺手回填 localStorage，保证下次启动零闪烁
          try {
            window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(disk))
          } catch {
            // ignore
          }
          return disk
        }
      }
    } catch {
      // fallback to local
    }
  }
  return local
}
