import JSZip from 'jszip'
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { InvoiceFormat, InvoiceItem, InvoiceSourceType } from '@shared/types'
import { detectAutoCropBoxFromCanvas } from './imageTrim'
import { extractInvoiceMetadata } from './metadataExtractor'
import { renderOfdToCanvases } from './ofdRenderer'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

function createId(): string {
  return `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes.slice())
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function createThumbDataUrl(sourceCanvas: HTMLCanvasElement, maxEdge = 320): string {
  const ratio = Math.min(1, maxEdge / Math.max(sourceCanvas.width, sourceCanvas.height))
  const w = Math.max(1, Math.round(sourceCanvas.width * ratio))
  const h = Math.max(1, Math.round(sourceCanvas.height * ratio))
  const thumb = document.createElement('canvas')
  thumb.width = w
  thumb.height = h
  const ctx = thumb.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(sourceCanvas, 0, 0, w, h)
  return thumb.toDataURL('image/jpeg', 0.84)
}

function detectFileKind(bytes: Uint8Array, fileName: string): InvoiceFormat | 'zip' {
  const lower = fileName.toLowerCase()
  if (bytes.length >= 4) {
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return 'pdf'
    }
    if (
      (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) ||
      (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
      (bytes.length >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45)
    ) {
      return 'image'
    }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      if (lower.endsWith('.ofd')) return 'ofd'
      return 'zip'
    }
  }
  if (lower.endsWith('.ofd')) return 'ofd'
  if (lower.endsWith('.zip')) return 'zip'
  if (/\.(png|jpe?g|webp|bmp)$/i.test(lower)) return 'image'
  return 'pdf'
}

async function parsePdfBytes(
  bytes: Uint8Array,
  name: string,
  sourceType: InvoiceSourceType,
  extra?: { sourceUrl?: string; sourcePath?: string },
): Promise<InvoiceItem[]> {
  const baseHash = await sha256Hex(bytes)
  // pdf.js 会转移传入的 ArrayBuffer，因此这里复制一份专供解析，保留完整原始 bytes 供矢量导出
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
  })
  const pdfDoc = await loadingTask.promise
  const pageCount = pdfDoc.numPages
  const items: InvoiceItem[] = []

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdfDoc.getPage(p)
    const viewport1 = page.getViewport({ scale: 1 })
    // 兼顾高清打印清晰度与内存开销，目标长边 ~2000px（接近 240~300 DPI）
    const targetScale = Math.min(3.2, Math.max(2.0, 2000 / Math.max(viewport1.width, viewport1.height)))
    const viewport = page.getViewport({ scale: targetScale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvas, canvasContext: ctx, viewport }).promise

    const textContent = await page.getTextContent()
    const pageText = textContent.items
      .map((it) => ('str' in it ? it.str : ''))
      .join(' ')

    const autoCropBox = detectAutoCropBoxFromCanvas(canvas)
    const displayName = pageCount > 1 ? `${name} (第${p}页)` : name
    const metadata = extractInvoiceMetadata(pageText, displayName)

    items.push({
      id: createId(),
      name: displayName,
      sourceType,
      sourceUrl: extra?.sourceUrl,
      sourcePath: extra?.sourcePath,
      format: 'pdf',
      pageIndex: p - 1,
      pageCount,
      rawBytes: bytes,
      contentHash: pageCount > 1 ? `${baseHash}_p${p}` : baseHash,
      previewDataUrl: canvas.toDataURL('image/png'),
      thumbDataUrl: createThumbDataUrl(canvas),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      pdfWidthPt: viewport1.width,
      pdfHeightPt: viewport1.height,
      autoCropBox,
      trimMode: 'auto',
      rotation: 0,
      selected: true,
      metadata,
      duplicateStatus: 'none',
      importedAt: Date.now(),
    })
  }

  return items
}

async function parseOfdBytes(
  bytes: Uint8Array,
  name: string,
  sourceType: InvoiceSourceType,
  extra?: { sourceUrl?: string; sourcePath?: string },
): Promise<InvoiceItem[]> {
  const baseHash = await sha256Hex(bytes)
  const { customData, pages } = await renderOfdToCanvases(bytes, 240)
  const items: InvoiceItem[] = []

  for (const page of pages) {
    const autoCropBox = detectAutoCropBoxFromCanvas(page.canvas)
    const displayName = pages.length > 1 ? `${name} (第${page.pageIndex + 1}页)` : name
    const metadata = extractInvoiceMetadata(page.text, displayName, { customData })

    items.push({
      id: createId(),
      name: displayName,
      sourceType,
      sourceUrl: extra?.sourceUrl,
      sourcePath: extra?.sourcePath,
      format: 'ofd',
      pageIndex: page.pageIndex,
      pageCount: pages.length,
      rawBytes: bytes,
      contentHash: pages.length > 1 ? `${baseHash}_p${page.pageIndex + 1}` : baseHash,
      previewDataUrl: page.canvas.toDataURL('image/png'),
      thumbDataUrl: createThumbDataUrl(page.canvas),
      pixelWidth: page.canvas.width,
      pixelHeight: page.canvas.height,
      autoCropBox,
      trimMode: 'auto',
      rotation: 0,
      selected: true,
      metadata,
      duplicateStatus: 'none',
      importedAt: Date.now(),
    })
  }

  return items
}

async function parseImageBytes(
  bytes: Uint8Array,
  name: string,
  sourceType: InvoiceSourceType,
  extra?: { sourceUrl?: string; sourcePath?: string },
): Promise<InvoiceItem[]> {
  const hash = await sha256Hex(bytes)
  const mime = /\.png$/i.test(name)
    ? 'image/png'
    : /\.webp$/i.test(name)
      ? 'image/webp'
      : 'image/jpeg'
  const blob = new Blob([bytes.slice()], { type: mime })
  const url = URL.createObjectURL(blob)

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error(`无法解码图片: ${name}`))
      el.src = url
    })

    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)

    const autoCropBox = detectAutoCropBoxFromCanvas(canvas)
    const metadata = extractInvoiceMetadata('', name, { isImageOnly: true })

    return [
      {
        id: createId(),
        name,
        sourceType,
        sourceUrl: extra?.sourceUrl,
        sourcePath: extra?.sourcePath,
        format: 'image',
        pageIndex: 0,
        pageCount: 1,
        rawBytes: bytes,
        contentHash: hash,
        previewDataUrl: canvas.toDataURL('image/png'),
        thumbDataUrl: createThumbDataUrl(canvas),
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        autoCropBox,
        trimMode: 'auto',
        rotation: 0,
        selected: true,
        metadata,
        duplicateStatus: 'none',
        importedAt: Date.now(),
      },
    ]
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * 统一解析入口：支持 PDF、OFD、常见图片与 ZIP 压缩包（自动判别 OFD vs 普通 ZIP）
 */
export async function parseInvoiceFile(
  bytes: Uint8Array,
  name: string,
  sourceType: InvoiceSourceType,
  extra?: { sourceUrl?: string; sourcePath?: string },
): Promise<InvoiceItem[]> {
  const kind = detectFileKind(bytes, name)

  if (kind === 'zip') {
    const zip = await JSZip.loadAsync(bytes)
    // 如果内部包含 OFD.xml，说明是没带 .ofd 扩展名的 OFD 数电票
    const hasOfdXml = Object.keys(zip.files).some((k) => k.toLowerCase() === 'ofd.xml')
    if (hasOfdXml) {
      return parseOfdBytes(bytes, name, sourceType, extra)
    }

    const extracted: InvoiceItem[] = []
    for (const entryName of Object.keys(zip.files)) {
      const entry = zip.files[entryName]
      if (entry.dir) continue
      if (!/\.(pdf|ofd|png|jpe?g|webp)$/i.test(entryName)) continue
      const childBytes = await entry.async('uint8array')
      const baseName = entryName.split('/').pop() || entryName
      const childItems = await parseInvoiceFile(childBytes, baseName, sourceType, extra)
      extracted.push(...childItems)
    }
    if (extracted.length === 0) {
      throw new Error(`压缩包 ${name} 中未找到受支持的 PDF / OFD / 图片发票`)
    }
    return extracted
  }

  if (kind === 'ofd') {
    return parseOfdBytes(bytes, name, sourceType, extra)
  }
  if (kind === 'image') {
    return parseImageBytes(bytes, name, sourceType, extra)
  }
  return parsePdfBytes(bytes, name, sourceType, extra)
}
