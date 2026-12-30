<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Link2,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  Rows2,
  Sparkles,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next'
import type {
  AppVersionInfo,
  CropBox,
  InvoiceCategory,
  InvoiceItem,
  InvoiceTrimMode,
  LayoutSettings,
  PrintPreferences,
  PrinterDevice,
} from '@shared/types'
import { APP_PRODUCT_NAME, APP_VERSION } from '@shared/version'
import { buildArchiveZipBytes, buildReimbursementCsv } from '@/core/exportBundle'
import { parseInvoiceFile } from '@/core/invoiceParser'
import {
  computeComposedSheets,
  createDefaultLayoutSettings,
  formatCurrency,
  type LayoutPresetDefinition,
} from '@/core/layoutEngine'
import { applyDuplicateDetection, extractUrlsFromText } from '@/core/metadataExtractor'
import {
  PREFERENCES_SCHEMA_VERSION,
  createDefaultPrintPreferences,
  createDefaultViewPreferences,
  loadAuthoritativePreferences,
  loadLocalPreferencesSync,
  persistPreferences,
} from '@/core/preferencesStore'
import { generateDemoInvoices } from '@/core/sampleGenerator'
import { exportComposedPdf, renderSheetToCanvas } from '@/core/sheetRenderer'
import AboutVersionModal from '@/components/AboutVersionModal.vue'
import logoUrl from '../../assets/logo.svg'
import InvoiceEditModal from '@/components/InvoiceEditModal.vue'
import InvoiceQueuePanel, { type QueueSortKey } from '@/components/InvoiceQueuePanel.vue'
import LayoutSettingsPanel from '@/components/LayoutSettingsPanel.vue'
import LocalImportModal from '@/components/LocalImportModal.vue'
import PrintDialogModal from '@/components/PrintDialogModal.vue'
import SheetPreviewCanvas from '@/components/SheetPreviewCanvas.vue'
import UrlImportModal, { type UrlImportItemStatus } from '@/components/UrlImportModal.vue'

const initialPrefs = loadLocalPreferencesSync()

const items = ref<InvoiceItem[]>([])
const settings = ref<LayoutSettings>(initialPrefs?.layout ?? createDefaultLayoutSettings())
const appInfo = ref<AppVersionInfo | null>(null)

// 预览与打印偏好（自动持久化）
const zoom = ref(initialPrefs?.view.zoom ?? createDefaultViewPreferences().zoom)
const viewMode = ref<'scroll' | 'single'>(
  initialPrefs?.view.viewMode ?? createDefaultViewPreferences().viewMode,
)
const printPrefs = ref<PrintPreferences>(initialPrefs?.print ?? createDefaultPrintPreferences())
const activePageIdx = ref(0)
const autoFit = ref(true)
const spreadPreference = ref<'auto' | 'single_col' | 'two_col'>('auto')
const leftCollapsed = ref(false)
const rightCollapsed = ref(false)
const previewStageRef = ref<HTMLElement | null>(null)
const stageWidth = ref(760)
const stageHeight = ref(760)
let stageObserver: ResizeObserver | null = null
let prefsHydrated = false
let savePrefsTimer: ReturnType<typeof setTimeout> | null = null

function buildCurrentPreferencesPayload() {
  return {
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    updatedAt: Date.now(),
    layout: { ...settings.value },
    view: {
      zoom: zoom.value,
      viewMode: viewMode.value,
    },
    print: { ...printPrefs.value },
  }
}

function scheduleSavePreferences() {
  if (!prefsHydrated) return
  if (savePrefsTimer) clearTimeout(savePrefsTimer)
  savePrefsTimer = setTimeout(() => {
    savePrefsTimer = null
    void persistPreferences(buildCurrentPreferencesPayload())
  }, 220)
}

function flushSavePreferencesNow() {
  if (savePrefsTimer) {
    clearTimeout(savePrefsTimer)
    savePrefsTimer = null
  }
  if (prefsHydrated) {
    void persistPreferences(buildCurrentPreferencesPayload())
  }
}

watch([settings, zoom, viewMode, printPrefs], scheduleSavePreferences, { deep: true })

// 全局状态与弹窗
const isDragOverlay = ref(false)
const busyMessage = ref('')
const exportingPdf = ref(false)
const exportingBundle = ref(false)
const showExportMenu = ref(false)
const printing = ref(false)
const showLocalModal = ref(false)
const showUrlModal = ref(false)
const urlImporting = ref(false)
const urlResults = ref<UrlImportItemStatus[]>([])
const showPrintModal = ref(false)
const printers = ref<PrinterDevice[]>([])
const loadingPrinters = ref(false)
const editingItem = ref<InvoiceItem | null>(null)
const showAboutModal = ref(false)

// 底部通知 Toast
const toast = ref<{
  type: 'success' | 'error' | 'info'
  message: string
  filePath?: string
} | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null

const hiddenFileInput = ref<HTMLInputElement | null>(null)

function notify(type: 'success' | 'error' | 'info', message: string, filePath?: string) {
  toast.value = { type, message, filePath }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = null
  }, filePath ? 9000 : 4200)
}

const selectedItems = computed(() => items.value.filter((it) => it.selected))
const duplicateCount = computed(() => items.value.filter((it) => it.duplicateStatus !== 'none').length)
const totalAmount = computed(() =>
  selectedItems.value.reduce((sum, it) => sum + (it.metadata.amount ?? 0), 0),
)
const composedSheets = computed(() => computeComposedSheets(items.value, settings.value))

const visibleSheets = computed(() => {
  if (viewMode.value === 'scroll') return composedSheets.value
  const clamped = Math.max(0, Math.min(activePageIdx.value, Math.max(0, composedSheets.value.length - 1)))
  return composedSheets.value[clamped] ? [composedSheets.value[clamped]] : []
})

const paperSummaryLabel = computed(() => {
  const ori = settings.value.orientation === 'landscape' ? '横向' : '纵向'
  return `${settings.value.paperSize} ${ori} · 每页 ${settings.value.perPage} 张`
})

const isTwoColGrid = computed(() => {
  if (viewMode.value !== 'scroll') return false
  if (composedSheets.value.length < 2) return false
  if (spreadPreference.value === 'two_col') return true
  if (spreadPreference.value === 'single_col') return false
  // 宽屏或全屏（中间画布 >= 900px）自动开启双页并排对开视图
  return stageWidth.value >= 900
})

const effectiveSheetWidthPx = computed(() => {
  const first = composedSheets.value[0]
  if (!first) return 520
  const aspect = first.paperWidthMm / first.paperHeightMm

  if (!autoFit.value) {
    return Math.round(first.paperWidthMm * 2.8 * zoom.value)
  }

  const availW = Math.max(320, stageWidth.value - 64)
  const availH = Math.max(360, stageHeight.value - 96)

  if (viewMode.value === 'single') {
    // 单页聚焦模式：精准按窗口真实宽高最大化铺满一整页
    const byHeight = Math.round(availH * aspect)
    return Math.max(320, Math.min(availW, byHeight, 1080))
  }

  if (isTwoColGrid.value) {
    // 全屏/宽屏双页并排：两张纸平分画布宽度
    return Math.max(340, Math.min(Math.floor((availW - 28) / 2), 700))
  }

  // 小屏/单列模式：自适应填满可用宽度
  return Math.max(320, Math.min(availW, 820))
})

const displayZoomPercent = computed(() => {
  const first = composedSheets.value[0]
  if (!first) return Math.round(zoom.value * 100)
  const basePx = first.paperWidthMm * 2.8
  return Math.round((effectiveSheetWidthPx.value / basePx) * 100)
})

function stepZoom(delta: number) {
  if (autoFit.value) {
    zoom.value = Math.max(0.55, Math.min(1.6, +(displayZoomPercent.value / 100 + delta).toFixed(2)))
    autoFit.value = false
  } else {
    zoom.value = Math.max(0.55, Math.min(1.6, +(zoom.value + delta).toFixed(2)))
  }
}

function resetAutoFit() {
  autoFit.value = true
  zoom.value = 0.92
}

function toggleSpreadMode() {
  if (isTwoColGrid.value) {
    spreadPreference.value = 'single_col'
  } else {
    spreadPreference.value = 'two_col'
  }
}

function refreshDuplicates() {
  applyDuplicateDetection(items.value)
}

function appendInvoices(newItems: InvoiceItem[]) {
  items.value = [...items.value, ...newItems]
  refreshDuplicates()
}

async function ingestLocalPayloads(files: Array<{ name: string; path: string; bytes: Uint8Array }>) {
  if (!files.length) return
  busyMessage.value = `正在解析 ${files.length} 个本地发票文件…`
  const parsed: InvoiceItem[] = []
  const errors: string[] = []
  try {
    for (const f of files) {
      try {
        const list = await parseInvoiceFile(new Uint8Array(f.bytes), f.name, 'local', {
          sourcePath: f.path,
        })
        parsed.push(...list)
      } catch (err) {
        errors.push(`${f.name}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (parsed.length > 0) {
      appendInvoices(parsed)
      notify('success', `成功导入 ${parsed.length} 张本地发票`)
    }
    if (errors.length > 0) {
      notify('error', `部分文件解析失败：${errors[0]}`)
    }
  } finally {
    busyMessage.value = ''
  }
}

async function handleSelectLocalFiles() {
  showLocalModal.value = false
  if (window.piaoprint) {
    const files = await window.piaoprint.selectLocalFiles()
    await ingestLocalPayloads(files)
    return
  }

  // 浏览器开发调试兜底
  hiddenFileInput.value?.click()
}

async function handleSelectLocalFolder() {
  showLocalModal.value = false
  if (window.piaoprint) {
    const files = await window.piaoprint.selectLocalFolder()
    if (files.length === 0) {
      notify('info', '所选文件夹中未找到 PDF / OFD / 图片 / ZIP 发票')
      return
    }
    await ingestLocalPayloads(files)
    return
  }

  hiddenFileInput.value?.click()
}

async function handleModalDropFiles(files: File[]) {
  showLocalModal.value = false
  await ingestBrowserFiles(files)
}

async function handleBrowserFileInput(ev: Event) {
  const input = ev.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (!files.length) return
  await ingestBrowserFiles(files)
}

async function ingestBrowserFiles(files: File[]) {
  busyMessage.value = `正在解析 ${files.length} 个发票文件…`
  const parsed: InvoiceItem[] = []
  const errors: string[] = []
  try {
    for (const f of files) {
      try {
        const buf = new Uint8Array(await f.arrayBuffer())
        const list = await parseInvoiceFile(buf, f.name, 'local')
        parsed.push(...list)
      } catch (err) {
        errors.push(`${f.name}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (parsed.length > 0) {
      appendInvoices(parsed)
      notify('success', `已导入 ${parsed.length} 张发票`)
    }
    if (errors.length > 0) {
      notify('error', `解析失败：${errors[0]}`)
    }
  } finally {
    busyMessage.value = ''
  }
}

async function handleUrlSubmit(urls: string[]) {
  urlImporting.value = true
  urlResults.value = urls.map((url) => ({ url, status: 'downloading', message: '下载中…' }))
  let addedCount = 0

  try {
    if (window.piaoprint) {
      const downloaded = await window.piaoprint.downloadUrls(urls)
      for (let i = 0; i < downloaded.length; i++) {
        const res = downloaded[i]
        if (!res.ok || !res.bytes) {
          urlResults.value[i] = {
            url: res.url,
            status: 'error',
            message: res.error || '下载失败',
          }
          continue
        }
        try {
          const parsed = await parseInvoiceFile(
            new Uint8Array(res.bytes),
            res.name || `链接发票_${i + 1}.pdf`,
            'url',
            { sourceUrl: res.url },
          )
          appendInvoices(parsed)
          addedCount += parsed.length
          urlResults.value[i] = {
            url: res.url,
            status: 'success',
            message: `已导入 ${parsed.length} 页（${res.name}）`,
          }
        } catch (err) {
          urlResults.value[i] = {
            url: res.url,
            status: 'error',
            message: err instanceof Error ? err.message : String(err),
          }
        }
      }
    } else {
      // 浏览器模式兜底直拉（受 CORS 限制，Electron 下无限制）
      for (let i = 0; i < urls.length; i++) {
        try {
          const resp = await fetch(urls[i])
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
          const bytes = new Uint8Array(await resp.arrayBuffer())
          const parsed = await parseInvoiceFile(bytes, `链接发票_${i + 1}.pdf`, 'url', {
            sourceUrl: urls[i],
          })
          appendInvoices(parsed)
          addedCount += parsed.length
          urlResults.value[i] = { url: urls[i], status: 'success', message: `已导入 ${parsed.length} 页` }
        } catch (err) {
          urlResults.value[i] = {
            url: urls[i],
            status: 'error',
            message: err instanceof Error ? err.message : '浏览器跨域受限，请在桌面端运行',
          }
        }
      }
    }

    if (addedCount > 0) {
      notify('success', `链接导入完成，新增 ${addedCount} 张发票`)
      const hasError = urlResults.value.some((r) => r.status === 'error')
      if (!hasError) {
        setTimeout(() => {
          showUrlModal.value = false
          urlResults.value = []
        }, 550)
      }
    }
  } finally {
    urlImporting.value = false
  }
}

async function handleLoadDemoInvoices() {
  busyMessage.value = '正在生成 3 张示例发票（PDF + OFD 数电票 + 高铁票）…'
  try {
    const demo = await generateDemoInvoices()
    appendInvoices(demo)
    notify('success', '已加载 3 张示例发票（含本地 OFD、链接 PDF 与高铁票混排）')
  } catch (err) {
    notify('error', `示例加载失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    busyMessage.value = ''
  }
}

// 队列操作
function toggleSelect(id: string) {
  const target = items.value.find((it) => it.id === id)
  if (target) target.selected = !target.selected
}

function toggleSelectAll() {
  const shouldSelect = selectedItems.value.length !== items.value.length
  items.value.forEach((it) => {
    it.selected = shouldSelect
  })
}

function rotateItem(id: string) {
  const target = items.value.find((it) => it.id === id)
  if (target) {
    target.rotation = (((target.rotation + 90) % 360) as 0 | 90 | 180 | 270)
  }
}

function removeItem(id: string) {
  items.value = items.value.filter((it) => it.id !== id)
  refreshDuplicates()
}

function removeDuplicates() {
  const before = items.value.length
  items.value = items.value.filter((it) => it.duplicateStatus === 'none')
  refreshDuplicates()
  const removed = before - items.value.length
  if (removed > 0) {
    notify('success', `已一键移除 ${removed} 张重复发票`)
  }
}

function clearAllItems() {
  items.value = []
  activePageIdx.value = 0
}

function reorderItems(fromIndex: number, toIndex: number) {
  const next = [...items.value]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  items.value = next
  refreshDuplicates()
}

function sortItems(key: QueueSortKey) {
  const next = [...items.value]
  if (key === 'date_asc') {
    next.sort((a, b) => (a.metadata.issueDate || '9999-99-99').localeCompare(b.metadata.issueDate || '9999-99-99'))
    notify('info', '已按开票日期排序')
  } else if (key === 'amount_desc') {
    next.sort((a, b) => (b.metadata.amount ?? -1) - (a.metadata.amount ?? -1))
    notify('info', '已按金额从高到低排序')
  } else if (key === 'category') {
    next.sort((a, b) => a.metadata.category.localeCompare(b.metadata.category))
    notify('info', '已按票据类型分组排序')
  }
  items.value = next
  refreshDuplicates()
}

function saveInvoiceEdit(
  id: string,
  patch: {
    invoiceNumber: string
    issueDate: string
    amount: number | null
    sellerName: string
    buyerName: string
    category: InvoiceCategory
    trimMode: InvoiceTrimMode
    customCropBox?: CropBox
  },
) {
  const target = items.value.find((it) => it.id === id)
  if (target) {
    target.metadata = {
      ...target.metadata,
      invoiceNumber: patch.invoiceNumber,
      issueDate: patch.issueDate,
      amount: patch.amount,
      sellerName: patch.sellerName,
      buyerName: patch.buyerName,
      category: patch.category,
    }
    target.trimMode = patch.trimMode
    if (patch.customCropBox) {
      target.customCropBox = { ...patch.customCropBox }
    }
    refreshDuplicates()
    notify('success', '发票信息与裁切范围已更新')
  }
  editingItem.value = null
}

// 排版设置操作
function updateSettings(patch: Partial<LayoutSettings>) {
  settings.value = { ...settings.value, ...patch }
}

function applyPreset(preset: LayoutPresetDefinition) {
  settings.value = {
    ...settings.value,
    ...preset.patch,
    presetId: preset.id,
  }
}

function resetSettings() {
  settings.value = createDefaultLayoutSettings()
  zoom.value = createDefaultViewPreferences().zoom
  viewMode.value = createDefaultViewPreferences().viewMode
  printPrefs.value = createDefaultPrintPreferences()
  flushSavePreferencesNow()
  notify('info', '已恢复 WPS 推荐默认排版设置')
}

function makeDateStamp(): string {
  const now = new Date()
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
}

async function saveBinaryDownload(
  bytes: Uint8Array,
  fileName: string,
  title: string,
  filterName: string,
  extensions: string[],
  mime: string,
  successText: string,
) {
  if (window.piaoprint) {
    const res = await window.piaoprint.saveBinaryFile({
      bytes,
      defaultFileName: fileName,
      title,
      filterName,
      extensions,
    })
    if (!res.canceled) {
      if (res.error) {
        notify('error', `导出失败：${res.error}`)
      } else {
        notify('success', successText, res.filePath)
      }
    }
    return
  }

  const blob = new Blob([bytes.slice()], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
  notify('success', successText)
}

// 导出 Excel 兼容报销明细表 (CSV)
async function handleExportCsv() {
  showExportMenu.value = false
  if (selectedItems.value.length === 0 || exportingBundle.value) return
  exportingBundle.value = true
  try {
    const csvBytes = buildReimbursementCsv(selectedItems.value, {
      title: settings.value.headerTitle,
      department: settings.value.coverDepartment,
      applicant: settings.value.coverApplicant,
      remark: settings.value.coverRemark,
    })
    const fileName = `票印通_报销明细表_${selectedItems.value.length}张_${makeDateStamp()}.csv`
    await saveBinaryDownload(
      csvBytes,
      fileName,
      '导出报销明细表（Excel / WPS 兼容 CSV）',
      'Excel 兼容表格 (CSV)',
      ['csv'],
      'text/csv;charset=utf-8',
      `已导出报销明细表（共 ${selectedItems.value.length} 条记录）`,
    )
  } catch (err) {
    notify('error', `导出明细表失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    exportingBundle.value = false
  }
}

// 整理重命名并打包原件 ZIP
async function handleExportArchiveZip() {
  showExportMenu.value = false
  if (selectedItems.value.length === 0 || exportingBundle.value) return
  exportingBundle.value = true
  try {
    const { zipBytes, archivedCount } = await buildArchiveZipBytes(selectedItems.value, {
      title: settings.value.headerTitle,
      department: settings.value.coverDepartment,
      applicant: settings.value.coverApplicant,
      remark: settings.value.coverRemark,
    })
    const fileName = `票印通_发票归档原件_${archivedCount}份_${makeDateStamp()}.zip`
    await saveBinaryDownload(
      zipBytes,
      fileName,
      '导出按规则重命名的发票归档压缩包',
      'ZIP 归档包',
      ['zip'],
      'application/zip',
      `已整理重命名 ${archivedCount} 份发票原件并附带明细表`,
    )
  } catch (err) {
    notify('error', `归档打包失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    exportingBundle.value = false
  }
}

// 全局 Ctrl + V 粘贴导入（支持微信/截图图片与发票下载链接）
async function handleGlobalPaste(ev: ClipboardEvent) {
  const active = document.activeElement as HTMLElement | null
  const isTyping =
    active &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.isContentEditable)
  if (isTyping || showUrlModal.value || editingItem.value || showPrintModal.value) {
    return
  }

  const dt = ev.clipboardData
  if (!dt) return

  // 1. 优先检查剪贴板中的图片/文件
  const pastedFiles: File[] = []
  for (const item of Array.from(dt.items)) {
    if (item.kind === 'file') {
      const f = item.getAsFile()
      if (f) {
        const hasExt = /\.(pdf|ofd|png|jpe?g|webp|zip)$/i.test(f.name)
        const renamed = hasExt
          ? f
          : new File([f], `剪贴板发票_${makeDateStamp()}_${pastedFiles.length + 1}.png`, {
              type: f.type || 'image/png',
            })
        pastedFiles.push(renamed)
      }
    }
  }

  if (pastedFiles.length > 0) {
    ev.preventDefault()
    await ingestBrowserFiles(pastedFiles)
    return
  }

  // 2. 检查剪贴板文本中的直链 URL
  const text = dt.getData('text/plain')
  const urls = extractUrlsFromText(text)
  if (urls.length > 0) {
    ev.preventDefault()
    urlResults.value = []
    showUrlModal.value = true
    await handleUrlSubmit(urls)
  }
}

function closeExportMenuOnOutsideClick() {
  if (showExportMenu.value) {
    showExportMenu.value = false
  }
}

// 导出合并高清 PDF
async function handleExportPdf() {
  if (composedSheets.value.length === 0 || exportingPdf.value) return
  exportingPdf.value = true
  try {
    const pdfBytes = await exportComposedPdf(composedSheets.value, items.value, settings.value)
    const now = new Date()
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
    const fileName = `票印通_合并发票_${selectedItems.value.length}张_${stamp}.pdf`

    if (window.piaoprint) {
      const res = await window.piaoprint.savePdf(pdfBytes, fileName)
      if (!res.canceled) {
        if (res.error) {
          notify('error', `导出失败：${res.error}`)
        } else {
          notify('success', `已导出合并高清 PDF（共 ${composedSheets.value.length} 页）`, res.filePath)
        }
      }
    } else {
      const blob = new Blob([pdfBytes.slice()], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      URL.revokeObjectURL(url)
      notify('success', `已导出 ${fileName}`)
    }
  } catch (err) {
    notify('error', `导出 PDF 失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    exportingPdf.value = false
  }
}

// 直接打印
async function loadPrinters() {
  if (!window.piaoprint) return
  loadingPrinters.value = true
  try {
    printers.value = await window.piaoprint.listPrinters()
  } finally {
    loadingPrinters.value = false
  }
}

async function openPrintDialog() {
  if (composedSheets.value.length === 0) return
  showPrintModal.value = true
  await loadPrinters()
}

async function handleConfirmPrint(opts: {
  deviceName: string
  copies: number
  color: boolean
  silent: boolean
}) {
  if (composedSheets.value.length === 0) return
  printing.value = true
  try {
    // 240 DPI 高清逐页渲染，与预览 100% 一致
    const pageImages: string[] = []
    for (const sheet of composedSheets.value) {
      const canvas = document.createElement('canvas')
      await renderSheetToCanvas(canvas, sheet, items.value, settings.value, composedSheets.value.length, {
        dpi: 240,
        isPreview: false,
      })
      pageImages.push(canvas.toDataURL('image/png'))
    }

    const firstSheet = composedSheets.value[0]
    if (window.piaoprint) {
      const result = await window.piaoprint.printPages({
        pageImages,
        paperSize: settings.value.paperSize,
        landscape: settings.value.orientation === 'landscape',
        paperWidthMm: firstSheet.paperWidthMm,
        paperHeightMm: firstSheet.paperHeightMm,
        deviceName: opts.deviceName || undefined,
        copies: opts.copies,
        color: opts.color,
        silent: opts.silent,
      })
      if (result.ok) {
        showPrintModal.value = false
        notify('success', `打印任务已提交（共 ${pageImages.length} 页 × ${opts.copies} 份）`)
      } else {
        notify('error', result.error || '打印未完成')
      }
    } else {
      window.print()
      showPrintModal.value = false
    }
  } catch (err) {
    notify('error', `打印准备失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    printing.value = false
  }
}

// 全局窗口拖拽文件支持
function onWindowDragOver(ev: DragEvent) {
  if (ev.dataTransfer?.types?.includes('Files')) {
    ev.preventDefault()
    isDragOverlay.value = true
  }
}

function onWindowDragLeave(ev: DragEvent) {
  if (ev.relatedTarget === null) {
    isDragOverlay.value = false
  }
}

async function onWindowDrop(ev: DragEvent) {
  isDragOverlay.value = false
  if (!ev.dataTransfer?.files?.length) return
  ev.preventDefault()
  await ingestBrowserFiles(Array.from(ev.dataTransfer.files))
}

function openExportedFile(filePath?: string) {
  if (filePath && window.piaoprint) {
    window.piaoprint.openPath(filePath)
  }
}

function revealExportedFile(filePath?: string) {
  if (filePath && window.piaoprint) {
    window.piaoprint.showItemInFolder(filePath)
  }
}

onMounted(async () => {
  window.addEventListener('beforeunload', flushSavePreferencesNow)
  window.addEventListener('paste', handleGlobalPaste)
  window.addEventListener('click', closeExportMenuOnOutsideClick)

  if (previewStageRef.value && typeof ResizeObserver !== 'undefined') {
    stageObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect && rect.width > 0) {
        stageWidth.value = Math.round(rect.width)
        stageHeight.value = Math.round(rect.height)
      }
    })
    stageObserver.observe(previewStageRef.value)
  }

  try {
    const saved = await loadAuthoritativePreferences()
    if (saved) {
      settings.value = saved.layout
      zoom.value = saved.view.zoom
      viewMode.value = saved.view.viewMode
      printPrefs.value = saved.print
    }
  } finally {
    prefsHydrated = true
  }

  if (window.piaoprint) {
    try {
      appInfo.value = await window.piaoprint.getAppInfo()
    } catch {
      // ignore
    }
  }
})

onBeforeUnmount(() => {
  flushSavePreferencesNow()
  window.removeEventListener('beforeunload', flushSavePreferencesNow)
  window.removeEventListener('paste', handleGlobalPaste)
  window.removeEventListener('click', closeExportMenuOnOutsideClick)
  stageObserver?.disconnect()
})
</script>

<template>
  <div
    class="app-shell"
    @dragover="onWindowDragOver"
    @dragleave="onWindowDragLeave"
    @drop="onWindowDrop"
  >
    <input
      ref="hiddenFileInput"
      type="file"
      multiple
      accept=".pdf,.ofd,.png,.jpg,.jpeg,.webp,.zip"
      style="display: none"
      @change="handleBrowserFileInput"
    />

    <!-- 顶部品牌与核心操作栏 -->
    <header class="topbar">
      <div class="topbar-left">
        <div class="brand" @click="showAboutModal = true" title="查看票印通版本与更新日志">
          <div class="brand-logo">
            <img :src="logoUrl" alt="票印通 Logo" class="brand-logo-img" />
          </div>
          <div class="brand-text">
            <div class="brand-name-line">
              <span class="brand-name">{{ appInfo?.name || APP_PRODUCT_NAME }}</span>
              <span class="version-pill">v{{ appInfo?.version || APP_VERSION }}</span>
            </div>
            <span class="brand-sub">批量发票拼版与美化打印工作台</span>
          </div>
        </div>
      </div>

      <!-- 中部财务状态胶囊 -->
      <div v-if="items.length > 0" class="stats-capsule">
        <div class="stat-item">
          <span class="stat-label">已选发票</span>
          <strong>{{ selectedItems.length }} / {{ items.length }} 张</strong>
        </div>
        <span class="stat-sep" />
        <div class="stat-item">
          <span class="stat-label">拼版页数</span>
          <strong>{{ composedSheets.length }} 页</strong>
        </div>
        <span class="stat-sep" />
        <div class="stat-item">
          <span class="stat-label">识别总额</span>
          <strong class="stat-money">{{ formatCurrency(totalAmount) }}</strong>
        </div>
        <button
          v-if="duplicateCount > 0"
          class="stat-dup-pill"
          @click="removeDuplicates"
          title="点击一键移除重复发票"
        >
          <AlertTriangle :size="13" />
          <span>{{ duplicateCount }} 重复 · 去重</span>
        </button>
      </div>

      <!-- 右侧主动作 -->
      <div class="topbar-actions">
        <button class="btn btn-outline" @click="showLocalModal = true">
          <FilePlus2 :size="15" />
          <span>本地导入</span>
        </button>
        <button
          class="btn btn-soft"
          @click="
            urlResults = [];
            showUrlModal = true;
          "
        >
          <Link2 :size="15" />
          <span>链接导入</span>
        </button>

        <div class="action-divider" />

        <button
          class="btn btn-outline"
          :disabled="composedSheets.length === 0 || exportingPdf"
          @click="handleExportPdf"
        >
          <Loader2 v-if="exportingPdf" :size="15" class="spin" />
          <Download v-else :size="15" />
          <span>{{ exportingPdf ? '导出中…' : '导出 PDF' }}</span>
        </button>

        <div class="export-menu-wrap" @click.stop>
          <button
            class="btn btn-outline menu-trigger"
            :disabled="selectedItems.length === 0 || exportingBundle"
            @click="showExportMenu = !showExportMenu"
            title="导出 Excel 报销明细表或重命名归档原件 ZIP"
          >
            <Loader2 v-if="exportingBundle" :size="14" class="spin" />
            <Archive v-else :size="14" />
            <span>清单/归档</span>
            <ChevronDown :size="13" />
          </button>
          <div v-if="showExportMenu" class="export-dropdown">
            <button class="dropdown-item" @click="handleExportCsv">
              <FileSpreadsheet :size="15" />
              <div>
                <div class="dd-title">导出报销明细表 (.csv)</div>
                <div class="dd-sub">Excel / WPS 打开零乱码，含合计行</div>
              </div>
            </button>
            <button class="dropdown-item" @click="handleExportArchiveZip">
              <Archive :size="15" />
              <div>
                <div class="dd-title">重命名归档原件 (.zip)</div>
                <div class="dd-sub">按「日期_销方_金额_票号」整理并附明细表</div>
              </div>
            </button>
          </div>
        </div>

        <button
          class="btn btn-primary"
          :disabled="composedSheets.length === 0 || printing"
          @click="openPrintDialog"
        >
          <Printer :size="15" />
          <span>批量打印</span>
        </button>
      </div>
    </header>

    <!-- 主体三栏工作区 -->
    <main class="workspace">
      <InvoiceQueuePanel
        v-show="!leftCollapsed"
        :items="items"
        :selected-count="selectedItems.length"
        :duplicate-count="duplicateCount"
        @toggle-select="toggleSelect"
        @toggle-select-all="toggleSelectAll"
        @rotate="rotateItem"
        @edit="(it) => (editingItem = it)"
        @remove="removeItem"
        @remove-duplicates="removeDuplicates"
        @clear-all="clearAllItems"
        @reorder="reorderItems"
        @sort-by="sortItems"
        @pick-local="handleSelectLocalFiles"
        @drop-local-files="ingestBrowserFiles"
      />

      <!-- 中间纸张预览区 -->
      <section ref="previewStageRef" class="preview-stage">
        <!-- 空状态引导工作台 -->
        <div v-if="items.length === 0" class="empty-canvas">
          <div class="welcome-card">
            <div class="welcome-icon">
              <UploadCloud :size="30" />
            </div>
            <h1>混合导入发票，一键优雅拼版打印</h1>
            <p class="welcome-desc">
              支持 <strong>PDF、OFD 数电票、图片与 ZIP 压缩包</strong> 拖拽导入，也可粘贴多条 <strong>PDF 下载链接</strong> 与本地发票混合排布；自动去白边、查重、生成报销汇总封面。
            </p>

            <div class="welcome-buttons">
              <button class="btn btn-primary welcome-btn" @click="handleSelectLocalFiles">
                <FilePlus2 :size="16" />
                <span>手动上传本地发票</span>
              </button>
              <button
                class="btn btn-soft welcome-btn"
                @click="
                  urlResults = [];
                  showUrlModal = true;
                "
              >
                <Link2 :size="16" />
                <span>粘贴链接导入</span>
              </button>
            </div>
            <div class="welcome-drag-note">
              支持直接拖拽文件到窗口任意位置，或按 <strong>Ctrl + V</strong> 粘贴微信截图与发票链接
            </div>

            <button class="demo-trigger" @click="handleLoadDemoInvoices">
              <Sparkles :size="14" />
              <span>手头暂无发票？加载 3 张示例票据（含 OFD + PDF + 高铁票）立即体验</span>
            </button>

            <div class="feature-pills">
              <span>WPS 风格二合一 / 四合一</span>
              <span>智能去白边与裁剪线</span>
              <span>票号 + 哈希双重查重</span>
              <span>首页报销汇总封面</span>
            </div>
          </div>
        </div>

        <!-- 有发票时的预览画布 -->
        <template v-else>
          <div class="preview-toolbar">
            <div class="toolbar-left">
              <button
                class="btn-icon panel-toggle"
                @click="leftCollapsed = !leftCollapsed"
                :title="leftCollapsed ? '展开左侧发票队列' : '收起左侧队列（大屏专注预览）'"
              >
                <PanelLeftOpen v-if="leftCollapsed" :size="15" />
                <PanelLeftClose v-else :size="15" />
              </button>
              <span class="paper-spec-chip">
                <Layers :size="13" />
                <span>{{ paperSummaryLabel }}</span>
              </span>
              <div class="view-mode-seg">
                <button :class="{ active: viewMode === 'scroll' }" @click="viewMode = 'scroll'">
                  连续浏览
                </button>
                <button
                  :class="{ active: viewMode === 'single' }"
                  @click="
                    viewMode = 'single';
                    activePageIdx = 0;
                  "
                >
                  单页聚焦
                </button>
              </div>
              <button
                v-if="viewMode === 'scroll' && composedSheets.length >= 2"
                class="spread-btn"
                :class="{ active: isTwoColGrid }"
                @click="toggleSpreadMode"
                :title="isTwoColGrid ? '切换为单列大图' : '切换为双页并排对开（适合全屏）'"
              >
                <Columns2 v-if="isTwoColGrid" :size="13" />
                <Rows2 v-else :size="13" />
                <span>{{ isTwoColGrid ? '双页并排' : '单列浏览' }}</span>
              </button>
              <div v-if="viewMode === 'single' && composedSheets.length > 0" class="pager">
                <button
                  class="btn-icon"
                  :disabled="activePageIdx <= 0"
                  @click="activePageIdx = Math.max(0, activePageIdx - 1)"
                >
                  <ChevronLeft :size="15" />
                </button>
                <span class="pager-text">
                  {{ Math.min(activePageIdx + 1, composedSheets.length) }} / {{ composedSheets.length }}
                </span>
                <button
                  class="btn-icon"
                  :disabled="activePageIdx >= composedSheets.length - 1"
                  @click="activePageIdx = Math.min(composedSheets.length - 1, activePageIdx + 1)"
                >
                  <ChevronRight :size="15" />
                </button>
              </div>
            </div>

            <div class="toolbar-right">
              <button class="btn-icon" @click="stepZoom(-0.12)" title="缩小">
                <ZoomOut :size="15" />
              </button>
              <span class="zoom-label">{{ displayZoomPercent }}%</span>
              <button class="btn-icon" @click="stepZoom(0.12)" title="放大">
                <ZoomIn :size="15" />
              </button>
              <button class="zoom-reset" :class="{ active: autoFit }" @click="resetAutoFit">
                {{ autoFit ? '已适屏' : '适屏' }}
              </button>
              <button
                class="btn-icon panel-toggle"
                @click="rightCollapsed = !rightCollapsed"
                :title="rightCollapsed ? '展开右侧排版设置' : '收起右侧面板（大屏专注预览）'"
              >
                <PanelRightOpen v-if="rightCollapsed" :size="15" />
                <PanelRightClose v-else :size="15" />
              </button>
            </div>
          </div>

          <div class="sheets-viewport" :class="{ 'two-col': isTwoColGrid }">
            <div v-if="composedSheets.length === 0" class="no-selected-hint">
              请在左侧队列勾选至少一张发票以生成打印预览。
            </div>
            <SheetPreviewCanvas
              v-for="sheet in visibleSheets"
              :key="`${sheet.sheetIndex}_${sheet.kind}_${sheet.slots.length}`"
              :sheet="sheet"
              :all-items="items"
              :settings="settings"
              :total-pages="composedSheets.length"
              :zoom="zoom"
              :target-width-px="effectiveSheetWidthPx"
            />
          </div>
        </template>
      </section>

      <!-- 右侧排版美化面板 -->
      <LayoutSettingsPanel
        v-show="!rightCollapsed"
        :settings="settings"
        @update="updateSettings"
        @apply-preset="applyPreset"
        @reset="resetSettings"
      />
    </main>

    <!-- 拖拽导入遮罩 -->
    <div v-if="isDragOverlay" class="drag-overlay">
      <div class="drag-box">
        <UploadCloud :size="40" />
        <div class="drag-title">松开鼠标，立即导入发票</div>
        <div class="drag-sub">支持 PDF / OFD 数电票 / PNG / JPG / WEBP / ZIP 批量拖入</div>
      </div>
    </div>

    <!-- 解析中浮层 -->
    <div v-if="busyMessage" class="busy-pill">
      <Loader2 :size="16" class="spin" />
      <span>{{ busyMessage }}</span>
    </div>

    <!-- Toast 通知条 -->
    <div v-if="toast" class="toast-bar" :class="toast.type">
      <CheckCircle2 v-if="toast.type === 'success'" :size="16" />
      <AlertTriangle v-else :size="16" />
      <span class="toast-msg">{{ toast.message }}</span>
      <div v-if="toast.filePath" class="toast-actions">
        <button class="toast-link" @click="openExportedFile(toast.filePath)">
          <ExternalLink :size="12" />
          <span>打开 PDF</span>
        </button>
        <button class="toast-link" @click="revealExportedFile(toast.filePath)">
          <FolderOpen :size="12" />
          <span>打开目录</span>
        </button>
      </div>
    </div>

    <!-- 各类弹窗 -->
    <LocalImportModal
      :visible="showLocalModal"
      @close="showLocalModal = false"
      @pick-files="handleSelectLocalFiles"
      @pick-folder="handleSelectLocalFolder"
      @drop-files="handleModalDropFiles"
    />

    <UrlImportModal
      :visible="showUrlModal"
      :importing="urlImporting"
      :results="urlResults"
      @close="showUrlModal = false"
      @submit="handleUrlSubmit"
    />

    <PrintDialogModal
      :visible="showPrintModal"
      :printers="printers"
      :loading-printers="loadingPrinters"
      :printing="printing"
      :page-count="composedSheets.length"
      :paper-label="paperSummaryLabel"
      :saved-prefs="printPrefs"
      @close="showPrintModal = false"
      @refresh-printers="loadPrinters"
      @update-prefs="(p) => (printPrefs = { ...p })"
      @confirm="handleConfirmPrint"
    />

    <InvoiceEditModal
      :item="editingItem"
      :global-auto-trim="settings.autoTrim"
      @close="editingItem = null"
      @save="saveInvoiceEdit"
    />

    <AboutVersionModal
      :visible="showAboutModal"
      :app-info="appInfo"
      @close="showAboutModal = false"
    />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--bg-app);
}

/* 顶部栏 */
.topbar {
  height: 58px;
  flex-shrink: 0;
  background: var(--bg-surface);
  border-bottom: 1px solid var(--border-color);
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  z-index: 20;
}

.topbar-left {
  display: flex;
  align-items: center;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 10px;
  transition: background 0.15s ease;
}

.brand:hover {
  background: var(--bg-subtle);
}

.brand-logo {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  filter: drop-shadow(0 3px 6px rgba(180, 48, 28, 0.24));
}

.brand-logo-img {
  width: 100%;
  height: 100%;
  display: block;
}

.brand-text {
  display: flex;
  flex-direction: column;
}

.brand-name-line {
  display: flex;
  align-items: center;
  gap: 7px;
}

.brand-name {
  font-size: 15.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: var(--text-primary);
}

.version-pill {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  color: var(--primary);
  background: var(--primary-soft);
  border: 1px solid var(--primary-border);
  padding: 0 6px;
  line-height: 18px;
  border-radius: 999px;
}

.brand-sub {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 1px;
}

/* 中央统计胶囊 */
.stats-capsule {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 5px 14px;
  border-radius: 999px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
}

.stat-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.stat-label {
  font-size: 11.5px;
  color: var(--text-muted);
}

.stat-item strong {
  font-size: 12.5px;
  font-family: var(--font-mono);
  color: var(--text-primary);
}

.stat-money {
  color: var(--accent) !important;
  font-size: 13.5px !important;
}

.stat-sep {
  width: 1px;
  height: 14px;
  background: var(--border-color);
}

.stat-dup-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--warning-soft);
  border: 1px solid var(--warning-border);
  color: var(--warning);
  font-size: 11.5px;
  font-weight: 600;
}

.stat-dup-pill:hover {
  background: #fef3c7;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.action-divider {
  width: 1px;
  height: 22px;
  background: var(--border-color);
  margin: 0 2px;
}

.export-menu-wrap {
  position: relative;
}

.menu-trigger {
  gap: 5px;
  padding: 0 11px;
}

.export-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  width: 268px;
  background: #ffffff;
  border: 1px solid var(--border-color);
  border-radius: 12px;
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.16);
  padding: 6px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dropdown-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 8px;
  text-align: left;
  color: var(--primary);
}

.dropdown-item:hover {
  background: var(--primary-soft);
}

.dropdown-item svg {
  flex-shrink: 0;
  margin-top: 2px;
}

.dd-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
}

.dd-sub {
  margin-top: 2px;
  font-size: 11px;
  color: var(--text-muted);
}

/* 三栏主体 */
.workspace {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

/* 中间画布 */
.preview-stage {
  flex: 1;
  min-width: 0;
  background-color: var(--bg-canvas);
  background-image: radial-gradient(rgba(30, 75, 143, 0.08) 1px, transparent 1px);
  background-size: 18px 18px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.preview-toolbar {
  height: 44px;
  flex-shrink: 0;
  padding: 0 18px;
  background: rgba(255, 255, 255, 0.82);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.paper-spec-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
  background: #ffffff;
  border: 1px solid var(--border-color);
  padding: 4px 10px;
  border-radius: 999px;
}

.view-mode-seg {
  display: flex;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 7px;
  padding: 2px;
}

.view-mode-seg button {
  padding: 3px 9px;
  border-radius: 5px;
  font-size: 11.5px;
  color: var(--text-secondary);
}

.view-mode-seg button.active {
  background: #ffffff;
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.pager {
  display: flex;
  align-items: center;
  gap: 4px;
}

.pager-text {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-secondary);
  min-width: 44px;
  text-align: center;
}

.zoom-label {
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  min-width: 42px;
  text-align: center;
}

.zoom-reset {
  font-size: 11.5px;
  color: var(--primary);
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--primary-soft);
  border: 1px solid transparent;
}

.zoom-reset.active {
  border-color: var(--primary-border);
  font-weight: 600;
}

.spread-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 7px;
  font-size: 11.5px;
  color: var(--text-secondary);
  background: #ffffff;
  border: 1px solid var(--border-color);
}

.spread-btn:hover {
  border-color: var(--primary-border);
  color: var(--primary);
}

.spread-btn.active {
  background: var(--primary-soft);
  border-color: var(--primary-border);
  color: var(--primary);
  font-weight: 600;
}

.panel-toggle {
  border: 1px solid transparent;
}

.panel-toggle:hover {
  border-color: var(--border-color);
  background: #ffffff;
}

.sheets-viewport {
  flex: 1;
  overflow: auto;
  padding: 24px 28px 48px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 28px;
}

.sheets-viewport.two-col {
  display: grid;
  grid-template-columns: repeat(2, max-content);
  justify-content: center;
  align-content: start;
  align-items: start;
  gap: 28px 28px;
}

/* 小屏紧凑自适应 & 宽屏/全屏舒展自适应 */
@media (max-width: 1280px) {
  .app-shell {
    --queue-width: 278px;
    --settings-width: 288px;
  }
  .brand-sub {
    display: none;
  }
  .stats-capsule {
    gap: 8px;
    padding: 4px 10px;
  }
  .stat-label {
    display: none;
  }
  .topbar {
    padding: 0 12px;
    gap: 8px;
  }
  .topbar-actions {
    gap: 6px;
  }
  .topbar-actions .btn {
    padding: 0 10px;
    font-size: 12.5px;
  }
}

@media (min-width: 1680px) {
  .app-shell {
    --queue-width: 354px;
    --settings-width: 364px;
  }
  .sheets-viewport {
    padding: 32px 36px 56px;
  }
}

.no-selected-hint {
  margin-top: 80px;
  padding: 16px 24px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}

/* 空状态欢迎卡片 */
.empty-canvas {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px;
}

.welcome-card {
  width: 100%;
  max-width: 590px;
  background: rgba(255, 255, 255, 0.94);
  border: 1.5px dashed #bfd0e6;
  border-radius: 20px;
  padding: 38px 34px 30px;
  text-align: center;
  box-shadow: 0 14px 40px rgba(15, 23, 42, 0.06);
}

.welcome-icon {
  width: 62px;
  height: 62px;
  margin: 0 auto 16px;
  border-radius: 16px;
  background: linear-gradient(135deg, #edf3fc 0%, #fdf1ee 100%);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-color);
}

.welcome-card h1 {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: 0.2px;
}

.welcome-desc {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-secondary);
}

.welcome-buttons {
  margin-top: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.welcome-btn {
  height: 40px;
  padding: 0 20px;
  font-size: 13.5px;
  border-radius: 10px;
}

.welcome-drag-note {
  margin-top: 10px;
  font-size: 12px;
  color: var(--text-muted);
}

.demo-trigger {
  margin-top: 16px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--accent);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
}

.demo-trigger:hover {
  background: #fbe3dd;
}

.feature-pills {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid #eef2f6;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.feature-pills span {
  font-size: 11.5px;
  color: var(--text-muted);
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  padding: 3px 10px;
  border-radius: 999px;
}

/* 拖拽全屏提示 */
.drag-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(30, 75, 143, 0.18);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.drag-box {
  background: #ffffff;
  border: 2px dashed var(--primary);
  border-radius: 20px;
  padding: 36px 48px;
  text-align: center;
  color: var(--primary);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.18);
}

.drag-title {
  margin-top: 12px;
  font-size: 17px;
  font-weight: 700;
}

.drag-sub {
  margin-top: 6px;
  font-size: 12.5px;
  color: var(--text-secondary);
}

/* 忙碌悬浮胶囊 */
.busy-pill {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1100;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 999px;
  background: #0f172a;
  color: #ffffff;
  font-size: 13px;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.25);
}

/* Toast 通知 */
.toast-bar {
  position: fixed;
  bottom: 22px;
  right: 24px;
  z-index: 1150;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 11px 15px;
  border-radius: 12px;
  background: #0f172a;
  color: #ffffff;
  font-size: 12.5px;
  box-shadow: 0 14px 36px rgba(15, 23, 42, 0.26);
  max-width: 520px;
}

.toast-bar.success {
  background: #0f5132;
}

.toast-bar.error {
  background: #991b1b;
}

.toast-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 6px;
}

.toast-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
  font-size: 11.5px;
}

.toast-link:hover {
  background: rgba(255, 255, 255, 0.28);
}
</style>
