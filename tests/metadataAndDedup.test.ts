import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { InvoiceItem } from '@shared/types'
import {
  applyDuplicateDetection,
  extractInvoiceMetadata,
  extractUrlsFromText,
} from '@/core/metadataExtractor'
import { extractOfdMetadataAndText } from '@/core/ofdRenderer'

describe('metadataExtractor & URL extraction', () => {
  it('extracts and deduplicates URLs from messy WeChat/email text', () => {
    const text = `
      报销发票如下：
      1）住宿发票 https://inv.example.com/files/a1.pdf，请查收！
      2）餐饮发票(https://inv.example.com/files/b2.ofd)；
      重复发一次：https://inv.example.com/files/a1.pdf
    `
    expect(extractUrlsFromText(text)).toEqual([
      'https://inv.example.com/files/a1.pdf',
      'https://inv.example.com/files/b2.ofd',
    ])
  })

  it('extracts structured fields from digital VAT invoice text', () => {
    const text = `
      电子发票（普通发票）
      发票号码：26312000000192837461
      开票日期：2026年12月18日
      购买方 名称：星辰创新科技有限公司 统一社会信用代码：91310115MA1K88DEMO
      销售方 名称：上海蓝鲸酒店管理有限公司 统一社会信用代码：91310101MA0199DEMO
      合计 ¥847.17 ¥50.83
      价税合计（大写）捌佰玖拾捌元整 （小写）¥898.00
    `
    const meta = extractInvoiceMetadata(text, 'hotel.pdf')
    expect(meta.category).toBe('vat_digital')
    expect(meta.invoiceNumber).toBe('26312000000192837461')
    expect(meta.issueDate).toBe('2026-12-18')
    expect(meta.amount).toBe(898)
    expect(meta.buyerName).toBe('星辰创新科技有限公司')
    expect(meta.sellerName).toBe('上海蓝鲸酒店管理有限公司')
  })

  it('extracts train ticket fields properly', () => {
    const text = '铁路电子客票 电子客票号：E20261219G180406F 乘车日期：2026-12-19 上海虹桥站 二等座 票价：￥663.00元'
    const meta = extractInvoiceMetadata(text, 'train.pdf')
    expect(meta.category).toBe('train_ticket')
    expect(meta.invoiceNumber).toBe('E20261219G180406F')
    expect(meta.issueDate).toBe('2026-12-19')
    expect(meta.amount).toBe(663)
  })

  it('detects both exact hash duplicates and cross-source same invoice number duplicates', () => {
    const makeItem = (id: string, hash: string, invoiceNumber: string): InvoiceItem => ({
      id,
      name: `${id}.pdf`,
      sourceType: 'local',
      format: 'pdf',
      pageIndex: 0,
      pageCount: 1,
      rawBytes: new Uint8Array([1, 2, 3]),
      contentHash: hash,
      previewDataUrl: '',
      thumbDataUrl: '',
      pixelWidth: 1000,
      pixelHeight: 600,
      autoCropBox: { x: 0, y: 0, w: 1, h: 1 },
      trimMode: 'auto',
      rotation: 0,
      selected: true,
      metadata: {
        invoiceNumber,
        invoiceCode: '',
        issueDate: '2026-12-20',
        amount: 100,
        sellerName: '',
        buyerName: '',
        category: 'vat_digital',
        rawTextSnippet: '',
      },
      duplicateStatus: 'none',
      importedAt: Date.now(),
    })

    const list = [
      makeItem('a', 'hash_1', '26312000000100000001'),
      makeItem('b', 'hash_1', '26312000000100000001'), // 完全重复
      makeItem('c', 'hash_2', '26312000000100000001'), // 不同格式/来源但同发票号
      makeItem('d', 'hash_3', '26312000000100000002'), // 正常
    ]

    applyDuplicateDetection(list)
    expect(list[0].duplicateStatus).toBe('none')
    expect(list[1].duplicateStatus).toBe('exact_hash')
    expect(list[1].duplicateOfId).toBe('a')
    expect(list[2].duplicateStatus).toBe('same_invoice_number')
    expect(list[2].duplicateOfId).toBe('a')
    expect(list[3].duplicateStatus).toBe('none')
  })

  it('extracts CustomDatas and TextCode from standard OFD zip bytes', async () => {
    const zip = new JSZip()
    zip.file(
      'OFD.xml',
      `<ofd:OFD xmlns:ofd="http://www.ofdspec.org/2016">
        <ofd:DocBody>
          <ofd:DocInfo>
            <ofd:CustomDatas>
              <ofd:CustomData Name="发票号码">26312000000188429015</ofd:CustomData>
              <ofd:CustomData Name="价税合计">1280.00</ofd:CustomData>
            </ofd:CustomDatas>
          </ofd:DocInfo>
          <ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot>
        </ofd:DocBody>
      </ofd:OFD>`,
    )
    zip.file(
      'Doc_0/Document.xml',
      `<ofd:Document xmlns:ofd="http://www.ofdspec.org/2016">
        <ofd:Pages><ofd:Page ID="1" BaseLoc="Pages/Page_0/Content.xml" /></ofd:Pages>
      </ofd:Document>`,
    )
    zip.file(
      'Doc_0/Pages/Page_0/Content.xml',
      `<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016">
        <ofd:Content><ofd:Layer ID="1"><ofd:TextObject ID="2">
          <ofd:TextCode X="0" Y="5">电子发票（普通发票）</ofd:TextCode>
          <ofd:TextCode X="0" Y="12">开票日期：2026年12月22日</ofd:TextCode>
        </ofd:TextObject></ofd:Layer></ofd:Content>
      </ofd:Page>`,
    )

    const bytes = await zip.generateAsync({ type: 'uint8array' })
    const res = await extractOfdMetadataAndText(bytes)
    expect(res.isOfd).toBe(true)
    expect(res.customData['发票号码']).toBe('26312000000188429015')
    expect(res.customData['价税合计']).toBe('1280.00')
    expect(res.pageTexts[0]).toContain('电子发票（普通发票）')

    const meta = extractInvoiceMetadata(res.pageTexts.join(' '), 'demo.ofd', {
      customData: res.customData,
    })
    expect(meta.invoiceNumber).toBe('26312000000188429015')
    expect(meta.amount).toBe(1280)
    expect(meta.issueDate).toBe('2026-12-22')
  })
})
