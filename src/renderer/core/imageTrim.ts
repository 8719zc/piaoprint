import type { ColorPrintMode, CropBox } from '@shared/types'

/**
 * 从 RGBA 像素数组检测非白边有效内容区域（返回归一化 CropBox）
 * 纯数据函数，便于在 Node/Vitest 环境直接做单元测试
 */
export function detectCropBoxFromRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: {
    whiteThreshold?: number
    alphaThreshold?: number
    safetyMarginRatio?: number
  },
): CropBox {
  const full: CropBox = { x: 0, y: 0, w: 1, h: 1 }
  if (width <= 4 || height <= 4 || data.length < width * height * 4) {
    return full
  }

  const whiteThreshold = options?.whiteThreshold ?? 245
  const alphaThreshold = options?.alphaThreshold ?? 12
  const safetyMarginRatio = options?.safetyMarginRatio ?? 0.008

  // 降采样步长以兼顾性能与精度
  const stepX = Math.max(1, Math.floor(width / 480))
  const stepY = Math.max(1, Math.floor(height / 480))

  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let nonWhiteCount = 0

  for (let y = 0; y < height; y += stepY) {
    const rowOffset = y * width * 4
    for (let x = 0; x < width; x += stepX) {
      const idx = rowOffset + x * 4
      const a = data[idx + 3]
      if (a <= alphaThreshold) continue
      const r = data[idx]
      const g = data[idx + 1]
      const b = data[idx + 2]
      if (r < whiteThreshold || g < whiteThreshold || b < whiteThreshold) {
        nonWhiteCount++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  // 空白页或噪点过少时不裁剪
  if (nonWhiteCount < 16 || maxX <= minX || maxY <= minY) {
    return full
  }

  const padX = Math.ceil(width * safetyMarginRatio) + stepX
  const padY = Math.ceil(height * safetyMarginRatio) + stepY

  const x0 = Math.max(0, minX - padX)
  const y0 = Math.max(0, minY - padY)
  const x1 = Math.min(width, maxX + padX)
  const y1 = Math.min(height, maxY + padY)

  const boxW = (x1 - x0) / width
  const boxH = (y1 - y0) / height

  // 防止极端异常误裁掉主体
  if (boxW < 0.08 || boxH < 0.08) {
    return full
  }

  return {
    x: x0 / width,
    y: y0 / height,
    w: boxW,
    h: boxH,
  }
}

export function detectAutoCropBoxFromCanvas(canvas: HTMLCanvasElement): CropBox {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { x: 0, y: 0, w: 1, h: 1 }
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return detectCropBoxFromRgba(imgData.data, canvas.width, canvas.height)
}

/**
 * 对 Canvas 像素应用打印色彩优化（黑白省墨灰度 / 清晰加深）
 */
export function applyColorModeToCanvas(canvas: HTMLCanvasElement, mode: ColorPrintMode): void {
  if (mode === 'original') return
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = imageData.data

  if (mode === 'grayscale') {
    for (let i = 0; i < d.length; i += 4) {
      // 标准亮度转换 + 轻微对比度拉升 + 浅灰底色压白（省墨）
      let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      if (lum > 236) {
        lum = 255
      } else {
        lum = Math.max(0, Math.min(255, (lum - 128) * 1.18 + 122))
      }
      d[i] = lum
      d[i + 1] = lum
      d[i + 2] = lum
    }
  } else if (mode === 'enhance') {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i]
      const g = d[i + 1]
      const b = d[i + 2]
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      // 接近白色的底灰直接压纯白
      if (lum > 240 && Math.abs(r - g) < 12 && Math.abs(g - b) < 12) {
        d[i] = 255
        d[i + 1] = 255
        d[i + 2] = 255
      } else {
        // 增强文字与红章对比度
        d[i] = Math.max(0, Math.min(255, Math.round((r - 128) * 1.24 + 116)))
        d[i + 1] = Math.max(0, Math.min(255, Math.round((g - 128) * 1.24 + 116)))
        d[i + 2] = Math.max(0, Math.min(255, Math.round((b - 128) * 1.24 + 116)))
      }
    }
  }

  ctx.putImageData(imageData, 0, 0)
}
