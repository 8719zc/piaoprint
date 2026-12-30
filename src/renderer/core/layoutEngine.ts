import type {
  ComposedSheet,
  CropBox,
  InvoiceItem,
  LayoutSettings,
  PaperOrientation,
  PaperSize,
  PerPageMode,
  PresetTemplateId,
  SheetSlotPlacement,
} from '@shared/types'

export interface LayoutPresetDefinition {
  id: Exclude<PresetTemplateId, 'custom'>
  name: string
  subtitle: string
  badge: string
  patch: Partial<LayoutSettings>
}

export const LAYOUT_PRESETS: LayoutPresetDefinition[] = [
  {
    id: 'wps_2up_a4',
    name: 'A4 二合一（经典推荐）',
    subtitle: '上下两张横版发票，贴合 WPS 默认报销版式',
    badge: '常用',
    patch: {
      paperSize: 'A4',
      orientation: 'portrait',
      perPage: 2,
      autoTrim: true,
      autoRotate: true,
      cutLineStyle: 'dashed',
      showBorder: false,
      marginTopMm: 10,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      bindingMarginMm: 8,
      gapMm: 8,
    },
  },
  {
    id: 'wps_4up_a4',
    name: 'A4 四合一（横向省纸）',
    subtitle: '2×2 网格排布，适合批量普通发票与火车票混排',
    badge: '省纸',
    patch: {
      paperSize: 'A4',
      orientation: 'landscape',
      perPage: 4,
      autoTrim: true,
      autoRotate: true,
      cutLineStyle: 'dashed',
      showBorder: true,
      marginTopMm: 8,
      marginRightMm: 8,
      marginBottomMm: 8,
      marginLeftMm: 8,
      bindingMarginMm: 6,
      gapMm: 6,
    },
  },
  {
    id: 'wps_1up_a4',
    name: 'A4 单张大图',
    subtitle: '每页一张横向铺满，明细行多或字号小时更清晰',
    badge: '高清',
    patch: {
      paperSize: 'A4',
      orientation: 'landscape',
      perPage: 1,
      autoTrim: true,
      autoRotate: true,
      cutLineStyle: 'none',
      showBorder: false,
      marginTopMm: 12,
      marginRightMm: 12,
      marginBottomMm: 12,
      marginLeftMm: 12,
      bindingMarginMm: 6,
      gapMm: 0,
    },
  },
  {
    id: 'wps_mixed_compact',
    name: 'A4 纵向四合一（紧凑）',
    subtitle: '适合行程单、高铁票与小尺寸图片票据拼版',
    badge: '混排',
    patch: {
      paperSize: 'A4',
      orientation: 'portrait',
      perPage: 4,
      autoTrim: true,
      autoRotate: true,
      cutLineStyle: 'corner',
      showBorder: true,
      marginTopMm: 8,
      marginRightMm: 8,
      marginBottomMm: 8,
      marginLeftMm: 8,
      bindingMarginMm: 6,
      gapMm: 6,
    },
  },
  {
    id: 'wps_a5_single',
    name: 'A5 发票专用纸',
    subtitle: '财务常见 A5 横向单票直打，无需裁剪',
    badge: 'A5',
    patch: {
      paperSize: 'A5',
      orientation: 'landscape',
      perPage: 1,
      autoTrim: true,
      autoRotate: true,
      cutLineStyle: 'none',
      showBorder: false,
      marginTopMm: 8,
      marginRightMm: 8,
      marginBottomMm: 8,
      marginLeftMm: 8,
      bindingMarginMm: 0,
      gapMm: 0,
    },
  },
]

export function createDefaultLayoutSettings(): LayoutSettings {
  return {
    presetId: 'wps_2up_a4',
    paperSize: 'A4',
    orientation: 'portrait',
    perPage: 2,
    autoTrim: true,
    trimPaddingMm: 1.5,
    autoRotate: true,
    cutLineStyle: 'dashed',
    showBorder: false,
    marginTopMm: 10,
    marginRightMm: 10,
    marginBottomMm: 10,
    marginLeftMm: 10,
    bindingMarginMm: 8,
    gapMm: 8,
    colorMode: 'original',
    showHeaderFooter: true,
    headerTitle: '费用报销发票打印单',
    showPageNumber: true,
    showPageAmount: true,
    includeSummaryCover: true,
    coverDepartment: '',
    coverApplicant: '',
    coverRemark: '',
  }
}

export function getPaperDimensionsMm(
  paperSize: PaperSize,
  orientation: PaperOrientation,
): { widthMm: number; heightMm: number } {
  const base = paperSize === 'A5' ? { w: 148, h: 210 } : { w: 210, h: 297 }
  return orientation === 'landscape'
    ? { widthMm: base.h, heightMm: base.w }
    : { widthMm: base.w, heightMm: base.h }
}

export function getGridDimensions(
  perPage: PerPageMode,
  orientation: PaperOrientation,
): { cols: number; rows: number } {
  if (perPage === 1) return { cols: 1, rows: 1 }
  if (perPage === 2) {
    // 纵向 A4 上下排 2 张（适合标准横向发票），横向 A4 左右排 2 张
    return orientation === 'portrait' ? { cols: 1, rows: 2 } : { cols: 2, rows: 1 }
  }
  return { cols: 2, rows: 2 }
}

function fitContentToSlot(
  contentW: number,
  contentH: number,
  slotW: number,
  slotH: number,
): { drawW: number; drawH: number; area: number } {
  const safeW = Math.max(1, contentW)
  const safeH = Math.max(1, contentH)
  const scale = Math.min(slotW / safeW, slotH / safeH)
  const drawW = safeW * scale
  const drawH = safeH * scale
  return { drawW, drawH, area: drawW * drawH }
}

/**
 * 计算单张发票最终生效的裁剪框（支持单张手动裁切 / 单张强制原图 / 跟随全局智能去白边）
 */
export function resolveEffectiveCropBox(
  item: Pick<InvoiceItem, 'autoCropBox' | 'trimMode' | 'customCropBox'>,
  settings: Pick<LayoutSettings, 'autoTrim'>,
): CropBox {
  const full: CropBox = { x: 0, y: 0, w: 1, h: 1 }
  if (item.trimMode === 'none') return full
  if (item.trimMode === 'custom' && item.customCropBox) {
    const c = item.customCropBox
    const x = Math.max(0, Math.min(0.95, c.x))
    const y = Math.max(0, Math.min(0.95, c.y))
    const w = Math.max(0.05, Math.min(1 - x, c.w))
    const h = Math.max(0.05, Math.min(1 - y, c.h))
    return { x, y, w, h }
  }
  return settings.autoTrim ? item.autoCropBox : full
}

/**
 * 计算单张发票在指定槽位中的最佳放置尺寸与旋转角
 */
export function computeSlotPlacement(
  item: Pick<InvoiceItem, 'id' | 'pixelWidth' | 'pixelHeight' | 'autoCropBox' | 'trimMode' | 'customCropBox' | 'rotation'>,
  slotX: number,
  slotY: number,
  slotW: number,
  slotH: number,
  settings: Pick<LayoutSettings, 'autoTrim' | 'trimPaddingMm' | 'autoRotate'>,
): SheetSlotPlacement {
  const crop = resolveEffectiveCropBox(item, settings)
  const croppedW = Math.max(1, item.pixelWidth * crop.w)
  const croppedH = Math.max(1, item.pixelHeight * crop.h)

  const baseRot = item.rotation
  const baseIsSwapped = baseRot === 90 || baseRot === 270
  const baseW = baseIsSwapped ? croppedH : croppedW
  const baseH = baseIsSwapped ? croppedW : croppedH

  const pad = Math.max(0, Math.min(6, settings.trimPaddingMm))
  const availW = Math.max(10, slotW - pad * 2)
  const availH = Math.max(10, slotH - pad * 2)

  const normalFit = fitContentToSlot(baseW, baseH, availW, availH)
  let chosenFit = normalFit
  let effectiveRotation: 0 | 90 | 180 | 270 = baseRot

  if (settings.autoRotate) {
    const rotatedFit = fitContentToSlot(baseH, baseW, availW, availH)
    // 只有当旋转 90° 能明显增大有效展示面积（超过 12%）时才自动旋转，避免近似正方形发票抖动
    if (rotatedFit.area > normalFit.area * 1.12) {
      chosenFit = rotatedFit
      effectiveRotation = (((baseRot + 90) % 360) as 0 | 90 | 180 | 270)
    }
  }

  return {
    invoiceId: item.id,
    slotX,
    slotY,
    slotW,
    slotH,
    drawX: slotX + (slotW - chosenFit.drawW) / 2,
    drawY: slotY + (slotH - chosenFit.drawH) / 2,
    drawW: chosenFit.drawW,
    drawH: chosenFit.drawH,
    effectiveRotation,
  }
}

/**
 * 将已选中的发票按当前排版配置计算为完整纸张页列表（含可选报销汇总封面）
 */
export function computeComposedSheets(
  allItems: InvoiceItem[],
  settings: LayoutSettings,
): ComposedSheet[] {
  const activeItems = allItems.filter((it) => it.selected)
  const { widthMm, heightMm } = getPaperDimensionsMm(settings.paperSize, settings.orientation)

  if (activeItems.length === 0) {
    return []
  }

  const sheets: ComposedSheet[] = []
  let sheetIndex = 0

  if (settings.includeSummaryCover) {
    const totalAmount = activeItems.reduce((sum, it) => sum + (it.metadata.amount ?? 0), 0)
    sheets.push({
      sheetIndex: sheetIndex++,
      kind: 'cover',
      paperWidthMm: widthMm,
      paperHeightMm: heightMm,
      slots: [],
      cutLines: [],
      pageAmount: Math.round(totalAmount * 100) / 100,
      invoiceCount: activeItems.length,
    })
  }

  const { cols, rows } = getGridDimensions(settings.perPage, settings.orientation)
  const perSheet = cols * rows

  const headerReserveMm = settings.showHeaderFooter ? 9 : 0
  const footerReserveMm = settings.showHeaderFooter ? 8 : 0

  const contentLeft = settings.marginLeftMm + settings.bindingMarginMm
  const contentTop = settings.marginTopMm + headerReserveMm
  const contentW = Math.max(40, widthMm - contentLeft - settings.marginRightMm)
  const contentH = Math.max(40, heightMm - contentTop - settings.marginBottomMm - footerReserveMm)

  const gap = settings.perPage === 1 ? 0 : settings.gapMm
  const slotW = (contentW - gap * (cols - 1)) / cols
  const slotH = (contentH - gap * (rows - 1)) / rows

  // 生成网格之间的裁剪线坐标
  const buildCutLines = (): Array<{ x1: number; y1: number; x2: number; y2: number }> => {
    if (settings.cutLineStyle === 'none' || perSheet <= 1) return []
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
    for (let r = 1; r < rows; r++) {
      const y = contentTop + r * slotH + (r - 0.5) * gap
      lines.push({
        x1: Math.max(3, contentLeft - 4),
        y1: y,
        x2: Math.min(widthMm - 3, contentLeft + contentW + 4),
        y2: y,
      })
    }
    for (let c = 1; c < cols; c++) {
      const x = contentLeft + c * slotW + (c - 0.5) * gap
      lines.push({
        x1: x,
        y1: Math.max(3, contentTop - 4),
        x2: x,
        y2: Math.min(heightMm - 3, contentTop + contentH + 4),
      })
    }
    return lines
  }

  for (let start = 0; start < activeItems.length; start += perSheet) {
    const chunk = activeItems.slice(start, start + perSheet)
    const slots: SheetSlotPlacement[] = []
    let pageAmount = 0

    chunk.forEach((item, idx) => {
      const row = Math.floor(idx / cols)
      const col = idx % cols
      const sx = contentLeft + col * (slotW + gap)
      const sy = contentTop + row * (slotH + gap)
      slots.push(computeSlotPlacement(item, sx, sy, slotW, slotH, settings))
      pageAmount += item.metadata.amount ?? 0
    })

    sheets.push({
      sheetIndex: sheetIndex++,
      kind: 'invoices',
      paperWidthMm: widthMm,
      paperHeightMm: heightMm,
      slots,
      cutLines: buildCutLines(),
      pageAmount: Math.round(pageAmount * 100) / 100,
      invoiceCount: chunk.length,
    })
  }

  return sheets
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—'
  return `¥${amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
