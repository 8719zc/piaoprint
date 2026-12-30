import JSZip from 'jszip'

export interface OfdPageRenderResult {
  pageIndex: number
  widthMm: number
  heightMm: number
  canvas: HTMLCanvasElement
  text: string
}

export interface OfdDocumentData {
  customData: Record<string, string>
  pages: Array<{
    pageIndex: number
    widthMm: number
    heightMm: number
    text: string
    canvas?: HTMLCanvasElement
  }>
}

function normalizeZipPath(baseDir: string, target: string): string {
  const cleaned = target.replace(/\\/g, '/').replace(/^\/+/, '')
  if (target.startsWith('/')) {
    return cleaned
  }
  const parts = (baseDir ? `${baseDir}/${cleaned}` : cleaned).split('/')
  const stack: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') {
      stack.pop()
    } else {
      stack.push(part)
    }
  }
  return stack.join('/')
}

function getDirName(filePath: string): string {
  const idx = filePath.lastIndexOf('/')
  return idx >= 0 ? filePath.slice(0, idx) : ''
}

function parseBox(boxStr: string | null | undefined, fallback: [number, number, number, number]): [number, number, number, number] {
  if (!boxStr) return fallback
  const nums = boxStr
    .trim()
    .split(/\s+/)
    .map((n) => Number.parseFloat(n))
  if (nums.length >= 4 && nums.every((n) => Number.isFinite(n))) {
    return [nums[0], nums[1], nums[2], nums[3]]
  }
  return fallback
}

function parseDeltaValues(raw: string | null): number[] {
  if (!raw) return []
  const tokens = raw.trim().split(/\s+/)
  const values: number[] = []
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 'g' && i + 2 < tokens.length) {
      const count = Number.parseInt(tokens[i + 1], 10)
      const val = Number.parseFloat(tokens[i + 2])
      if (Number.isFinite(count) && Number.isFinite(val)) {
        for (let k = 0; k < count; k++) values.push(val)
      }
      i += 2
    } else {
      const val = Number.parseFloat(tokens[i])
      if (Number.isFinite(val)) values.push(val)
    }
  }
  return values
}

function parseOfdColor(el: Element | null, fallback = '#111111'): string {
  if (!el) return fallback
  const val = el.getAttribute('Value')
  if (!val) return fallback
  const nums = val
    .trim()
    .split(/\s+/)
    .map((n) => Number.parseInt(n, 10))
  const alphaAttr = el.getAttribute('Alpha')
  const alpha = alphaAttr !== null ? Math.max(0, Math.min(1, Number.parseInt(alphaAttr, 10) / 255)) : 1
  if (nums.length >= 3 && nums.every((n) => Number.isFinite(n))) {
    return alpha < 1 ? `rgba(${nums[0]}, ${nums[1]}, ${nums[2]}, ${alpha})` : `rgb(${nums[0]}, ${nums[1]}, ${nums[2]})`
  }
  if (nums.length === 1 && Number.isFinite(nums[0])) {
    const g = nums[0]
    return alpha < 1 ? `rgba(${g}, ${g}, ${g}, ${alpha})` : `rgb(${g}, ${g}, ${g})`
  }
  return fallback
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const list = root.getElementsByTagName('*')
  const result: Element[] = []
  for (let i = 0; i < list.length; i++) {
    const el = list[i]
    if (el.localName === localName || el.nodeName.endsWith(`:${localName}`)) {
      result.push(el)
    }
  }
  return result
}

function findDirectChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i]
    if (child.localName === localName || child.nodeName.endsWith(`:${localName}`)) {
      return child
    }
  }
  return null
}

function traceAbbreviatedPath(ctx: CanvasRenderingContext2D, data: string, scale: number) {
  const tokens = data.trim().split(/\s+/)
  let i = 0
  let curX = 0
  let curY = 0
  ctx.beginPath()

  while (i < tokens.length) {
    const cmd = tokens[i++]
    switch (cmd) {
      case 'S':
      case 'M': {
        const x = Number.parseFloat(tokens[i++]) * scale
        const y = Number.parseFloat(tokens[i++]) * scale
        if (Number.isFinite(x) && Number.isFinite(y)) {
          ctx.moveTo(x, y)
          curX = x
          curY = y
        }
        break
      }
      case 'L': {
        const x = Number.parseFloat(tokens[i++]) * scale
        const y = Number.parseFloat(tokens[i++]) * scale
        if (Number.isFinite(x) && Number.isFinite(y)) {
          ctx.lineTo(x, y)
          curX = x
          curY = y
        }
        break
      }
      case 'Q': {
        const cx = Number.parseFloat(tokens[i++]) * scale
        const cy = Number.parseFloat(tokens[i++]) * scale
        const x = Number.parseFloat(tokens[i++]) * scale
        const y = Number.parseFloat(tokens[i++]) * scale
        if ([cx, cy, x, y].every(Number.isFinite)) {
          ctx.quadraticCurveTo(cx, cy, x, y)
          curX = x
          curY = y
        }
        break
      }
      case 'B': {
        const c1x = Number.parseFloat(tokens[i++]) * scale
        const c1y = Number.parseFloat(tokens[i++]) * scale
        const c2x = Number.parseFloat(tokens[i++]) * scale
        const c2y = Number.parseFloat(tokens[i++]) * scale
        const x = Number.parseFloat(tokens[i++]) * scale
        const y = Number.parseFloat(tokens[i++]) * scale
        if ([c1x, c1y, c2x, c2y, x, y].every(Number.isFinite)) {
          ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x, y)
          curX = x
          curY = y
        }
        break
      }
      case 'A': {
        // 简化椭圆弧兜底直线连接至终点，避免解析中断
        const rx = Number.parseFloat(tokens[i++])
        const ry = Number.parseFloat(tokens[i++])
        i += 3 // angle, large, sweep
        const x = Number.parseFloat(tokens[i++]) * scale
        const y = Number.parseFloat(tokens[i++]) * scale
        if (Number.isFinite(x) && Number.isFinite(y)) {
          if (Number.isFinite(rx) && Number.isFinite(ry) && Math.abs(rx - ry) < 0.01) {
            ctx.quadraticCurveTo((curX + x) / 2, (curY + y) / 2, x, y)
          } else {
            ctx.lineTo(x, y)
          }
          curX = x
          curY = y
        }
        break
      }
      case 'C': {
        ctx.closePath()
        break
      }
      default:
        break
    }
  }
}

async function loadZipFileText(zip: JSZip, targetPath: string): Promise<string | null> {
  const exact = zip.file(targetPath)
  if (exact) return exact.async('string')
  // 大小写不敏感查找（部分 OFD 导出器路径大小写不统一）
  const lower = targetPath.toLowerCase()
  const matched = Object.keys(zip.files).find((k) => k.toLowerCase() === lower)
  if (matched) {
    return zip.files[matched].async('string')
  }
  return null
}

async function loadZipFileUint8(zip: JSZip, targetPath: string): Promise<Uint8Array | null> {
  const exact = zip.file(targetPath)
  if (exact) return exact.async('uint8array')
  const lower = targetPath.toLowerCase()
  const matched = Object.keys(zip.files).find((k) => k.toLowerCase() === lower)
  if (matched) {
    return zip.files[matched].async('uint8array')
  }
  return null
}

function loadImageFromBytes(bytes: Uint8Array, mime: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const blob = new Blob([bytes.slice()], { type: mime })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(null)
    }
    img.src = url
  })
}

/**
 * 轻量纯文本提取（不依赖 DOM/Canvas，适用于 Node 测试和快速元数据提取）
 */
export async function extractOfdMetadataAndText(bytes: Uint8Array): Promise<{
  customData: Record<string, string>
  pageTexts: string[]
  isOfd: boolean
}> {
  const zip = await JSZip.loadAsync(bytes)
  const ofdXmlText = await loadZipFileText(zip, 'OFD.xml')
  if (!ofdXmlText) {
    return { customData: {}, pageTexts: [], isOfd: false }
  }

  const customData: Record<string, string> = {}
  const customMatches = ofdXmlText.matchAll(
    /<(?:[\w-]+:)?CustomData[^>]*Name=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:[\w-]+:)?CustomData>/gi,
  )
  for (const m of customMatches) {
    const key = m[1].trim()
    const val = m[2].replace(/<[^>]+>/g, '').trim()
    if (key && val) customData[key] = val
  }

  const docRootMatch = ofdXmlText.match(/<(?:[\w-]+:)?DocRoot[^>]*>([^<]+)<\/(?:[\w-]+:)?DocRoot>/i)
  const docRootPath = docRootMatch?.[1]?.trim().replace(/^\/+/, '') || 'Doc_0/Document.xml'
  const docDir = getDirName(docRootPath)
  const docXmlText = await loadZipFileText(zip, docRootPath)
  if (!docXmlText) {
    return { customData, pageTexts: [], isOfd: true }
  }

  const pageMatches = Array.from(
    docXmlText.matchAll(/<(?:[\w-]+:)?Page\b[^>]*BaseLoc=["']([^"']+)["'][^>]*\/?>/gi),
  )
  const pageTexts: string[] = []
  for (const pm of pageMatches) {
    const pagePath = normalizeZipPath(docDir, pm[1])
    const pageXml = await loadZipFileText(zip, pagePath)
    if (!pageXml) continue
    const texts: string[] = []
    for (const tm of pageXml.matchAll(/<(?:[\w-]+:)?TextCode[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?TextCode>/gi)) {
      const piece = tm[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .trim()
      if (piece) texts.push(piece)
    }
    pageTexts.push(texts.join(' '))
  }

  return { customData, pageTexts, isOfd: true }
}

/**
 * 完整解析并高清渲染 OFD 数电票各页到 Canvas（浏览器/Electron 渲染进程）
 */
export async function renderOfdToCanvases(
  bytes: Uint8Array,
  dpi = 220,
): Promise<{
  customData: Record<string, string>
  pages: OfdPageRenderResult[]
}> {
  const zip = await JSZip.loadAsync(bytes)
  const ofdXmlText = await loadZipFileText(zip, 'OFD.xml')
  if (!ofdXmlText) {
    throw new Error('不是有效的 OFD 文件（缺少 OFD.xml）')
  }

  const parser = new DOMParser()
  const ofdDoc = parser.parseFromString(ofdXmlText, 'application/xml')

  // 提取 CustomDatas
  const customData: Record<string, string> = {}
  for (const cd of getElementsByLocalName(ofdDoc, 'CustomData')) {
    const name = cd.getAttribute('Name')?.trim()
    const val = cd.textContent?.trim()
    if (name && val) customData[name] = val
  }

  const docRootEl = getElementsByLocalName(ofdDoc, 'DocRoot')[0]
  const docRootPath = (docRootEl?.textContent?.trim() || 'Doc_0/Document.xml').replace(/^\/+/, '')
  const docDir = getDirName(docRootPath)

  const docXmlText = await loadZipFileText(zip, docRootPath)
  if (!docXmlText) {
    throw new Error(`无法读取 OFD 文档入口: ${docRootPath}`)
  }
  const docXml = parser.parseFromString(docXmlText, 'application/xml')

  // 文档默认物理尺寸（mm）
  const commonDataEl = getElementsByLocalName(docXml, 'CommonData')[0]
  const defaultBoxEl = commonDataEl ? getElementsByLocalName(commonDataEl, 'PhysicalBox')[0] : null
  const defaultBox = parseBox(defaultBoxEl?.textContent, [0, 0, 210, 140])

  // 加载资源表（字体与多媒体图片）
  const fontMap = new Map<string, string>()
  const mediaMap = new Map<string, { path: string; format: string }>()

  const resLocElements = [
    ...getElementsByLocalName(docXml, 'PublicRes'),
    ...getElementsByLocalName(docXml, 'DocumentRes'),
  ]

  for (const resEl of resLocElements) {
    const rel = resEl.textContent?.trim()
    if (!rel) continue
    const resPath = normalizeZipPath(docDir, rel)
    const resText = await loadZipFileText(zip, resPath)
    if (!resText) continue
    const resXml = parser.parseFromString(resText, 'application/xml')
    const baseLocAttr = resXml.documentElement.getAttribute('BaseLoc') || ''
    const resBaseDir = normalizeZipPath(getDirName(resPath), baseLocAttr)

    for (const fontEl of getElementsByLocalName(resXml, 'Font')) {
      const id = fontEl.getAttribute('ID')
      const family = fontEl.getAttribute('FamilyName') || fontEl.getAttribute('FontName') || 'SimSun'
      if (id) fontMap.set(id, family)
    }

    for (const mediaEl of getElementsByLocalName(resXml, 'MultiMedia')) {
      const id = mediaEl.getAttribute('ID')
      const format = (mediaEl.getAttribute('Format') || 'PNG').toUpperCase()
      const fileEl = findDirectChildByLocalName(mediaEl, 'MediaFile')
      const mediaFile = fileEl?.textContent?.trim()
      if (id && mediaFile) {
        mediaMap.set(id, {
          path: normalizeZipPath(resBaseDir, mediaFile),
          format,
        })
      }
    }
  }

  // 加载模板页（数电票底板框线、标题与国税印章常在 TemplatePage 中）
  const templateMap = new Map<string, Document>()
  for (const tplEl of getElementsByLocalName(docXml, 'TemplatePage')) {
    const id = tplEl.getAttribute('ID')
    const baseLoc = tplEl.getAttribute('BaseLoc')
    if (!id || !baseLoc) continue
    const tplPath = normalizeZipPath(docDir, baseLoc)
    const tplText = await loadZipFileText(zip, tplPath)
    if (tplText) {
      templateMap.set(id, parser.parseFromString(tplText, 'application/xml'))
    }
  }

  const imageCache = new Map<string, HTMLImageElement | null>()
  const getMediaImage = async (resId: string): Promise<HTMLImageElement | null> => {
    if (imageCache.has(resId)) return imageCache.get(resId) ?? null
    const info = mediaMap.get(resId)
    if (!info) return null
    const raw = await loadZipFileUint8(zip, info.path)
    if (!raw) return null
    const mime =
      info.format === 'JPG' || info.format === 'JPEG'
        ? 'image/jpeg'
        : info.format === 'WEBP'
          ? 'image/webp'
          : 'image/png'
    const img = await loadImageFromBytes(raw, mime)
    imageCache.set(resId, img)
    return img
  }

  const scale = dpi / 25.4 // mm -> px

  const renderLayerObjects = async (
    ctx: CanvasRenderingContext2D,
    xmlDoc: Document,
    collectedTexts: string[],
  ) => {
    const layers = getElementsByLocalName(xmlDoc, 'Layer')
    for (const layer of layers) {
      const children = Array.from(layer.children)
      for (const obj of children) {
        const tag = obj.localName || obj.nodeName.split(':').pop() || ''
        const boundary = parseBox(obj.getAttribute('Boundary'), [0, 0, 0, 0])
        const ctmAttr = obj.getAttribute('CTM')
        const ctm = ctmAttr
          ? ctmAttr
              .trim()
              .split(/\s+/)
              .map((n) => Number.parseFloat(n))
          : null

        if (tag === 'PathObject') {
          const abEl = findDirectChildByLocalName(obj, 'AbbreviatedData')
          const pathData = abEl?.textContent?.trim()
          if (!pathData) continue

          ctx.save()
          ctx.translate(boundary[0] * scale, boundary[1] * scale)
          if (ctm && ctm.length === 6 && ctm.every(Number.isFinite)) {
            ctx.transform(ctm[0], ctm[1], ctm[2], ctm[3], ctm[4] * scale, ctm[5] * scale)
          }

          traceAbbreviatedPath(ctx, pathData, scale)

          const shouldFill = obj.getAttribute('Fill') === 'true'
          const shouldStroke = obj.getAttribute('Stroke') !== 'false'

          if (shouldFill) {
            const fillEl = findDirectChildByLocalName(obj, 'FillColor')
            ctx.fillStyle = parseOfdColor(fillEl, '#000000')
            ctx.fill()
          }
          if (shouldStroke) {
            const strokeEl = findDirectChildByLocalName(obj, 'StrokeColor')
            const lw = Number.parseFloat(obj.getAttribute('LineWidth') || '0.353')
            ctx.strokeStyle = parseOfdColor(strokeEl, '#9e3223')
            ctx.lineWidth = Math.max(0.75, (Number.isFinite(lw) ? lw : 0.353) * scale)
            ctx.stroke()
          }
          ctx.restore()
        } else if (tag === 'TextObject') {
          const sizeMm = Number.parseFloat(obj.getAttribute('Size') || '3.5')
          const fontId = obj.getAttribute('Font') || ''
          const rawFamily = fontMap.get(fontId) || 'SimSun'
          const weight = Number.parseInt(obj.getAttribute('Weight') || '400', 10)
          const fillEl = findDirectChildByLocalName(obj, 'FillColor')
          const fillColor = parseOfdColor(fillEl, '#111111')
          const fontFamily = /黑|Hei|Microsoft YaHei/i.test(rawFamily)
            ? '"Microsoft YaHei", "SimHei", sans-serif'
            : /楷|Kai/i.test(rawFamily)
              ? '"KaiTi", "STKaiti", serif'
              : '"SimSun", "Songti SC", "Microsoft YaHei", serif'

          ctx.save()
          ctx.translate(boundary[0] * scale, boundary[1] * scale)
          if (ctm && ctm.length === 6 && ctm.every(Number.isFinite)) {
            ctx.transform(ctm[0], ctm[1], ctm[2], ctm[3], ctm[4] * scale, ctm[5] * scale)
          }
          ctx.fillStyle = fillColor
          ctx.font = `${weight >= 600 ? '700' : '400'} ${Math.max(8, sizeMm * scale)}px ${fontFamily}`
          ctx.textBaseline = 'alphabetic'

          for (const tc of getElementsByLocalName(obj, 'TextCode')) {
            const text = tc.textContent ?? ''
            if (!text) continue
            collectedTexts.push(text)

            let x = Number.parseFloat(tc.getAttribute('X') || '0')
            let y = Number.parseFloat(tc.getAttribute('Y') || '0')
            const deltaX = parseDeltaValues(tc.getAttribute('DeltaX'))
            const deltaY = parseDeltaValues(tc.getAttribute('DeltaY'))

            const chars = Array.from(text)
            if (deltaX.length === 0 && deltaY.length === 0) {
              ctx.fillText(text, x * scale, y * scale)
            } else {
              for (let c = 0; c < chars.length; c++) {
                ctx.fillText(chars[c], x * scale, y * scale)
                if (c < deltaX.length) x += deltaX[c]
                else x += sizeMm * 0.65
                if (c < deltaY.length) y += deltaY[c]
              }
            }
          }
          ctx.restore()
        } else if (tag === 'ImageObject') {
          const resId = obj.getAttribute('ResourceID')
          if (!resId) continue
          const img = await getMediaImage(resId)
          if (!img) continue

          ctx.save()
          ctx.translate(boundary[0] * scale, boundary[1] * scale)
          if (ctm && ctm.length === 6 && ctm.every(Number.isFinite)) {
            // OFD ImageObject 的 CTM 将单位正方形 [0,1]x[0,1] 映射到目标 mm 尺寸
            ctx.drawImage(
              img,
              ctm[4] * scale,
              ctm[5] * scale,
              Math.abs(ctm[0]) * scale || boundary[2] * scale,
              Math.abs(ctm[3]) * scale || boundary[3] * scale,
            )
          } else {
            ctx.drawImage(img, 0, 0, boundary[2] * scale, boundary[3] * scale)
          }
          ctx.restore()
        }
      }
    }
  }

  const pageEls = getElementsByLocalName(docXml, 'Page')
  const pages: OfdPageRenderResult[] = []

  for (let idx = 0; idx < pageEls.length; idx++) {
    const baseLoc = pageEls[idx].getAttribute('BaseLoc')
    if (!baseLoc) continue
    const pagePath = normalizeZipPath(docDir, baseLoc)
    const pageXmlText = await loadZipFileText(zip, pagePath)
    if (!pageXmlText) continue
    const pageXml = parser.parseFromString(pageXmlText, 'application/xml')

    const areaBoxEl = getElementsByLocalName(pageXml, 'PhysicalBox')[0]
    const pageBox = parseBox(areaBoxEl?.textContent, defaultBox)
    const widthMm = pageBox[2] || 210
    const heightMm = pageBox[3] || 140

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(200, Math.round(widthMm * scale))
    canvas.height = Math.max(200, Math.round(heightMm * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const collectedTexts: string[] = []

    // 1. 先绘制关联模板层（Background / Default）
    for (const tplRef of getElementsByLocalName(pageXml, 'Template')) {
      const tid = tplRef.getAttribute('TemplateID')
      if (tid && templateMap.has(tid)) {
        await renderLayerObjects(ctx, templateMap.get(tid)!, collectedTexts)
      }
    }

    // 2. 绘制本页内容层
    await renderLayerObjects(ctx, pageXml, collectedTexts)

    pages.push({
      pageIndex: idx,
      widthMm,
      heightMm,
      canvas,
      text: collectedTexts.join(' '),
    })
  }

  return { customData, pages }
}
