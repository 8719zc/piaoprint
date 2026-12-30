<div align="center">
  <img src="./assets/logo.svg" alt="票印通 Logo" width="96" height="96" />
  <h1>票印通（PiaoPrint）</h1>
  <p><strong>本地离线、免费高效的批量发票混合导入、智能查重、WPS 风格拼版美化与一键打印桌面工具</strong></p>

  <p>
    <img alt="Version" src="https://img.shields.io/badge/version-v1.1.2-1e4b8f?style=flat-square" />
    <img alt="Vue 3" src="https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square" />
    <img alt="Electron" src="https://img.shields.io/badge/Electron-35-47848f?style=flat-square" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=flat-square" />
    <img alt="Platform" src="https://img.shields.io/badge/Platform-Windows-0078d4?style=flat-square" />
  </p>
</div>

---

## 界面预览

![票印通首页预览](./docs/preview.png)

---

## 下载安装

Windows 用户可直接前往 [Releases 页面](https://github.com/8719zc/piaoprint/releases/latest) 下载最新版本的 **`票印通-v1.1.2-Setup-x64.exe`** 安装包，双击即可安装使用（离线本地解析，保护发票隐私）。

---

## 核心特性

### 1. 全渠道混合导入（本地 + 链接 + 剪贴板）
- **本地双方式导入**：支持**直接拖拽**到窗口/队列底部拖放区，或**手动选择文件 / 整个文件夹递归扫描**。
- **全格式兼容**：原生解析 `PDF`、`OFD`（国税数电票矢量渲染）、`PNG / JPG / WEBP` 图片，并支持自动解包 `.zip` 发票压缩包。
- **直链批量导入**：直接粘贴单条或多条 PDF/OFD/图片下载链接（支持整段粘贴微信聊天记录或邮件正文，自动提取并去重链接），与本地发票统一混排。
- **剪贴板快导**：全局支持 **`Ctrl + V`** 直接粘贴微信截图或发票下载链接入队。

### 2. 智能识别、双重查重与批量整理
- **自动结构化识别**：提取发票号码、开票日期、价税合计金额、销售方、购买方与票据类型（数电票 / 增值税电子发票 / 火车票 / 航空行程单 / 图片票据）。
- **双重查重防重报**：基于文件内容 **SHA-256 哈希** + **发票号码**双重检测（跨本地/链接、跨 PDF/OFD 同样生效），支持高亮提示与一键去重。
- **高效整理核对**：队列支持关键字搜索、状态筛选（全部 / 待补金额 / 重复项）、按日期/金额/票种一键排序以及拖拽调整打印顺序。
- **原图核对与可视化裁剪**：点击任意缩略图即可放大核对原票细节，并可**鼠标拖拽微调单张发票的裁剪框**或切换「智能去白边 / 手动框选 / 全幅原图」。

### 3. WPS 风格拼版美化与大屏体验
- **5 套常用版式一键切换**：A4 二合一（经典推荐）、A4 四合一（横向省纸）、A4 单张大图、A4 纵向紧凑四合一、A5 发票专用纸。
- **专业美化细节**：智能去白边、自动旋转适配方向、虚线+剪刀裁剪线 / 四角对位标、柔和细边框、左侧装订留白（方便粘贴报销单）、自定义页边距与票间距。
- **打印色彩优化**：支持原色高清 / 黑白省墨 / 清晰加深三种模式。
- **报销明细汇总封面**：可选在首页自动生成包含总张数、总金额、来源构成、查重状态、逐票明细与审批签字栏的报销封面，并支持自定义页眉页脚。
- **全屏自适应与自动记忆**：大屏自动开启双页并排对开预览、左右面板可一键折叠；所有排版、缩放与打印设置自动记忆，退出重开自动恢复。

### 4. 高清打印与电子归档导出
- **高清合并 PDF**：原生 PDF 原色采用 `pdf-lib` 矢量无损裁剪嵌入，清晰锐利。
- **批量直接打印**：调用本机打印机（支持选设备、份数、黑白/彩色、静默直打或系统打印窗口），支持任意页数稳定分页输出。
- **一键报销清单与归档原件**：支持导出 Excel / WPS 零乱码报销明细表（UTF-8 BOM `.csv`），以及按 `日期_销售方_金额元_票号` 自动重命名的归档原件 `.zip`。

---

## 快速开始

所有依赖与构建缓存均配置在当前项目目录下（`node_modules/` 与 `.cache/`），无需全局安装额外依赖。

```bash
# 1. 克隆仓库
git clone https://github.com/8719zc/piaoprint.git
cd piaoprint

# 2. 安装项目依赖
npm install

# 3. 开发模式运行（Vite + Electron）
npm run dev
```

### 常用脚本

```bash
# 单元测试（Vitest）
npm test

# TypeScript 类型检查 + 渲染层与主进程构建
npm run build

# 运行已构建的桌面应用
npm start

# 打包 Windows 标准安装包（输出到 release/v1.1.2）
npm run dist:win
```

---

## 项目结构

```text
piaoprint/
├── assets/                 # 品牌矢量 Logo 与多尺寸桌面图标 (SVG / PNG / ICO)
├── docs/                   # 文档与界面预览截图
├── scripts/                # 开发启动、Electron 编译、图标生成与 Windows 打包脚本
├── src/
│   ├── main/               # Electron 主进程（文件选择、直链下载、打印、本地配置持久化）
│   ├── renderer/           # Vue 3 工作台界面与核心引擎
│   │   ├── components/     # 队列栏、排版设置面板、预览画布、原图裁剪与导入/打印弹窗
│   │   └── core/           # PDF/OFD 解析、元数据提取与查重、去白边、拼版与导出引擎
│   └── shared/             # 主进程与渲染层共享类型与版本号定义
├── tests/                  # 核心引擎单元测试
└── CHANGELOG.md            # 版本更新日志
```

## 版本记录

完整迭代日志请查看 [CHANGELOG.md](./CHANGELOG.md)。
