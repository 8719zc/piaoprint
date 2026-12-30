import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { InvoiceItem } from '@shared/types'
import {
  buildArchiveFileName,
  buildArchiveZipBytes,
  buildReimbursementCsv,
} from '@/core/exportBundle'
import { resolveEffectiveCropBox } from '@/core/layoutEngine'

function makeSampleItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'inv_1',
    name: 'raw_download.pdf',
    sourceType: 'local',
    format: 'pdf',
    pageIndex: 0,
    pageCount: 1,
    rawBytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    contentHash: 'hash_abc',
    previewDataUrl: '',
    thumbDataUrl: '',
    pixelWidth: 1600,
    pixelHeight: 1000,
    autoCropBox: { x: 0.1, y: 0.12, w: 0.8, h: 0.76 },
    trimMode: 'auto',
    rotation: 0,
    selected: true,
    metadata: {
      invoiceNumber: '26312000000192837461',
      invoiceCode: '',
      issueDate: '2026-12-18',
      amount: 898.5,
      sellerName: '上海/蓝鲸:酒店*有限公司',
      buyerName: '星辰创新科技有限公司',
      category: 'vat_digital',
      rawTextSnippet: '',
    },
    duplicateStatus: 'none',
    importedAt: Date.now(),
    ...overrides,
  }
}

describe('exportBundle CSV & Archive ZIP', () => {
  it('generates UTF-8 BOM CSV with totals and safe long invoice number formatting', () => {
    const items = [
      makeSampleItem(),
      makeSampleItem({
        id: 'inv_2',
        name: 'train.png',
        format: 'image',
        sourceType: 'url',
        contentHash: 'hash_def',
        metadata: {
          invoiceNumber: 'E20261219G180406F',
          invoiceCode: '',
          issueDate: '2026-12-19',
          amount: 101.5,
          sellerName: '铁路局',
          buyerName: '',
          category: 'train_ticket',
          rawTextSnippet: '',
        },
      }),
    ]

    const bytes = buildReimbursementCsv(items, { department: '研发部', applicant: '张明' })
    // 校验 UTF-8 BOM，确保 Windows Excel 双击不乱码
    expect(bytes[0]).toBe(0xef)
    expect(bytes[1]).toBe(0xbb)
    expect(bytes[2]).toBe(0xbf)

    const text = new TextDecoder('utf-8').decode(bytes.slice(3))
    expect(text).toContain('序号,票据类型,发票号码')
    expect(text).toContain('\t26312000000192837461')
    expect(text).toContain('1000.00')
    expect(text).toContain('部门：研发部')
    expect(text).toContain('票印通 v1.1.2')
  })

  it('sanitizes illegal characters and avoids duplicate archive filenames', () => {
    const used = new Set<string>()
    const a = makeSampleItem()
    const name1 = buildArchiveFileName(a, 0, used)
    const name2 = buildArchiveFileName(a, 1, used)

    expect(name1).not.toMatch(/[\\/:*?"<>|]/)
    expect(name1).toContain('2026-12-18_')
    expect(name1).toContain('898.50元')
    expect(name1.endsWith('.pdf')).toBe(true)
    expect(name2).toBe(name1.replace(/\.pdf$/, '_2.pdf'))
  })

  it('builds archive ZIP containing renamed originals and reimbursement CSV', async () => {
    const items = [makeSampleItem()]
    const { zipBytes, archivedCount, renamedFiles } = await buildArchiveZipBytes(items)
    expect(archivedCount).toBe(1)
    expect(renamedFiles).toHaveLength(1)

    const zip = await JSZip.loadAsync(zipBytes)
    expect(zip.file(renamedFiles[0])).not.toBeNull()
    expect(zip.file('报销明细汇总表.csv')).not.toBeNull()
  })
})

describe('resolveEffectiveCropBox per-invoice trimMode', () => {
  it('honors none, custom and auto modes properly', () => {
    const base = makeSampleItem()
    // auto + global autoTrim true -> autoCropBox
    expect(resolveEffectiveCropBox(base, { autoTrim: true })).toEqual(base.autoCropBox)
    // auto + global autoTrim false -> full frame
    expect(resolveEffectiveCropBox(base, { autoTrim: false })).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    // per-item none -> always full frame
    expect(resolveEffectiveCropBox({ ...base, trimMode: 'none' }, { autoTrim: true })).toEqual({
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    })
    // per-item custom -> clamped customCropBox even when global autoTrim is false
    const custom = { x: 0.05, y: 0.08, w: 0.7, h: 0.65 }
    expect(
      resolveEffectiveCropBox({ ...base, trimMode: 'custom', customCropBox: custom }, { autoTrim: false }),
    ).toEqual(custom)
  })
})
