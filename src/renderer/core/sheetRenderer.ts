import { PDFDocument, degrees, rgb } from 'pdf-lib'
import type { ComposedSheet, InvoiceItem, LayoutSettings } from '@shared/types'
import { APP_PRODUCT_NAME, APP_VERSION } from '@shared/version'
import { applyColorModeToCanvas } from './imageTrim'
import { formatCurrency, resolveEffectiveCropBox } from './layoutEngine'
import { getCategoryLabel } from './metadataExtractor'

const MM_TO_PT = 72 / 25.4
const imageElementCache = new Map<string, Promise<HTMLImageElement>>()

function loadImageCached(dataUrl: string): Promise<HTMLImageElement> {
  let cached = imageElementCache.get(dataUrl)
  if (!cached) {
    cached = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('预览图像加载失败'))
      img.src = dataUrl
    })
    imageElementCache.set(dataUrl, cached)
  }
  return cached
}

function drawScissorsMark(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, vertical: boolean) {
  ctx.save()
  ctx.translate(x, y)
  if (vertical) ctx.rotate(Math.PI / 2)
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = Math.max(1, 0.25 * scale)
  const r = 1.15 * scale
  // 极简剪刀图标
  ctx.beginPath()
  ctx.arc(-r * 1.4, -r * 0.9, r * 0.65, 0, Math.PI * 2)
  ctx.moveTo(-r * 0.75, -r * 0.9)
  ctx.lineTo(r * 2.4, r * 0.85)
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(-r * 1.4, r * 0.9, r * 0.65, 0, Math.PI * 2)
  ctx.moveTo(-r * 0.75, r * 0.9)
  ctx.lineTo(r * 2.4, -r * 0.85)
  ctx.stroke()
  ctx.restore()
}

function drawCornerMarks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
) {
  const len = 3.2 * scale
  ctx.save()
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = Math.max(0.9, 0.28 * scale)
  ctx.beginPath()
  // 左上
  ctx.moveTo(x, y + len)
  ctx.lineTo(x, y)
  ctx.lineTo(x + len, y)
  // 右上
  ctx.moveTo(x + w - len, y)
  ctx.lineTo(x + w, y)
  ctx.lineTo(x + w, y + len)
  // 左下
  ctx.moveTo(x, y + h - len)
  ctx.lineTo(x, y + h)
  ctx.lineTo(x + len, y + h)
  // 右下
  ctx.moveTo(x + w - len, y + h)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x + w, y + h - len)
  ctx.stroke()
  ctx.restore()
}

/**
 * 渲染单张发票到指定矩形区域（含智能去白边、旋转、打印色彩滤镜）
 */
async function drawInvoiceIntoCanvas(
  ctx: CanvasRenderingContext2D,
  item: InvoiceItem,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  rotation: 0 | 90 | 180 | 270,
  settings: LayoutSettings,
): Promise<void> {
  const img = await loadImageCached(item.previewDataUrl)
  const crop = resolveEffectiveCropBox(item, settings)

  const sx = Math.round(crop.x * img.naturalWidth)
  const sy = Math.round(crop.y * img.naturalHeight)
  const sw = Math.max(1, Math.round(crop.w * img.naturalWidth))
  const sh = Math.max(1, Math.round(crop.h * img.naturalHeight))

  // 若启用黑白/清晰加深滤镜，先在离屏 Canvas 处理该票据再绘制
  let sourceCanvasOrImg: HTMLCanvasElement | HTMLImageElement = img
  let srcX = sx
  let srcY = sy
  let srcW = sw
  let srcH = sh

  if (settings.colorMode !== 'original') {
    const tmp = document.createElement('canvas')
    tmp.width = Math.max(1, Math.round(drawW * 1.15))
    tmp.height = Math.max(1, Math.round(drawH * 1.15))
    const tctx = tmp.getContext('2d')!
    tctx.fillStyle = '#ffffff'
    tctx.fillRect(0, 0, tmp.width, tmp.height)
    const rotated = rotation === 90 || rotation === 270
    if (rotated) {
      tmp.width = Math.max(1, Math.round(drawH * 1.15))
      tmp.height = Math.max(1, Math.round(drawW * 1.15))
    }
    const rctx = tmp.getContext('2d')!
    rctx.fillStyle = '#ffffff'
    rctx.fillRect(0, 0, tmp.width, tmp.height)
    rctx.drawImage(img, sx, sy, sw, sh, 0, 0, tmp.width, tmp.height)
    applyColorModeToCanvas(tmp, settings.colorMode)
    sourceCanvasOrImg = tmp
    srcX = 0
    srcY = 0
    srcW = tmp.width
    srcH = tmp.height
  }

  ctx.save()
  ctx.translate(drawX + drawW / 2, drawY + drawH / 2)
  if (rotation !== 0) {
    ctx.rotate((rotation * Math.PI) / 180)
  }
  const rotated = rotation === 90 || rotation === 270
  const targetW = rotated ? drawH : drawW
  const targetH = rotated ? drawW : drawH
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(sourceCanvasOrImg, srcX, srcY, srcW, srcH, -targetW / 2, -targetH / 2, targetW, targetH)
  ctx.restore()
}

/**
 * 渲染首页「报销明细汇总封面」到高保真 Canvas
 */
function renderSummaryCoverToCanvas(
  canvas: HTMLCanvasElement,
  sheet: ComposedSheet,
  activeItems: InvoiceItem[],
  settings: LayoutSettings,
  totalPages: number,
  dpi: number,
): void {
  const scale = dpi / 25.4
  canvas.width = Math.round(sheet.paperWidthMm * scale)
  canvas.height = Math.round(sheet.paperHeightMm * scale)
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const left = (settings.marginLeftMm + settings.bindingMarginMm) * scale
  const right = settings.marginRightMm * scale
  const top = settings.marginTopMm * scale
  const bottom = settings.marginBottomMm * scale
  const contentW = canvas.width - left - right
  const fontBase = '"Microsoft YaHei", "PingFang SC", "SimHei", sans-serif'

  // 顶部财务双色饰条
  ctx.fillStyle = '#1e3a5f'
  ctx.fillRect(left, top, contentW, 1.4 * scale)
  ctx.fillStyle = '#c84b31'
  ctx.fillRect(left, top + 1.8 * scale, contentW * 0.28, 0.55 * scale)

  // 标题
  let cursorY = top + 9.5 * scale
  ctx.fillStyle = '#0f172a'
  ctx.font = `700 ${6.2 * scale}px ${fontBase}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(settings.headerTitle || '费用报销发票汇总单', left, cursorY)

  // 右侧日期与版本号标记
  const today = new Date()
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  ctx.fillStyle = '#64748b'
  ctx.font = `400 ${2.9 * scale}px ${fontBase}`
  ctx.textAlign = 'right'
  ctx.fillText(`制表日期：${dateStr}  |  ${APP_PRODUCT_NAME} v${APP_VERSION}`, left + contentW, cursorY - 0.5 * scale)

  // 报销元信息行
  cursorY += 6.2 * scale
  ctx.textAlign = 'left'
  ctx.fillStyle = '#334155'
  ctx.font = `400 ${3.1 * scale}px ${fontBase}`
  const deptText = `报销部门：${settings.coverDepartment || '________________'}`
  const userText = `报销人：${settings.coverApplicant || '____________'}`
  const remarkText = settings.coverRemark ? `事由：${settings.coverRemark}` : ''
  ctx.fillText(`${deptText}      ${userText}`, left, cursorY)
  if (remarkText) {
    cursorY += 4.8 * scale
    ctx.fillStyle = '#475569'
    ctx.fillText(remarkText, left, cursorY)
  }

  // 汇总 KPI 卡片区
  cursorY += 5.5 * scale
  const cardH = 17.5 * scale
  const cardGap = 3.2 * scale
  const cardW = (contentW - cardGap * 3) / 4

  const totalAmount = activeItems.reduce((sum, it) => sum + (it.metadata.amount ?? 0), 0)
  const recognizedCount = activeItems.filter((it) => it.metadata.amount !== null).length
  const localCount = activeItems.filter((it) => it.sourceType === 'local').length
  const urlCount = activeItems.filter((it) => it.sourceType === 'url').length
  const duplicateCount = activeItems.filter((it) => it.duplicateStatus !== 'none').length

  const kpis = [
    { label: '发票总张数', value: `${activeItems.length} 张`, sub: `共 ${totalPages} 页（含封面）`, accent: '#1e3a5f' },
    { label: '识别金额合计', value: formatCurrency(totalAmount), sub: `已识别 ${recognizedCount}/${activeItems.length} 张`, accent: '#c84b31' },
    { label: '导入来源构成', value: `本地 ${localCount} / 链接 ${urlCount}`, sub: '支持混合批量拼版', accent: '#0f766e' },
    { label: '查重状态', value: duplicateCount === 0 ? '无重复' : `${duplicateCount} 张疑似重复`, sub: duplicateCount === 0 ? '双重校验通过' : '请核对高亮行', accent: duplicateCount === 0 ? '#15803d' : '#b45309' },
  ]

  kpis.forEach((k, idx) => {
    const cx = left + idx * (cardW + cardGap)
    ctx.fillStyle = '#f8fafc'
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = Math.max(1, 0.25 * scale)
    ctx.fillRect(cx, cursorY, cardW, cardH)
    ctx.strokeRect(cx, cursorY, cardW, cardH)

    ctx.fillStyle = k.accent
    ctx.fillRect(cx, cursorY, 1.0 * scale, cardH)

    ctx.fillStyle = '#64748b'
    ctx.font = `400 ${2.5 * scale}px ${fontBase}`
    ctx.fillText(k.label, cx + 2.8 * scale, cursorY + 4.8 * scale)

    ctx.fillStyle = k.accent
    ctx.font = `700 ${3.7 * scale}px ${fontBase}`
    ctx.fillText(k.value, cx + 2.8 * scale, cursorY + 10.6 * scale, cardW - 4.5 * scale)

    ctx.fillStyle = '#94a3b8'
    ctx.font = `400 ${2.2 * scale}px ${fontBase}`
    ctx.fillText(k.sub, cx + 2.8 * scale, cursorY + 15.0 * scale, cardW - 4.5 * scale)
  })

  // 发票明细表
  cursorY += cardH + 6.5 * scale
  const footerSpace = 22 * scale
  const maxTableBottom = canvas.height - bottom - footerSpace
  const rowH = 6.8 * scale
  const headerH = 7.4 * scale

  const cols = [
    { title: '序号', ratio: 0.07, align: 'center' as const },
    { title: '票据类型', ratio: 0.14, align: 'left' as const },
    { title: '发票号码', ratio: 0.24, align: 'left' as const },
    { title: '开票日期', ratio: 0.14, align: 'center' as const },
    { title: '销售方 / 文件名称', ratio: 0.27, align: 'left' as const },
    { title: '价税合计', ratio: 0.14, align: 'right' as const },
  ]

  // 表头
  ctx.fillStyle = '#1e3a5f'
  ctx.fillRect(left, cursorY, contentW, headerH)
  ctx.fillStyle = '#ffffff'
  ctx.font = `600 ${2.7 * scale}px ${fontBase}`
  let colX = left
  for (const col of cols) {
    const cw = contentW * col.ratio
    ctx.textAlign = col.align
    const tx = col.align === 'center' ? colX + cw / 2 : col.align === 'right' ? colX + cw - 1.8 * scale : colX + 1.8 * scale
    ctx.fillText(col.title, tx, cursorY + 4.9 * scale, cw - 3 * scale)
    colX += cw
  }
  cursorY += headerH

  const maxRows = Math.max(1, Math.floor((maxTableBottom - cursorY - rowH) / rowH))
  const visibleItems = activeItems.slice(0, maxRows)

  visibleItems.forEach((item, idx) => {
    const isEven = idx % 2 === 1
    ctx.fillStyle = item.duplicateStatus !== 'none' ? '#fffbeb' : isEven ? '#f8fafc' : '#ffffff'
    ctx.fillRect(left, cursorY, contentW, rowH)

    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = Math.max(0.6, 0.18 * scale)
    ctx.beginPath()
    ctx.moveTo(left, cursorY + rowH)
    ctx.lineTo(left + contentW, cursorY + rowH)
    ctx.stroke()

    const rowValues = [
      String(idx + 1),
      getCategoryLabel(item.metadata.category),
      item.metadata.invoiceNumber || '未识别',
      item.metadata.issueDate || '—',
      item.metadata.sellerName || item.name,
      formatCurrency(item.metadata.amount),
    ]

    let rx = left
    ctx.font = `400 ${2.55 * scale}px ${fontBase}`
    cols.forEach((col, cIdx) => {
      const cw = contentW * col.ratio
      ctx.fillStyle = cIdx === 5 ? '#0f172a' : '#334155'
      ctx.textAlign = col.align
      const tx = col.align === 'center' ? rx + cw / 2 : col.align === 'right' ? rx + cw - 1.8 * scale : rx + 1.8 * scale
      const rawVal = rowValues[cIdx]
      const clipped = rawVal.length > 26 ? `${rawVal.slice(0, 25)}…` : rawVal
      ctx.fillText(clipped, tx, cursorY + 4.5 * scale, cw - 3.2 * scale)
      rx += cw
    })
    cursorY += rowH
  })

  if (activeItems.length > maxRows) {
    ctx.fillStyle = '#64748b'
    ctx.font = `400 ${2.45 * scale}px ${fontBase}`
    ctx.textAlign = 'center'
    ctx.fillText(
      `…… 其余 ${activeItems.length - maxRows} 张发票见后续拼版页 ……`,
      left + contentW / 2,
      cursorY + 4.6 * scale,
    )
    cursorY += rowH
  }

  // 合计行
  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(left, cursorY, contentW, rowH + 0.8 * scale)
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = Math.max(0.9, 0.25 * scale)
  ctx.strokeRect(left, cursorY, contentW, rowH + 0.8 * scale)

  ctx.fillStyle = '#0f172a'
  ctx.font = `700 ${2.85 * scale}px ${fontBase}`
  ctx.textAlign = 'left'
  ctx.fillText(`合计（共 ${activeItems.length} 张发票）`, left + 2.4 * scale, cursorY + 5.1 * scale)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#c84b31'
  ctx.fillText(formatCurrency(totalAmount), left + contentW - 2.0 * scale, cursorY + 5.1 * scale)

  // 底部审批签字区与页码
  const signY = canvas.height - bottom - 9 * scale
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = Math.max(0.7, 0.2 * scale)
  ctx.beginPath()
  ctx.moveTo(left, signY - 5 * scale)
  ctx.lineTo(left + contentW, signY - 5 * scale)
  ctx.stroke()

  ctx.fillStyle = '#475569'
  ctx.font = `400 ${2.8 * scale}px ${fontBase}`
  ctx.textAlign = 'left'
  ctx.fillText('经办人签字：____________    部门审核：____________    财务复核：____________', left, signY)

  ctx.fillStyle = '#94a3b8'
  ctx.font = `400 ${2.35 * scale}px ${fontBase}`
  ctx.textAlign = 'left'
  ctx.fillText(`由 ${APP_PRODUCT_NAME} v${APP_VERSION} 生成`, left, canvas.height - bottom + 1 * scale)
  ctx.textAlign = 'right'
  ctx.fillText(`第 1 / ${totalPages} 页`, left + contentW, canvas.height - bottom + 1 * scale)
}

/**
 * 渲染任意一页（封面或发票拼版页）到目标 Canvas（预览与直接打印共用，100% 一致）
 */
export async function renderSheetToCanvas(
  canvas: HTMLCanvasElement,
  sheet: ComposedSheet,
  allItems: InvoiceItem[],
  settings: LayoutSettings,
  totalPages: number,
  options?: {
    dpi?: number
    isPreview?: boolean
  },
): Promise<void> {
  const dpi = options?.dpi ?? 130
  const isPreview = options?.isPreview ?? false
  const activeItems = allItems.filter((it) => it.selected)

  if (sheet.kind === 'cover') {
    renderSummaryCoverToCanvas(canvas, sheet, activeItems, settings, totalPages, dpi)
    return
  }

  const scale = dpi / 25.4
  canvas.width = Math.round(sheet.paperWidthMm * scale)
  canvas.height = Math.round(sheet.paperHeightMm * scale)
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // 预览模式下提示左侧装订留白区域（打印和导出 PDF 时保持纯白不干扰）
  if (isPreview && settings.bindingMarginMm > 0) {
    const bindX = (settings.marginLeftMm + settings.bindingMarginMm) * scale
    ctx.save()
    ctx.fillStyle = 'rgba(30, 58, 95, 0.035)'
    ctx.fillRect(0, 0, bindX, canvas.height)
    ctx.strokeStyle = 'rgba(30, 58, 95, 0.18)'
    ctx.setLineDash([3 * scale, 2.5 * scale])
    ctx.lineWidth = Math.max(0.8, 0.2 * scale)
    ctx.beginPath()
    ctx.moveTo(bindX, 6 * scale)
    ctx.lineTo(bindX, canvas.height - 6 * scale)
    ctx.stroke()

    ctx.translate(bindX / 2, canvas.height / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.fillStyle = 'rgba(100, 116, 139, 0.55)'
    ctx.font = `400 ${2.4 * scale}px "Microsoft YaHei", sans-serif`
    ctx.textAlign = 'center'
    ctx.fillText(`装订留白 ${settings.bindingMarginMm}mm`, 0, 0)
    ctx.restore()
  }

  const itemMap = new Map(allItems.map((it) => [it.id, it]))

  // 绘制发票内容
  for (const slot of sheet.slots) {
    const item = itemMap.get(slot.invoiceId)
    if (!item) continue

    const dx = slot.drawX * scale
    const dy = slot.drawY * scale
    const dw = slot.drawW * scale
    const dh = slot.drawH * scale

    await drawInvoiceIntoCanvas(ctx, item, dx, dy, dw, dh, slot.effectiveRotation, settings)

    if (settings.showBorder) {
      ctx.save()
      ctx.strokeStyle = '#cbd5e1'
      ctx.lineWidth = Math.max(0.8, 0.24 * scale)
      ctx.strokeRect(dx, dy, dw, dh)
      ctx.restore()
    }

    if (settings.cutLineStyle === 'corner') {
      drawCornerMarks(ctx, slot.slotX * scale, slot.slotY * scale, slot.slotW * scale, slot.slotH * scale, scale)
    }
  }

  // 绘制虚线裁剪分割线
  if (settings.cutLineStyle === 'dashed' && sheet.cutLines.length > 0) {
    ctx.save()
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = Math.max(0.9, 0.24 * scale)
    ctx.setLineDash([2.4 * scale, 1.8 * scale])
    for (const line of sheet.cutLines) {
      ctx.beginPath()
      ctx.moveTo(line.x1 * scale, line.y1 * scale)
      ctx.lineTo(line.x2 * scale, line.y2 * scale)
      ctx.stroke()

      const isVertical = Math.abs(line.x1 - line.x2) < 0.01
      if (isVertical) {
        drawScissorsMark(ctx, line.x1 * scale, (line.y1 + 5) * scale, scale, true)
      } else {
        drawScissorsMark(ctx, (line.x1 + 5) * scale, line.y1 * scale, scale, false)
      }
    }
    ctx.restore()
  }

  // 绘制页眉与页脚
  if (settings.showHeaderFooter) {
    const left = (settings.marginLeftMm + settings.bindingMarginMm) * scale
    const right = (sheet.paperWidthMm - settings.marginRightMm) * scale
    const fontBase = '"Microsoft YaHei", "PingFang SC", sans-serif'

    ctx.save()
    // 页眉
    const headerY = (settings.marginTopMm + 4.8) * scale
    ctx.fillStyle = '#334155'
    ctx.font = `600 ${2.9 * scale}px ${fontBase}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(settings.headerTitle || '费用报销发票打印单', left, headerY)

    ctx.fillStyle = '#64748b'
    ctx.font = `400 ${2.4 * scale}px ${fontBase}`
    ctx.textAlign = 'right'
    ctx.fillText(`本页 ${sheet.invoiceCount} 张`, right, headerY)

    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = Math.max(0.6, 0.18 * scale)
    ctx.beginPath()
    ctx.moveTo(left, (settings.marginTopMm + 6.8) * scale)
    ctx.lineTo(right, (settings.marginTopMm + 6.8) * scale)
    ctx.stroke()

    // 页脚
    const footerY = (sheet.paperHeightMm - settings.marginBottomMm - 1.4) * scale
    ctx.strokeStyle = '#e2e8f0'
    ctx.beginPath()
    ctx.moveTo(left, (sheet.paperHeightMm - settings.marginBottomMm - 5.8) * scale)
    ctx.lineTo(right, (sheet.paperHeightMm - settings.marginBottomMm - 5.8) * scale)
    ctx.stroke()

    ctx.fillStyle = '#64748b'
    ctx.font = `400 ${2.4 * scale}px ${fontBase}`
    ctx.textAlign = 'left'
    const leftFooter = settings.showPageAmount
      ? `本页识别金额小计：${formatCurrency(sheet.pageAmount)}    |    ${APP_PRODUCT_NAME} v${APP_VERSION}`
      : `${APP_PRODUCT_NAME} v${APP_VERSION}`
    ctx.fillText(leftFooter, left, footerY)

    if (settings.showPageNumber) {
      ctx.textAlign = 'right'
      ctx.fillText(`第 ${sheet.sheetIndex + 1} / ${totalPages} 页`, right, footerY)
    }
    ctx.restore()
  }
}

/**
 * 裁剪单张发票并生成高质量 PNG 字节（用于 OFD/图片或带灰度/加深滤镜的 PDF 导出）
 */
async function buildCroppedInvoicePngBytes(
  item: InvoiceItem,
  settings: LayoutSettings,
): Promise<Uint8Array> {
  const img = await loadImageCached(item.previewDataUrl)
  const crop = resolveEffectiveCropBox(item, settings)
  const sx = Math.round(crop.x * img.naturalWidth)
  const sy = Math.round(crop.y * img.naturalHeight)
  const sw = Math.max(1, Math.round(crop.w * img.naturalWidth))
  const sh = Math.max(1, Math.round(crop.h * img.naturalHeight))

  const canvas = document.createElement('canvas')
  canvas.width = sw
  canvas.height = sh
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, sw, sh)
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
  applyColorModeToCanvas(canvas, settings.colorMode)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 编码失败'))), 'image/png')
  })
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * 计算 pdf-lib 旋转后的左下角坐标，使矩形精确居中于 (drawX, drawY, drawW, drawH)（PDF 坐标系 Y 轴向上）
 */
function computePdfRotatedOrigin(
  drawXPt: number,
  drawYPtTop: number,
  drawWPt: number,
  drawHPt: number,
  pageHeightPt: number,
  rotationCW: 0 | 90 | 180 | 270,
): { x: number; y: number; width: number; height: number; rotateDegCCW: number } {
  const yBottom = pageHeightPt - drawYPtTop - drawHPt
  switch (rotationCW) {
    case 90:
      // 顺时针 90° 等价于逆时针 -90°（270°），锚点落在左上角
      return {
        x: drawXPt,
        y: yBottom + drawHPt,
        width: drawHPt,
        height: drawWPt,
        rotateDegCCW: -90,
      }
    case 180:
      return {
        x: drawXPt + drawWPt,
        y: yBottom + drawHPt,
        width: drawWPt,
        height: drawHPt,
        rotateDegCCW: 180,
      }
    case 270:
      return {
        x: drawXPt + drawWPt,
        y: yBottom,
        width: drawHPt,
        height: drawWPt,
        rotateDegCCW: 90,
      }
    default:
      return {
        x: drawXPt,
        y: yBottom,
        width: drawWPt,
        height: drawHPt,
        rotateDegCCW: 0,
      }
  }
}

/**
 * 生成透明中文页眉页脚覆盖层 PNG（确保 PDF 中文页眉页脚零乱码、不依赖外部字体文件）
 */
async function buildHeaderFooterOverlayPng(
  sheet: ComposedSheet,
  settings: LayoutSettings,
  totalPages: number,
): Promise<Uint8Array> {
  const dpi = 220
  const scale = dpi / 25.4
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(sheet.paperWidthMm * scale)
  canvas.height = Math.round(sheet.paperHeightMm * scale)
  const ctx = canvas.getContext('2d')!
  const left = (settings.marginLeftMm + settings.bindingMarginMm) * scale
  const right = (sheet.paperWidthMm - settings.marginRightMm) * scale
  const fontBase = '"Microsoft YaHei", "PingFang SC", sans-serif'

  const headerY = (settings.marginTopMm + 4.8) * scale
  ctx.fillStyle = '#334155'
  ctx.font = `600 ${2.9 * scale}px ${fontBase}`
  ctx.textAlign = 'left'
  ctx.fillText(settings.headerTitle || '费用报销发票打印单', left, headerY)

  ctx.fillStyle = '#64748b'
  ctx.font = `400 ${2.4 * scale}px ${fontBase}`
  ctx.textAlign = 'right'
  ctx.fillText(`本页 ${sheet.invoiceCount} 张`, right, headerY)

  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = Math.max(0.6, 0.18 * scale)
  ctx.beginPath()
  ctx.moveTo(left, (settings.marginTopMm + 6.8) * scale)
  ctx.lineTo(right, (settings.marginTopMm + 6.8) * scale)
  ctx.stroke()

  const footerY = (sheet.paperHeightMm - settings.marginBottomMm - 1.4) * scale
  ctx.beginPath()
  ctx.moveTo(left, (sheet.paperHeightMm - settings.marginBottomMm - 5.8) * scale)
  ctx.lineTo(right, (sheet.paperHeightMm - settings.marginBottomMm - 5.8) * scale)
  ctx.stroke()

  ctx.fillStyle = '#64748b'
  ctx.font = `400 ${2.4 * scale}px ${fontBase}`
  ctx.textAlign = 'left'
  const leftFooter = settings.showPageAmount
    ? `本页识别金额小计：${formatCurrency(sheet.pageAmount)}    |    ${APP_PRODUCT_NAME} v${APP_VERSION}`
    : `${APP_PRODUCT_NAME} v${APP_VERSION}`
  ctx.fillText(leftFooter, left, footerY)

  if (settings.showPageNumber) {
    ctx.textAlign = 'right'
    ctx.fillText(`第 ${sheet.sheetIndex + 1} / ${totalPages} 页`, right, footerY)
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('页眉页脚生成失败'))), 'image/png')
  })
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * 导出合并后的高清 PDF（原生 PDF 原色模式采用矢量无损嵌入；OFD/图片/滤镜/封面高 DPI 无损嵌入）
 */
export async function exportComposedPdf(
  sheets: ComposedSheet[],
  allItems: InvoiceItem[],
  settings: LayoutSettings,
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create()
  outDoc.setTitle(settings.headerTitle || `${APP_PRODUCT_NAME} 合并发票`)
  outDoc.setCreator(`${APP_PRODUCT_NAME} v${APP_VERSION}`)
  outDoc.setProducer(`${APP_PRODUCT_NAME} PDF 拼版引擎 v${APP_VERSION}`)

  const itemMap = new Map(allItems.map((it) => [it.id, it]))
  const loadedSourcePdfs = new Map<string, PDFDocument>()

  for (const sheet of sheets) {
    const pageW = sheet.paperWidthMm * MM_TO_PT
    const pageH = sheet.paperHeightMm * MM_TO_PT
    const page = outDoc.addPage([pageW, pageH])

    if (sheet.kind === 'cover') {
      const coverCanvas = document.createElement('canvas')
      await renderSheetToCanvas(coverCanvas, sheet, allItems, settings, sheets.length, {
        dpi: 240,
        isPreview: false,
      })
      const blob = await new Promise<Blob>((resolve, reject) => {
        coverCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('封面编码失败'))), 'image/png')
      })
      const coverPng = await outDoc.embedPng(new Uint8Array(await blob.arrayBuffer()))
      page.drawImage(coverPng, { x: 0, y: 0, width: pageW, height: pageH })
      continue
    }

    // 发票槽位绘制
    for (const slot of sheet.slots) {
      const item = itemMap.get(slot.invoiceId)
      if (!item) continue

      const drawXPt = slot.drawX * MM_TO_PT
      const drawYPtTop = slot.drawY * MM_TO_PT
      const drawWPt = slot.drawW * MM_TO_PT
      const drawHPt = slot.drawH * MM_TO_PT
      const placed = computePdfRotatedOrigin(
        drawXPt,
        drawYPtTop,
        drawWPt,
        drawHPt,
        pageH,
        slot.effectiveRotation,
      )

      const canUseVectorPdf = item.format === 'pdf' && settings.colorMode === 'original'
      let drewVector = false

      if (canUseVectorPdf) {
        try {
          const cacheKey = item.contentHash.replace(/_p\d+$/, '')
          let srcDoc = loadedSourcePdfs.get(cacheKey)
          if (!srcDoc) {
            srcDoc = await PDFDocument.load(item.rawBytes, { ignoreEncryption: true })
            loadedSourcePdfs.set(cacheKey, srcDoc)
          }
          const srcPage = srcDoc.getPage(item.pageIndex)
          const srcSize = srcPage.getSize()
          const crop = resolveEffectiveCropBox(item, settings)

          // 将归一化 top-down 裁剪框转为 PDF bottom-up boundingBox
          const leftPt = crop.x * srcSize.width
          const rightPt = (crop.x + crop.w) * srcSize.width
          const topPt = (1 - crop.y) * srcSize.height
          const bottomPt = (1 - crop.y - crop.h) * srcSize.height

          const embeddedPage = await outDoc.embedPage(srcPage, {
            left: leftPt,
            bottom: bottomPt,
            right: rightPt,
            top: topPt,
          })

          page.drawPage(embeddedPage, {
            x: placed.x,
            y: placed.y,
            width: placed.width,
            height: placed.height,
            rotate: degrees(placed.rotateDegCCW),
          })
          drewVector = true
        } catch {
          // 遇到异常加密/非标 PDF 时自动降级到高清 PNG 嵌入，保证一定能导出成功
          drewVector = false
        }
      }

      if (!drewVector) {
        const pngBytes = await buildCroppedInvoicePngBytes(item, settings)
        const embeddedImg = await outDoc.embedPng(pngBytes)
        page.drawImage(embeddedImg, {
          x: placed.x,
          y: placed.y,
          width: placed.width,
          height: placed.height,
          rotate: degrees(placed.rotateDegCCW),
        })
      }

      if (settings.showBorder) {
        page.drawRectangle({
          x: drawXPt,
          y: pageH - drawYPtTop - drawHPt,
          width: drawWPt,
          height: drawHPt,
          borderColor: rgb(0.79, 0.83, 0.88),
          borderWidth: 0.65,
        })
      }

      if (settings.cutLineStyle === 'corner') {
        const sx = slot.slotX * MM_TO_PT
        const syTop = slot.slotY * MM_TO_PT
        const sw = slot.slotW * MM_TO_PT
        const sh = slot.slotH * MM_TO_PT
        const syBottom = pageH - syTop - sh
        const len = 3.2 * MM_TO_PT
        const cColor = rgb(0.58, 0.64, 0.72)
        const segments: Array<[number, number, number, number]> = [
          [sx, syBottom + sh - len, sx, syBottom + sh],
          [sx, syBottom + sh, sx + len, syBottom + sh],
          [sx + sw - len, syBottom + sh, sx + sw, syBottom + sh],
          [sx + sw, syBottom + sh, sx + sw, syBottom + sh - len],
          [sx, syBottom + len, sx, syBottom],
          [sx, syBottom, sx + len, syBottom],
          [sx + sw - len, syBottom, sx + sw, syBottom],
          [sx + sw, syBottom, sx + sw, syBottom + len],
        ]
        for (const [x1, y1, x2, y2] of segments) {
          page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.7, color: cColor })
        }
      }
    }

    // 矢量虚线裁剪线
    if (settings.cutLineStyle === 'dashed') {
      for (const line of sheet.cutLines) {
        page.drawLine({
          start: { x: line.x1 * MM_TO_PT, y: pageH - line.y1 * MM_TO_PT },
          end: { x: line.x2 * MM_TO_PT, y: pageH - line.y2 * MM_TO_PT },
          thickness: 0.65,
          color: rgb(0.58, 0.64, 0.72),
          dashArray: [4, 3],
        })
      }
    }

    // 中文页眉页脚覆盖层
    if (settings.showHeaderFooter) {
      const overlayBytes = await buildHeaderFooterOverlayPng(sheet, settings, sheets.length)
      const overlayPng = await outDoc.embedPng(overlayBytes)
      page.drawImage(overlayPng, { x: 0, y: 0, width: pageW, height: pageH })
    }
  }

  return outDoc.save()
}
