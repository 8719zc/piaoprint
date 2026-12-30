export const APP_PRODUCT_NAME = '票印通'
export const APP_VERSION = '1.1.2'
export const APP_RELEASE_DATE = '2026-12-30'
export const APP_CHANNEL = 'Stable'

export interface VersionChangelogItem {
  version: string
  date: string
  tag: string
  summary: string
  highlights: string[]
}

export const VERSION_HISTORY: VersionChangelogItem[] = [
  {
    version: 'v1.1.2',
    date: '2026-12-30',
    tag: '打印修复 & 全屏增强版',
    summary: '彻底修复多页打印 ERR_INVALID_URL 报错，并全新升级大屏双页并排、真实动态适屏与小屏响应式布局。',
    highlights: [
      '打印引擎升级为临时文件加载 + 标准 A4/A5 与横纵向参数，彻底根除 ERR_INVALID_URL (-300) 与多吐空白页问题',
      '全屏/宽屏（画布 ≥ 900px）自动开启「双页并排」对开视图，并按显示尺寸自动提升渲染清晰度',
      '「适屏」改为实时监听窗口尺寸动态铺满；预览栏左右两侧支持一键收起/展开侧边栏进入沉浸预览',
      '小屏窗口（≤ 1280px）自动收窄侧栏与顶栏留白，小屏不拥挤、全屏更震撼',
    ],
  },
  {
    version: 'v1.1.0',
    date: '2026-12-30',
    tag: '效率增强版',
    summary: '新增剪贴板 Ctrl+V 粘贴导入、队列排序筛选、高清原图对照与可视化裁剪、报销明细表与归档原件 ZIP 一键导出。',
    highlights: [
      '支持全局 Ctrl + V 直接粘贴微信/截图发票图片或发票下载链接入队，省去先保存文件的步骤',
      '发票队列支持关键字搜索、状态筛选（全部 / 未识别金额 / 重复项）及按日期、金额、票种一键重排',
      '全新双栏「核对与裁切」弹窗：左侧高清原图支持鼠标可视化框选/拖拽裁剪框，可单张切换自动去白边、手动裁切或保留全幅原图',
      '支持一键导出 Excel / WPS 零乱码报销明细表（CSV）与按「日期_销方_金额_票号」自动重命名的归档原件 ZIP 包',
      '支持退出自动记忆全部排版、预览缩放与打印偏好，下次打开即用',
    ],
  },
  {
    version: 'v1.0.0',
    date: '2026-12-30',
    tag: '首个正式版',
    summary: '本地 + 链接混合导入、PDF/OFD/图片全格式解析、智能查重、WPS 风格拼版美化与批量打印。',
    highlights: [
      '支持 PDF、OFD 数电票、PNG/JPG/WEBP 图片与 ZIP 压缩包本地导入（手动上传/整文件夹/拖拽），并支持批量直链链接混合导入',
      '自动提取发票号码、开票日期、价税合计金额、销售方与票据类型，支持文件哈希 + 票号双重查重提醒',
      '内置 WPS 风格多合一拼版（A4/A5、1/2/4 合一）、智能去白边、裁剪线、装订留白与黑白省墨/清晰加深',
      '支持一键生成报销明细汇总封面、矢量高清合并 PDF 导出及调用本机打印机批量打印',
    ],
  },
]
