export type InvoiceSourceType = 'local' | 'url'
export type InvoiceFormat = 'pdf' | 'ofd' | 'image'
export type InvoiceCategory =
  | 'vat_digital' // 数电票 / 全电发票
  | 'vat_electronic' // 增值税电子普通/专用发票
  | 'train_ticket' // 火车票 / 铁路电子客票
  | 'flight_itinerary' // 航空运输电子客票行程单
  | 'quota_or_image' // 定额票 / 截图 / 其他图片票据
  | 'unknown'

export type PaperSize = 'A4' | 'A5'
export type PaperOrientation = 'portrait' | 'landscape'
export type PerPageMode = 1 | 2 | 4
export type ColorPrintMode = 'original' | 'grayscale' | 'enhance'
export type CutLineStyle = 'none' | 'dashed' | 'corner'
export type PresetTemplateId =
  | 'wps_2up_a4'
  | 'wps_4up_a4'
  | 'wps_1up_a4'
  | 'wps_mixed_compact'
  | 'wps_a5_single'
  | 'custom'

export type InvoiceTrimMode = 'auto' | 'custom' | 'none'

export interface CropBox {
  /** 归一化裁剪区域 [0, 1] */
  x: number
  y: number
  w: number
  h: number
}

export interface InvoiceMetadata {
  invoiceNumber: string
  invoiceCode: string
  issueDate: string
  amount: number | null
  sellerName: string
  buyerName: string
  category: InvoiceCategory
  rawTextSnippet: string
}

export interface InvoiceItem {
  id: string
  name: string
  sourceType: InvoiceSourceType
  sourceUrl?: string
  sourcePath?: string
  format: InvoiceFormat
  /** 用于原生 PDF 矢量导出时的单页索引（0-based） */
  pageIndex: number
  pageCount: number
  /** 原始文件二进制数据（PDF/OFD/图片） */
  rawBytes: Uint8Array
  /** 内容哈希（用于完全重复检测） */
  contentHash: string
  /** 渲染后的高清 DataURL（用于预览、图片/OFD导出与直接打印） */
  previewDataUrl: string
  /** 缩略图 DataURL */
  thumbDataUrl: string
  /** 原始渲染像素宽高 */
  pixelWidth: number
  pixelHeight: number
  /** PDF 原始点尺寸（pt），仅 PDF 有效 */
  pdfWidthPt?: number
  pdfHeightPt?: number
  /** 智能去白边检测结果 */
  autoCropBox: CropBox
  /** 单张裁切模式：auto 跟随全局自动去白边 / custom 使用手动裁切框 / none 强制全幅原图 */
  trimMode: InvoiceTrimMode
  /** 用户手动微调的裁剪框（仅 trimMode === 'custom' 生效） */
  customCropBox?: CropBox
  /** 手动旋转角度 0 / 90 / 180 / 270 */
  rotation: 0 | 90 | 180 | 270
  /** 是否参与本次拼版打印 */
  selected: boolean
  /** 识别出的结构化发票信息 */
  metadata: InvoiceMetadata
  /** 查重标记 */
  duplicateStatus: 'none' | 'exact_hash' | 'same_invoice_number'
  duplicateOfId?: string
  /** 导入时间戳 */
  importedAt: number
}

export interface LayoutSettings {
  presetId: PresetTemplateId
  paperSize: PaperSize
  orientation: PaperOrientation
  perPage: PerPageMode
  /** 智能去白边 */
  autoTrim: boolean
  /** 去白边保留安全内边距（mm） */
  trimPaddingMm: number
  /** 自动旋转以最匹配格子宽高比 */
  autoRotate: boolean
  /** 裁剪辅助线样式 */
  cutLineStyle: CutLineStyle
  /** 显示票据细边框 */
  showBorder: boolean
  /** 纸张外边距（mm） */
  marginTopMm: number
  marginRightMm: number
  marginBottomMm: number
  marginLeftMm: number
  /** 左侧装订留白额外增加（mm） */
  bindingMarginMm: number
  /** 发票之间间距（mm） */
  gapMm: number
  /** 打印色彩模式 */
  colorMode: ColorPrintMode
  /** 显示页眉页脚 */
  showHeaderFooter: boolean
  headerTitle: string
  showPageNumber: boolean
  showPageAmount: boolean
  /** 是否在首页生成报销明细汇总封面 */
  includeSummaryCover: boolean
  coverDepartment: string
  coverApplicant: string
  coverRemark: string
}

export interface SheetSlotPlacement {
  invoiceId: string
  /** 格子区域（mm，左上角为原点） */
  slotX: number
  slotY: number
  slotW: number
  slotH: number
  /** 实际绘制发票区域（mm，保持宽高比居中） */
  drawX: number
  drawY: number
  drawW: number
  drawH: number
  /** 最终旋转角度（结合用户手动旋转 + 自动旋转） */
  effectiveRotation: 0 | 90 | 180 | 270
}

export interface ComposedSheet {
  sheetIndex: number
  kind: 'cover' | 'invoices'
  paperWidthMm: number
  paperHeightMm: number
  slots: SheetSlotPlacement[]
  /** 裁剪分割线（mm） */
  cutLines: Array<{ x1: number; y1: number; x2: number; y2: number }>
  /** 本页发票金额合计 */
  pageAmount: number
  /** 本页包含的发票张数 */
  invoiceCount: number
}

export interface LocalFilePayload {
  name: string
  path: string
  bytes: Uint8Array
}

export interface UrlDownloadResult {
  url: string
  ok: boolean
  name?: string
  contentType?: string
  bytes?: Uint8Array
  error?: string
}

export interface PrinterDevice {
  name: string
  displayName: string
  description: string
  isDefault: boolean
  status: number
}

export interface PrintJobPayload {
  /** 每页高清 PNG DataURL */
  pageImages: string[]
  paperSize: PaperSize
  landscape: boolean
  paperWidthMm: number
  paperHeightMm: number
  deviceName?: string
  copies: number
  color: boolean
  silent: boolean
}

export interface AppVersionInfo {
  name: string
  version: string
  releaseDate: string
  channel: string
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
}

export interface PrintPreferences {
  deviceName: string
  copies: number
  color: boolean
  silent: boolean
}

export interface ViewPreferences {
  zoom: number
  viewMode: 'scroll' | 'single'
}

export interface PersistedPreferences {
  schemaVersion: number
  updatedAt: number
  layout: LayoutSettings
  view: ViewPreferences
  print: PrintPreferences
}

export interface SaveBinaryOptions {
  bytes: Uint8Array
  defaultFileName: string
  title: string
  filterName: string
  extensions: string[]
}

export interface PiaoPrintBridge {
  getAppInfo: () => Promise<AppVersionInfo>
  loadPreferences: () => Promise<Partial<PersistedPreferences> | null>
  savePreferences: (prefs: PersistedPreferences) => Promise<{ ok: boolean; path?: string; error?: string }>
  selectLocalFiles: () => Promise<LocalFilePayload[]>
  selectLocalFolder: () => Promise<LocalFilePayload[]>
  downloadUrls: (urls: string[]) => Promise<UrlDownloadResult[]>
  listPrinters: () => Promise<PrinterDevice[]>
  savePdf: (bytes: Uint8Array, defaultFileName: string) => Promise<{ canceled: boolean; filePath?: string; error?: string }>
  saveBinaryFile: (options: SaveBinaryOptions) => Promise<{ canceled: boolean; filePath?: string; error?: string }>
  printPages: (payload: PrintJobPayload) => Promise<{ ok: boolean; error?: string }>
  openPath: (targetPath: string) => Promise<void>
  showItemInFolder: (targetPath: string) => Promise<void>
}
