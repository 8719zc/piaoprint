import { describe, expect, it } from 'vitest'
import type { InvoiceItem } from '@shared/types'
import { detectCropBoxFromRgba } from '@/core/imageTrim'
import {
  computeComposedSheets,
  computeSlotPlacement,
  createDefaultLayoutSettings,
} from '@/core/layoutEngine'

function makeDummyInvoice(id: string, width: number, height: number, amount: number): InvoiceItem {
  return {
    id,
    name: `${id}.pdf`,
    sourceType: 'local',
    format: 'pdf',
    pageIndex: 0,
    pageCount: 1,
    rawBytes: new Uint8Array([1]),
    contentHash: id,
    previewDataUrl: '',
    thumbDataUrl: '',
    pixelWidth: width,
    pixelHeight: height,
    autoCropBox: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    trimMode: 'auto',
    rotation: 0,
    selected: true,
    metadata: {
      invoiceNumber: '',
      invoiceCode: '',
      issueDate: '',
      amount,
      sellerName: '',
      buyerName: '',
      category: 'vat_digital',
      rawTextSnippet: '',
    },
    duplicateStatus: 'none',
    importedAt: Date.now(),
  }
}

describe('imageTrim.detectCropBoxFromRgba', () => {
  it('trims surrounding white margins accurately', () => {
    const w = 200
    const h = 100
    const data = new Uint8ClampedArray(w * h * 4).fill(255)

    // 在 [40..160) x [20..80) 绘制深色发票主体
    for (let y = 20; y < 80; y++) {
      for (let x = 40; x < 160; x++) {
        const idx = (y * w + x) * 4
        data[idx] = 25
        data[idx + 1] = 45
        data[idx + 2] = 90
        data[idx + 3] = 255
      }
    }

    const box = detectCropBoxFromRgba(data, w, h)
    expect(box.x).toBeGreaterThan(0.15)
    expect(box.x).toBeLessThan(0.22)
    expect(box.y).toBeGreaterThan(0.15)
    expect(box.y).toBeLessThan(0.22)
    expect(box.w).toBeGreaterThan(0.58)
    expect(box.w).toBeLessThan(0.66)
    expect(box.h).toBeGreaterThan(0.58)
    expect(box.h).toBeLessThan(0.68)
  })

  it('falls back to full frame on pure white canvas', () => {
    const w = 100
    const h = 100
    const data = new Uint8ClampedArray(w * h * 4).fill(255)
    expect(detectCropBoxFromRgba(data, w, h)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
})

describe('layoutEngine imposition', () => {
  it('composes cover sheet + 2-up A4 sheets with binding margin and cut lines', () => {
    const settings = createDefaultLayoutSettings() // 默认 A4 纵向 2张/页 + 封面 + 8mm 装订留白
    const items = [
      makeDummyInvoice('inv1', 1600, 1000, 120.5),
      makeDummyInvoice('inv2', 1600, 1000, 279.5),
      makeDummyInvoice('inv3', 1600, 1000, 500),
    ]

    const sheets = computeComposedSheets(items, settings)
    // 1 张汇总封面 + 2 张发票拼版页（2 + 1）
    expect(sheets).toHaveLength(3)
    expect(sheets[0].kind).toBe('cover')
    expect(sheets[0].pageAmount).toBe(900)
    expect(sheets[0].invoiceCount).toBe(3)

    expect(sheets[1].kind).toBe('invoices')
    expect(sheets[1].slots).toHaveLength(2)
    expect(sheets[1].pageAmount).toBe(400)
    expect(sheets[1].cutLines).toHaveLength(1) // 中间 1 条水平裁剪线
    // 验证左侧装订留白生效（marginLeft 10 + binding 8 = 18mm）
    expect(sheets[1].slots[0].slotX).toBe(18)

    expect(sheets[2].slots).toHaveLength(1)
    expect(sheets[2].pageAmount).toBe(500)
  })

  it('auto-rotates tall invoice when placed into wide landscape slot', () => {
    const tallInvoice = makeDummyInvoice('tall', 800, 1600, 88)
    const placed = computeSlotPlacement(tallInvoice, 10, 10, 180, 100, {
      autoTrim: false,
      trimPaddingMm: 1,
      autoRotate: true,
    })
    expect(placed.effectiveRotation).toBe(90)
    expect(placed.drawW).toBeGreaterThan(placed.drawH)
  })
})
