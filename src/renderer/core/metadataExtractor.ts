import type { InvoiceCategory, InvoiceItem, InvoiceMetadata } from '@shared/types'

/**
 * 从任意粘贴文本（微信聊天记录、邮件正文、多行文本）中提取直链 URL 并去重
 */
export function extractUrlsFromText(input: string): string[] {
  if (!input) return []
  const matches = input.match(/https?:\/\/[^\s<>"'`\u4e00-\u9fa5，。！？；：（）【】《》、]+/gi) || []
  const seen = new Set<string>()
  const result: string[] = []
  for (let raw of matches) {
    // 去掉 URL 末尾常见粘连标点
    raw = raw.replace(/[),.;:!?\]}]+$/g, '').trim()
    if (!raw) continue
    if (!seen.has(raw)) {
      seen.add(raw)
      result.push(raw)
    }
  }
  return result
}

function normalizeDate(raw: string): string {
  const cn = raw.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?/)
  if (cn) {
    return `${cn[1]}-${cn[2].padStart(2, '0')}-${cn[3].padStart(2, '0')}`
  }
  const sep = raw.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (sep) {
    return `${sep[1]}-${sep[2].padStart(2, '0')}-${sep[3].padStart(2, '0')}`
  }
  const compact = raw.match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/)
  if (compact) {
    return `${compact[1]}-${compact[2]}-${compact[3]}`
  }
  return ''
}

function parseAmountNumber(raw: string): number | null {
  const cleaned = raw.replace(/[,，\s]/g, '')
  const value = Number.parseFloat(cleaned)
  if (!Number.isFinite(value) || value <= 0 || value > 100_000_000) {
    return null
  }
  return Math.round(value * 100) / 100
}

function detectCategory(text: string, invoiceNumber: string, isImageOnly: boolean): InvoiceCategory {
  if (/铁路电子客票|火车票|动车|高铁|二等座|一等座|商务座|检票口|站\s*开/.test(text)) {
    return 'train_ticket'
  }
  if (/航空运输电子客票行程单|电子客票号码|承运人|航班号/.test(text)) {
    return 'flight_itinerary'
  }
  if (/电子发票\s*[（(]\s*(普通发票|增值税专用发票)\s*[）)]/.test(text) || /^\d{20}$/.test(invoiceNumber)) {
    return 'vat_digital'
  }
  if (/增值税电子(普通|专用)发票|增值税(普通|专用)发票|国家税务总局/.test(text)) {
    return 'vat_electronic'
  }
  if (isImageOnly) {
    return 'quota_or_image'
  }
  return 'unknown'
}

export function getCategoryLabel(category: InvoiceCategory): string {
  switch (category) {
    case 'vat_digital':
      return '数电票'
    case 'vat_electronic':
      return '增值税电子发票'
    case 'train_ticket':
      return '火车票'
    case 'flight_itinerary':
      return '航空行程单'
    case 'quota_or_image':
      return '图片票据'
    default:
      return '电子票据'
  }
}

/**
 * 从提取的文本 + 可选自定义键值（OFD CustomDatas）+ 文件名解析结构化发票元数据
 */
export function extractInvoiceMetadata(
  rawText: string,
  fileName: string,
  options?: {
    customData?: Record<string, string>
    isImageOnly?: boolean
  },
): InvoiceMetadata {
  const custom = options?.customData ?? {}
  const normalizedText = rawText.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ')
  const compactText = normalizedText.replace(/\s+/g, ' ')

  // 1. 发票号码（优先 CustomDatas，其次正文标签，最后 20 位全电号码或文件名）
  let invoiceNumber =
    custom['发票号码'] ||
    custom['InvoiceNo'] ||
    custom['fphm'] ||
    ''

  if (!invoiceNumber) {
    const numberLabelMatch = compactText.match(/发\s*票\s*号\s*码\s*[：:№]?\s*([0-9]{8,20})/)
    if (numberLabelMatch?.[1]) {
      invoiceNumber = numberLabelMatch[1]
    }
  }
  if (!invoiceNumber) {
    const ticketNoMatch = compactText.match(/电子客票号\s*[：:]?\s*([A-Z0-9]{10,24})/i)
    if (ticketNoMatch?.[1]) {
      invoiceNumber = ticketNoMatch[1]
    }
  }
  if (!invoiceNumber) {
    // 20 位全电发票号码特征（以 2 开头年份两位 + 地区两位）
    const digital20 = compactText.match(/\b(2[0-9]\d{18})\b/)
    if (digital20?.[1]) {
      invoiceNumber = digital20[1]
    }
  }
  if (!invoiceNumber) {
    const fileMatch = fileName.match(/(?:^|[^0-9])(\d{20}|\d{8})(?:[^0-9]|$)/)
    if (fileMatch?.[1]) {
      invoiceNumber = fileMatch[1]
    }
  }

  // 2. 发票代码
  let invoiceCode = custom['发票代码'] || custom['InvoiceCode'] || custom['fpdm'] || ''
  if (!invoiceCode) {
    const codeMatch = compactText.match(/发\s*票\s*代\s*码\s*[：:]?\s*(\d{10,12})/)
    if (codeMatch?.[1]) {
      invoiceCode = codeMatch[1]
    }
  }

  // 3. 开票日期
  let issueDate = normalizeDate(
    custom['开票日期'] || custom['IssueDate'] || custom['kprq'] || '',
  )
  if (!issueDate) {
    const dateLabel = compactText.match(
      /(?:开\s*票\s*日\s*期|乘\s*车\s*日\s*期|填\s*开\s*日\s*期)\s*[：:]?\s*(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})/,
    )
    if (dateLabel?.[1]) {
      issueDate = normalizeDate(dateLabel[1])
    }
  }
  if (!issueDate) {
    const anyCnDate = compactText.match(/(20\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)/)
    if (anyCnDate?.[1]) {
      issueDate = normalizeDate(anyCnDate[1])
    }
  }

  // 4. 价税合计金额（优先 CustomDatas -> 价税合计/小写 -> 票价/合计 -> 最大 ¥ 金额）
  let amount: number | null = null
  const customAmountRaw =
    custom['价税合计'] ||
    custom['合计金额'] ||
    custom['TotalAmount'] ||
    custom['jshj'] ||
    ''
  if (customAmountRaw) {
    amount = parseAmountNumber(customAmountRaw.replace(/[¥￥元]/g, ''))
  }

  if (amount === null) {
    const totalPatterns = [
      /(?:价\s*税\s*合\s*计[\s\S]{0,40}?小\s*写|（\s*小\s*写\s*）|\(\s*小\s*写\s*\))\s*[：:]?\s*[¥￥]?\s*([0-9][0-9,]*\.\d{2})/,
      /价\s*税\s*合\s*计\s*[：:]?\s*[¥￥]\s*([0-9][0-9,]*\.\d{2})/,
      /(?:票\s*价|实\s*付\s*金\s*额|合\s*计\s*金\s*额|总\s*计)\s*[：:]?\s*[¥￥]?\s*([0-9][0-9,]*\.\d{1,2})\s*元?/,
    ]
    for (const pattern of totalPatterns) {
      const m = compactText.match(pattern)
      if (m?.[1]) {
        const parsed = parseAmountNumber(m[1])
        if (parsed !== null) {
          amount = parsed
          break
        }
      }
    }
  }

  if (amount === null) {
    // 兜底：匹配所有带 ¥/￥ 符号的金额，价税合计通常是整张发票中最大的带币种符号金额
    const currencyMatches = Array.from(compactText.matchAll(/[¥￥]\s*([0-9][0-9,]*\.\d{2})/g))
    const candidates = currencyMatches
      .map((m) => parseAmountNumber(m[1]))
      .filter((v): v is number => v !== null)
    if (candidates.length > 0) {
      amount = Math.max(...candidates)
    }
  }

  // 5. 销售方与购买方
  let sellerName = custom['销方名称'] || custom['销售方名称'] || custom['SellerName'] || ''
  let buyerName = custom['购方名称'] || custom['购买方名称'] || custom['BuyerName'] || ''

  if (!sellerName || !buyerName) {
    const nameMatches = Array.from(
      normalizedText.matchAll(/名\s*称\s*[：:]\s*([^\n\r：:]{2,48})/g),
    ).map((m) => m[1].trim().replace(/\s+统一社会信用代码.*$/, '').replace(/\s+纳税人识别号.*$/, '').trim())

    if (!buyerName && nameMatches.length >= 1) {
      buyerName = nameMatches[0]
    }
    if (!sellerName && nameMatches.length >= 2) {
      sellerName = nameMatches[1]
    }
  }

  if (!sellerName) {
    const sellerExplicit = compactText.match(/销\s*售\s*方[^\n]{0,20}?名\s*称\s*[：:]\s*([^\s：:]{2,48})/)
    if (sellerExplicit?.[1]) {
      sellerName = sellerExplicit[1].trim()
    }
  }

  const category = detectCategory(compactText, invoiceNumber, Boolean(options?.isImageOnly))

  return {
    invoiceNumber,
    invoiceCode,
    issueDate,
    amount,
    sellerName,
    buyerName,
    category,
    rawTextSnippet: compactText.slice(0, 260),
  }
}

/**
 * 双重查重：优先按内容哈希判定完全重复，其次按识别出的发票号码判定同号重复
 */
export function applyDuplicateDetection(items: InvoiceItem[]): void {
  const firstByHash = new Map<string, string>()
  const firstByNumber = new Map<string, string>()

  for (const item of items) {
    item.duplicateStatus = 'none'
    item.duplicateOfId = undefined

    if (item.contentHash) {
      const existing = firstByHash.get(item.contentHash)
      if (existing) {
        item.duplicateStatus = 'exact_hash'
        item.duplicateOfId = existing
        continue
      }
      firstByHash.set(item.contentHash, item.id)
    }

    const num = item.metadata.invoiceNumber.trim()
    if (num && num.length >= 8) {
      const existingByNum = firstByNumber.get(num)
      if (existingByNum) {
        item.duplicateStatus = 'same_invoice_number'
        item.duplicateOfId = existingByNum
        continue
      }
      firstByNumber.set(num, item.id)
    }
  }
}
