import JSZip from 'jszip'
import type { InvoiceItem } from '@shared/types'
import { APP_PRODUCT_NAME, APP_VERSION } from '@shared/version'
import { getCategoryLabel } from './metadataExtractor'

function csvEscape(value: string): string {
  const needsQuote = /[",\r\n]/.test(value)
  const escaped = value.replace(/"/g, '""')
  return needsQuote ? `"${escaped}"` : escaped
}

/**
 * 清洗文件名中的 Windows/macOS 非法字符与多余空格
 */
export function sanitizeArchiveSegment(raw: string, maxLen = 28): string {
  return raw
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .replace(/[. ]+$/, '')
}

function getFileExtForInvoice(item: InvoiceItem): string {
  const match = item.name.match(/\.(pdf|ofd|png|jpe?g|webp)$/i)
  if (match) return `.${match[1].toLowerCase()}`
  if (item.format === 'pdf') return '.pdf'
  if (item.format === 'ofd') return '.ofd'
  return '.png'
}

/**
 * 生成规范归档文件名：日期_销售方_金额元_票号.ext
 */
export function buildArchiveFileName(item: InvoiceItem, index: number, usedNames: Set<string>): string {
  const parts: string[] = []
  if (item.metadata.issueDate) {
    parts.push(sanitizeArchiveSegment(item.metadata.issueDate, 16))
  }
  const seller = sanitizeArchiveSegment(item.metadata.sellerName, 24)
  if (seller) {
    parts.push(seller)
  } else {
    const baseStem = sanitizeArchiveSegment(item.name.replace(/\.[^.]+$/, ''), 24)
    parts.push(baseStem || `发票_${index + 1}`)
  }
  if (item.metadata.amount !== null) {
    parts.push(`${item.metadata.amount.toFixed(2)}元`)
  }
  if (item.metadata.invoiceNumber) {
    const num = sanitizeArchiveSegment(item.metadata.invoiceNumber, 24)
    if (num) parts.push(num.slice(-10))
  }

  const ext = getFileExtForInvoice(item)
  const baseName = parts.join('_') || `发票_${index + 1}`
  let candidate = `${baseName}${ext}`
  let suffix = 2
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${baseName}_${suffix++}${ext}`
  }
  usedNames.add(candidate.toLowerCase())
  return candidate
}

/**
 * 生成带 UTF-8 BOM 的 Excel / WPS 零乱码报销明细表 CSV
 */
export function buildReimbursementCsv(
  items: InvoiceItem[],
  meta?: {
    title?: string
    department?: string
    applicant?: string
    remark?: string
  },
): Uint8Array {
  const headers = [
    '序号',
    '票据类型',
    '发票号码',
    '开票日期',
    '销售方名称',
    '购买方名称',
    '价税合计(元)',
    '导入来源',
    '文件格式',
    '查重状态',
    '原始文件名',
  ]

  const rows: string[][] = [headers]
  let totalAmount = 0

  items.forEach((item, idx) => {
    const amountVal = item.metadata.amount
    if (amountVal !== null) totalAmount += amountVal

    const dupLabel =
      item.duplicateStatus === 'exact_hash'
        ? '文件完全重复'
        : item.duplicateStatus === 'same_invoice_number'
          ? '发票号码重复'
          : '正常'

    rows.push([
      String(idx + 1),
      getCategoryLabel(item.metadata.category),
      // 长数字票号前加制表符防 Excel 科学计数法截断
      item.metadata.invoiceNumber ? `\t${item.metadata.invoiceNumber}` : '',
      item.metadata.issueDate || '',
      item.metadata.sellerName || '',
      item.metadata.buyerName || '',
      amountVal !== null ? amountVal.toFixed(2) : '',
      item.sourceType === 'url' ? '链接导入' : '本地导入',
      item.format.toUpperCase(),
      dupLabel,
      item.name,
    ])
  })

  rows.push([
    '合计',
    `共 ${items.length} 张`,
    '',
    '',
    meta?.department ? `部门：${meta.department}` : '',
    meta?.applicant ? `报销人：${meta.applicant}` : '',
    totalAmount.toFixed(2),
    '',
    '',
    meta?.remark || '',
    `由 ${APP_PRODUCT_NAME} v${APP_VERSION} 导出`,
  ])

  const csvBody = rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')
  const bom = new Uint8Array([0xef, 0xbb, 0xbf])
  const encoded = new TextEncoder().encode(csvBody)
  const out = new Uint8Array(bom.length + encoded.length)
  out.set(bom, 0)
  out.set(encoded, bom.length)
  return out
}

/**
 * 将已选发票原件按规范命名打包为归档 ZIP，并自动随包附带一份「报销明细汇总表.csv」
 */
export async function buildArchiveZipBytes(
  items: InvoiceItem[],
  meta?: {
    title?: string
    department?: string
    applicant?: string
    remark?: string
  },
): Promise<{ zipBytes: Uint8Array; archivedCount: number; renamedFiles: string[] }> {
  const zip = new JSZip()
  const usedNames = new Set<string>()
  const addedOriginalHashes = new Set<string>()
  const renamedFiles: string[] = []

  items.forEach((item, idx) => {
    // 多页 PDF 共享同一份原始 rawBytes，按原始文件哈希去重避免同一 PDF 原件在 ZIP 中存两遍
    const baseHash = item.contentHash.replace(/_p\d+$/, '')
    if (item.pageCount > 1 && addedOriginalHashes.has(baseHash)) {
      return
    }
    addedOriginalHashes.add(baseHash)

    const archiveName = buildArchiveFileName(item, idx, usedNames)
    zip.file(archiveName, item.rawBytes)
    renamedFiles.push(archiveName)
  })

  // 附带 Excel 兼容明细清单
  const csvBytes = buildReimbursementCsv(items, meta)
  zip.file('报销明细汇总表.csv', csvBytes)

  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  })

  return {
    zipBytes,
    archivedCount: renamedFiles.length,
    renamedFiles,
  }
}
