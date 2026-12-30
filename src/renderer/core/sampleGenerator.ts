import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import type { InvoiceItem } from '@shared/types'
import { parseInvoiceFile } from './invoiceParser'

/**
 * 动态绘制仿真数电发票画布，并导出为带真实文字层的 OFD / PNG / PDF 示例数据，
 * 供用户在首次打开软件时一键加载体验「本地 + 链接 + OFD + 火车票混排」效果。
 */
function renderMockInvoiceCanvas(opts: {
  title: string
  subtitle: string
  invoiceNumber: string
  issueDate: string
  buyer: string
  seller: string
  itemName: string
  amount: string
  tax: string
  total: string
  totalUpper: string
  kind: 'vat' | 'train'
}): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  if (opts.kind === 'train') {
    // 带四周大白边以演示智能去白边效果
    canvas.width = 1280
    canvas.height = 880
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // 蓝底高铁报销凭证卡片
    const x = 140
    const y = 130
    const w = 1000
    const h = 620
    const grad = ctx.createLinearGradient(x, y, x, y + h)
    grad.addColorStop(0, '#dff0fa')
    grad.addColorStop(0.5, '#f2f9fd')
    grad.addColorStop(1, '#d9ecf8')
    ctx.fillStyle = grad
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = '#6da4c9'
    ctx.lineWidth = 3
    ctx.strokeRect(x, y, w, h)

    ctx.fillStyle = '#b91c1c'
    ctx.font = '700 28px "Microsoft YaHei", sans-serif'
    ctx.fillText(`电子客票号：${opts.invoiceNumber}`, x + 36, y + 60)

    ctx.fillStyle = '#1e3a5f'
    ctx.font = '700 48px "Microsoft YaHei", sans-serif'
    ctx.fillText('上海虹桥站  ——G18次——▶  北京南站', x + 52, y + 170)

    ctx.fillStyle = '#0f172a'
    ctx.font = '600 32px "Microsoft YaHei", sans-serif'
    ctx.fillText(`${opts.issueDate} 09:00 开      04车 06F号      二等座`, x + 52, y + 255)

    ctx.fillStyle = '#c84b31'
    ctx.font = '700 44px "Microsoft YaHei", sans-serif'
    ctx.fillText(`票价：￥${opts.total} 元`, x + 52, y + 350)

    ctx.fillStyle = '#334155'
    ctx.font = '400 26px "Microsoft YaHei", sans-serif'
    ctx.fillText(`购方：${opts.buyer}`, x + 52, y + 435)
    ctx.fillText(`铁路电子客票 · 仅供演示排版（${opts.seller}）`, x + 52, y + 485)

    // 底部防伪条
    ctx.fillStyle = '#2563eb'
    ctx.fillRect(x, y + h - 54, w, 54)
    ctx.fillStyle = '#ffffff'
    ctx.font = '600 24px "Microsoft YaHei", sans-serif'
    ctx.fillText('中国国家铁路集团有限公司 · 铁路电子客票报销凭证', x + 36, y + h - 18)
    return canvas
  }

  // 标准增值税电子发票（带额外上下左右白边，模拟实际税务 PDF 边距，演示智能去白边）
  canvas.width = 1600
  canvas.height = 1140
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const left = 130
  const top = 120
  const w = 1340
  const h = 880

  // 发票红棕色主标题
  ctx.fillStyle = '#9e3223'
  ctx.font = '700 42px "SimSun", "Microsoft YaHei", serif'
  ctx.textAlign = 'center'
  ctx.fillText(opts.title, left + w / 2, top + 64)

  ctx.strokeStyle = '#9e3223'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(left + w / 2 - 260, top + 82)
  ctx.lineTo(left + w / 2 + 260, top + 82)
  ctx.moveTo(left + w / 2 - 260, top + 90)
  ctx.lineTo(left + w / 2 + 260, top + 90)
  ctx.stroke()

  // 监制章椭圆
  ctx.save()
  ctx.strokeStyle = 'rgba(200, 48, 36, 0.72)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.ellipse(left + w / 2, top + 58, 92, 46, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  // 右上角票号日期
  ctx.textAlign = 'left'
  ctx.fillStyle = '#1e293b'
  ctx.font = '400 24px "Microsoft YaHei", sans-serif'
  ctx.fillText(`发票号码：${opts.invoiceNumber}`, left + w - 455, top + 46)
  ctx.fillText(`开票日期：${opts.issueDate}`, left + w - 455, top + 86)

  // 左上角副标
  ctx.fillStyle = '#64748b'
  ctx.font = '400 22px "Microsoft YaHei", sans-serif'
  ctx.fillText(opts.subtitle, left + 12, top + 86)

  // 表格主框
  const tableTop = top + 122
  const tableH = 660
  ctx.strokeStyle = '#9e3223'
  ctx.lineWidth = 2.5
  ctx.strokeRect(left, tableTop, w, tableH)

  // 购销方栏
  ctx.beginPath()
  ctx.moveTo(left, tableTop + 145)
  ctx.lineTo(left + w, tableTop + 145)
  ctx.moveTo(left + w / 2, tableTop)
  ctx.lineTo(left + w / 2, tableTop + 145)
  // 项目表头线
  ctx.moveTo(left, tableTop + 210)
  ctx.lineTo(left + w, tableTop + 210)
  // 合计行线
  ctx.moveTo(left, tableTop + 440)
  ctx.lineTo(left + w, tableTop + 440)
  // 价税合计行线
  ctx.moveTo(left, tableTop + 525)
  ctx.lineTo(left + w, tableTop + 525)
  ctx.stroke()

  ctx.fillStyle = '#9e3223'
  ctx.font = '600 23px "Microsoft YaHei", sans-serif'
  ctx.fillText('购买方信息', left + 18, tableTop + 42)
  ctx.fillText('销售方信息', left + w / 2 + 18, tableTop + 42)

  ctx.fillStyle = '#0f172a'
  ctx.font = '400 24px "Microsoft YaHei", sans-serif'
  ctx.fillText(`名称：${opts.buyer}`, left + 18, tableTop + 86)
  ctx.fillText('统一社会信用代码：91310115MA1K88DEMO', left + 18, tableTop + 122)

  ctx.fillText(`名称：${opts.seller}`, left + w / 2 + 18, tableTop + 86)
  ctx.fillText('统一社会信用代码：91110108MA0199DEMO', left + w / 2 + 18, tableTop + 122)

  // 明细表头
  ctx.fillStyle = '#9e3223'
  ctx.font = '600 22px "Microsoft YaHei", sans-serif'
  ctx.fillText('项目名称', left + 26, tableTop + 186)
  ctx.fillText('规格型号', left + 470, tableTop + 186)
  ctx.fillText('数量', left + 680, tableTop + 186)
  ctx.fillText('金额', left + 850, tableTop + 186)
  ctx.fillText('税率', left + 1045, tableTop + 186)
  ctx.fillText('税额', left + 1175, tableTop + 186)

  // 明细内容
  ctx.fillStyle = '#0f172a'
  ctx.font = '400 24px "Microsoft YaHei", sans-serif'
  ctx.fillText(opts.itemName, left + 26, tableTop + 262)
  ctx.fillText('标准服务', left + 470, tableTop + 262)
  ctx.fillText('1', left + 695, tableTop + 262)
  ctx.fillText(opts.amount, left + 850, tableTop + 262)
  ctx.fillText('6%', left + 1052, tableTop + 262)
  ctx.fillText(opts.tax, left + 1175, tableTop + 262)

  // 合计与价税合计
  ctx.fillStyle = '#9e3223'
  ctx.font = '600 24px "Microsoft YaHei", sans-serif'
  ctx.fillText('合  计', left + 26, tableTop + 492)
  ctx.fillText('价税合计（大写）', left + 26, tableTop + 576)

  ctx.fillStyle = '#0f172a'
  ctx.font = '600 26px "Microsoft YaHei", sans-serif'
  ctx.fillText(`¥ ${opts.amount}`, left + 845, tableTop + 492)
  ctx.fillText(`¥ ${opts.tax}`, left + 1170, tableTop + 492)
  ctx.fillText(`ⓧ ${opts.totalUpper}`, left + 270, tableTop + 576)

  ctx.fillStyle = '#9e3223'
  ctx.font = '600 24px "Microsoft YaHei", sans-serif'
  ctx.fillText('（小写）', left + 885, tableTop + 576)
  ctx.fillStyle = '#c84b31'
  ctx.font = '700 32px "Microsoft YaHei", sans-serif'
  ctx.fillText(`¥ ${opts.total}`, left + 1005, tableTop + 578)

  // 备注
  ctx.fillStyle = '#475569'
  ctx.font = '400 21px "Microsoft YaHei", sans-serif'
  ctx.fillText('备注：票印通内置示例票据 · 仅用于快速预览拼版美化与打印导出效果', left + 26, tableTop + 634)

  // 开票人
  ctx.fillStyle = '#334155'
  ctx.font = '400 23px "Microsoft YaHei", sans-serif'
  ctx.fillText('开票人：张敏', left + 26, tableTop + tableH + 46)

  return canvas
}

/**
 * 构造一个符合 GB/T 33190 规范的微型真实 OFD 数电票压缩包（带矢量框线 + 文字 + CustomDatas）
 */
async function buildSampleOfdBytes(): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file(
    'OFD.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<ofd:OFD xmlns:ofd="http://www.ofdspec.org/2016" DocType="OFD" Version="1.1">
  <ofd:DocBody>
    <ofd:DocInfo>
      <ofd:DocID>piaoprint-demo-ofd-001</ofd:DocID>
      <ofd:CustomDatas>
        <ofd:CustomData Name="发票号码">26312000000188429015</ofd:CustomData>
        <ofd:CustomData Name="开票日期">2026-12-22</ofd:CustomData>
        <ofd:CustomData Name="价税合计">1280.00</ofd:CustomData>
        <ofd:CustomData Name="销方名称">杭州云帆数字科技有限公司</ofd:CustomData>
        <ofd:CustomData Name="购方名称">星辰创新科技有限公司</ofd:CustomData>
      </ofd:CustomDatas>
    </ofd:DocInfo>
    <ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot>
  </ofd:DocBody>
</ofd:OFD>`,
  )

  zip.file(
    'Doc_0/Document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Document xmlns:ofd="http://www.ofdspec.org/2016">
  <ofd:CommonData>
    <ofd:PageArea><ofd:PhysicalBox>0 0 210 140</ofd:PhysicalBox></ofd:PageArea>
    <ofd:PublicRes>PublicRes.xml</ofd:PublicRes>
  </ofd:CommonData>
  <ofd:Pages>
    <ofd:Page ID="1" BaseLoc="Pages/Page_0/Content.xml" />
  </ofd:Pages>
</ofd:Document>`,
  )

  zip.file(
    'Doc_0/PublicRes.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Res xmlns:ofd="http://www.ofdspec.org/2016" BaseLoc="Res">
  <ofd:Fonts>
    <ofd:Font ID="1" FontName="SimSun" FamilyName="SimSun" />
    <ofd:Font ID="2" FontName="SimHei" FamilyName="Microsoft YaHei" />
  </ofd:Fonts>
</ofd:Res>`,
  )

  zip.file(
    'Doc_0/Pages/Page_0/Content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016">
  <ofd:Area><ofd:PhysicalBox>0 0 210 140</ofd:PhysicalBox></ofd:Area>
  <ofd:Content>
    <ofd:Layer ID="10">
      <ofd:PathObject ID="11" Boundary="14 28 182 96" LineWidth="0.45" Stroke="true">
        <ofd:StrokeColor Value="158 50 35" />
        <ofd:AbbreviatedData>M 0 0 L 182 0 L 182 96 L 0 96 C M 0 22 L 182 22 M 91 0 L 91 22 M 0 32 L 182 32 M 0 64 L 182 64 M 0 78 L 182 78</ofd:AbbreviatedData>
      </ofd:PathObject>
      <ofd:PathObject ID="12" Boundary="68 20 74 2" LineWidth="0.45" Stroke="true">
        <ofd:StrokeColor Value="158 50 35" />
        <ofd:AbbreviatedData>M 0 0 L 74 0 M 0 1.4 L 74 1.4</ofd:AbbreviatedData>
      </ofd:PathObject>
      <ofd:TextObject ID="20" Boundary="54 8 102 12" Font="2" Size="6.2" Weight="700">
        <ofd:FillColor Value="158 50 35" />
        <ofd:TextCode X="14" Y="9">电子发票（普通发票）</ofd:TextCode>
      </ofd:TextObject>
      <ofd:TextObject ID="21" Boundary="140 8 60 16" Font="1" Size="3.1">
        <ofd:FillColor Value="30 41 59" />
        <ofd:TextCode X="0" Y="5">发票号码：26312000000188429015</ofd:TextCode>
        <ofd:TextCode X="0" Y="11">开票日期：2026年12月22日</ofd:TextCode>
      </ofd:TextObject>
      <ofd:TextObject ID="22" Boundary="16 30 88 20" Font="1" Size="3.2">
        <ofd:FillColor Value="15 23 42" />
        <ofd:TextCode X="2" Y="6">购买方名称：星辰创新科技有限公司</ofd:TextCode>
        <ofd:TextCode X="2" Y="14">税号：91310115MA1K88DEMO</ofd:TextCode>
      </ofd:TextObject>
      <ofd:TextObject ID="23" Boundary="107 30 88 20" Font="1" Size="3.2">
        <ofd:FillColor Value="15 23 42" />
        <ofd:TextCode X="2" Y="6">销售方名称：杭州云帆数字科技有限公司</ofd:TextCode>
        <ofd:TextCode X="2" Y="14">税号：91330106MA2K66DEMO</ofd:TextCode>
      </ofd:TextObject>
      <ofd:TextObject ID="24" Boundary="16 52 178 40" Font="1" Size="3.1">
        <ofd:FillColor Value="15 23 42" />
        <ofd:TextCode X="2" Y="5">项目名称：*信息技术服务*云服务器托管及技术支持费</ofd:TextCode>
        <ofd:TextCode X="2" Y="16">金额：¥1207.55    税率：6%    税额：¥72.45</ofd:TextCode>
      </ofd:TextObject>
      <ofd:TextObject ID="25" Boundary="16 94 178 14" Font="2" Size="3.8" Weight="700">
        <ofd:FillColor Value="200 75 49" />
        <ofd:TextCode X="2" Y="8">价税合计（大写）：壹仟贰佰捌拾元整    （小写）¥1280.00</ofd:TextCode>
      </ofd:TextObject>
      <ofd:TextObject ID="26" Boundary="16 110 178 12" Font="1" Size="2.9">
        <ofd:FillColor Value="71 85 105" />
        <ofd:TextCode X="2" Y="7">备注：OFD 数电票原生矢量解析示例（票印通）</ofd:TextCode>
      </ofd:TextObject>
    </ofd:Layer>
  </ofd:Content>
</ofd:Page>`,
  )

  return zip.generateAsync({ type: 'uint8array' })
}

async function canvasToPdfBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('示例转换失败'))), 'image/png')
  })
  const pngBytes = new Uint8Array(await blob.arrayBuffer())
  const doc = await PDFDocument.create()
  const pageW = 595.28
  const pageH = (canvas.height / canvas.width) * pageW
  const page = doc.addPage([pageW, pageH])
  const png = await doc.embedPng(pngBytes)
  page.drawImage(png, { x: 0, y: 0, width: pageW, height: pageH })
  return doc.save()
}

export async function generateDemoInvoices(): Promise<InvoiceItem[]> {
  // 1. 仿真数电票（PDF，模拟链接导入）
  const c1 = renderMockInvoiceCanvas({
    title: '电子发票（普通发票）',
    subtitle: '国家税务总局上海市税务局监制',
    invoiceNumber: '26312000000192837461',
    issueDate: '2026-12-18',
    buyer: '星辰创新科技有限公司',
    seller: '上海蓝鲸酒店管理有限公司',
    itemName: '*住宿服务*商务差旅住宿费（2晚）',
    amount: '847.17',
    tax: '50.83',
    total: '898.00',
    totalUpper: '捌佰玖拾捌元整',
    kind: 'vat',
  })
  const pdf1Bytes = await canvasToPdfBytes(c1)
  const items1 = await parseInvoiceFile(pdf1Bytes, '差旅住宿_26312000000192837461.pdf', 'url', {
    sourceUrl: 'https://invoice.demo.local/download/26312000000192837461.pdf',
  })
  items1.forEach((it) => {
    it.metadata = {
      ...it.metadata,
      invoiceNumber: '26312000000192837461',
      issueDate: '2026-12-18',
      amount: 898.0,
      sellerName: '上海蓝鲸酒店管理有限公司',
      buyerName: '星辰创新科技有限公司',
      category: 'vat_digital',
    }
  })

  // 2. 真实 OFD 数电票（本地导入，走完整 OFD 矢量解析与渲染！）
  const ofdBytes = await buildSampleOfdBytes()
  const items2 = await parseInvoiceFile(ofdBytes, '云服务数电票_26312000000188429015.ofd', 'local')

  // 3. 仿真高铁电子客票（PNG，本地导入）
  const c3 = renderMockInvoiceCanvas({
    title: '铁路电子客票',
    subtitle: '',
    invoiceNumber: 'E20261219G180406F',
    issueDate: '2026-12-19',
    buyer: '星辰创新科技有限公司',
    seller: '中国铁路上海局集团有限公司',
    itemName: '高铁车票',
    amount: '608.26',
    tax: '54.74',
    total: '663.00',
    totalUpper: '陆佰陆拾叁元整',
    kind: 'train',
  })
  const png3Blob = await new Promise<Blob>((resolve, reject) => {
    c3.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 生成失败'))), 'image/png')
  })
  const items3 = await parseInvoiceFile(
    new Uint8Array(await png3Blob.arrayBuffer()),
    '高铁票_上海虹桥-北京南.png',
    'local',
  )
  items3.forEach((it) => {
    it.metadata = {
      ...it.metadata,
      invoiceNumber: 'E20261219G180406F',
      issueDate: '2026-12-19',
      amount: 663.0,
      sellerName: '中国铁路上海局集团有限公司',
      buyerName: '星辰创新科技有限公司',
      category: 'train_ticket',
    }
  })

  return [...items1, ...items2, ...items3]
}
