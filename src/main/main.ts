import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_CHANNEL, APP_PRODUCT_NAME, APP_RELEASE_DATE, APP_VERSION } from '../shared/version'
import type {
  AppVersionInfo,
  LocalFilePayload,
  PersistedPreferences,
  PrintJobPayload,
  PrinterDevice,
  SaveBinaryOptions,
  UrlDownloadResult,
} from '../shared/types'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
])

let mainWindow: BrowserWindow | null = null

function createMainWindow(): BrowserWindow {
  const iconPath = resolve(__dirname, '../assets/icon.png')
  const win = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: `${APP_PRODUCT_NAME} v${APP_VERSION}`,
    icon: iconPath,
    backgroundColor: '#f3f5f8',
    autoHideMenuBar: true,
    webPreferences: {
      preload: resolve(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl) {
    win.loadURL(devServerUrl)
  } else {
    win.loadURL('app://piaoprint/index.html')
  }

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  return win
}

function guessExtensionFromBytes(bytes: Uint8Array, contentType: string): string {
  if (bytes.length >= 4) {
    // %PDF
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return '.pdf'
    }
    // PNG
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return '.png'
    }
    // JPEG
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return '.jpg'
    }
    // WEBP (RIFF....WEBP)
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return '.webp'
    }
    // ZIP / OFD (PK\x03\x04)
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      if (contentType.toLowerCase().includes('ofd')) {
        return '.ofd'
      }
      // 检测 ZIP 内容目录里是否含 OFD.xml
      const headerStr = Buffer.from(bytes.slice(0, Math.min(bytes.length, 4096))).toString('latin1')
      if (headerStr.includes('OFD.xml') || headerStr.includes('Doc_0')) {
        return '.ofd'
      }
      return '.zip'
    }
  }
  const ct = contentType.toLowerCase()
  if (ct.includes('pdf')) return '.pdf'
  if (ct.includes('ofd')) return '.ofd'
  if (ct.includes('png')) return '.png'
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg'
  if (ct.includes('webp')) return '.webp'
  return '.pdf'
}

function extractFilenameFromHeadersOrUrl(url: string, contentDisposition: string | null, fallbackExt: string, index: number): string {
  if (contentDisposition) {
    const utf8Match = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i)
    if (utf8Match?.[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''))
        if (decoded) return decoded
      } catch {
        // ignore decode error
      }
    }
    const plainMatch = contentDisposition.match(/filename\s*=\s*["']?([^"';\r\n]+)["']?/i)
    if (plainMatch?.[1]) {
      const cleaned = plainMatch[1].trim()
      if (cleaned) return cleaned
    }
  }

  try {
    const parsed = new URL(url)
    const rawName = decodeURIComponent(basename(parsed.pathname))
    if (rawName && /\.(pdf|ofd|png|jpe?g|webp|zip)$/i.test(rawName)) {
      return rawName
    }
    if (rawName && rawName !== '/' && rawName.length <= 64) {
      return extname(rawName) ? rawName : `${rawName}${fallbackExt}`
    }
  } catch {
    // ignore URL parse error
  }

  return `链接发票_${index + 1}${fallbackExt}`
}

async function downloadSingleUrl(rawUrl: string, index: number): Promise<UrlDownloadResult> {
  const url = rawUrl.trim()
  if (!/^https?:\/\//i.test(url)) {
    return { url, ok: false, error: '仅支持 http:// 或 https:// 开头的直链地址' }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 25_000)

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/pdf,application/ofd,image/*,*/*;q=0.8',
      },
    })

    if (!response.ok) {
      return {
        url,
        ok: false,
        error: `下载失败（HTTP ${response.status} ${response.statusText || ''}）`.trim(),
      }
    }

    const contentType = response.headers.get('content-type') || ''
    const arrayBuffer = await response.arrayBuffer()
    const bytes = new Uint8Array(arrayBuffer)

    if (bytes.byteLength === 0) {
      return { url, ok: false, error: '返回文件为空' }
    }

    // 如果返回的是 HTML 网页而不是直接的文件，给出清晰提示
    const headText = Buffer.from(bytes.slice(0, Math.min(bytes.length, 512)))
      .toString('utf8')
      .trim()
      .toLowerCase()
    if (
      contentType.toLowerCase().includes('text/html') ||
      headText.startsWith('<!doctype html') ||
      headText.startsWith('<html')
    ) {
      return {
        url,
        ok: false,
        error: '该链接返回的是网页而非直接文件下载链接，请在浏览器中先获取 PDF/OFD 直链或本地保存后导入',
      }
    }

    const guessedExt = guessExtensionFromBytes(bytes, contentType)
    let fileName = extractFilenameFromHeadersOrUrl(
      response.url || url,
      response.headers.get('content-disposition'),
      guessedExt,
      index,
    )
    if (!/\.(pdf|ofd|png|jpe?g|webp|zip)$/i.test(fileName)) {
      fileName = `${fileName}${guessedExt}`
    }

    return {
      url,
      ok: true,
      name: fileName,
      contentType,
      bytes,
    }
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? '下载超时（超过 25 秒）'
          : err.message
        : String(err)
    return { url, ok: false, error: message }
  } finally {
    clearTimeout(timeout)
  }
}

function registerIpcHandlers() {
  ipcMain.handle('app:get-info', async (): Promise<AppVersionInfo> => {
    return {
      name: APP_PRODUCT_NAME,
      version: APP_VERSION,
      releaseDate: APP_RELEASE_DATE,
      channel: APP_CHANNEL,
      electronVersion: process.versions.electron || '',
      chromeVersion: process.versions.chrome || '',
      nodeVersion: process.versions.node || '',
    }
  })

  const settingsFilePath = () => join(app.getPath('userData'), 'piaoprint-settings.json')

  ipcMain.handle('settings:load', async (): Promise<Partial<PersistedPreferences> | null> => {
    try {
      const raw = await readFile(settingsFilePath(), 'utf-8')
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
      return null
    }
  })

  ipcMain.handle(
    'settings:save',
    async (_event, prefs: PersistedPreferences): Promise<{ ok: boolean; path?: string; error?: string }> => {
      try {
        const target = settingsFilePath()
        await mkdir(dirname(target), { recursive: true })
        await writeFile(target, JSON.stringify(prefs, null, 2), 'utf-8')
        return { ok: true, path: target }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },
  )

  ipcMain.handle('dialog:select-files', async (): Promise<LocalFilePayload[]> => {
    const win = mainWindow ?? BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win ?? undefined!, {
      title: '选择发票文件（支持 PDF / OFD / 图片 / ZIP）',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '全部支持的发票格式', extensions: ['pdf', 'ofd', 'png', 'jpg', 'jpeg', 'webp', 'zip'] },
        { name: 'PDF 电子发票', extensions: ['pdf'] },
        { name: 'OFD 数电票', extensions: ['ofd'] },
        { name: '发票图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] },
        { name: '发票压缩包', extensions: ['zip'] },
      ],
    })

    if (result.canceled || result.filePaths.length === 0) {
      return []
    }

    const payloads: LocalFilePayload[] = []
    for (const filePath of result.filePaths) {
      const buf = await readFile(filePath)
      payloads.push({
        name: basename(filePath),
        path: filePath,
        bytes: new Uint8Array(buf),
      })
    }
    return payloads
  })

  ipcMain.handle('dialog:select-folder', async (): Promise<LocalFilePayload[]> => {
    const win = mainWindow ?? BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win ?? undefined!, {
      title: '选择包含发票的文件夹（自动扫描 PDF / OFD / 图片 / ZIP）',
      properties: ['openDirectory'],
    })

    if (result.canceled || result.filePaths.length === 0) {
      return []
    }

    const supportedExt = /\.(pdf|ofd|png|jpe?g|webp|zip)$/i
    const payloads: LocalFilePayload[] = []

    const walk = async (dir: string, depth: number) => {
      if (depth > 4) return
      const entries = await readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          await walk(full, depth + 1)
        } else if (entry.isFile() && supportedExt.test(entry.name)) {
          const buf = await readFile(full)
          payloads.push({
            name: entry.name,
            path: full,
            bytes: new Uint8Array(buf),
          })
        }
      }
    }

    await walk(result.filePaths[0], 0)
    return payloads
  })

  ipcMain.handle('invoice:download-urls', async (_event, urls: string[]): Promise<UrlDownloadResult[]> => {
    if (!Array.isArray(urls) || urls.length === 0) return []
    const concurrency = 4
    const results: UrlDownloadResult[] = new Array(urls.length)
    let cursor = 0

    const worker = async () => {
      while (cursor < urls.length) {
        const idx = cursor++
        results[idx] = await downloadSingleUrl(urls[idx], idx)
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, () => worker()))
    return results
  })

  ipcMain.handle('printer:list', async (): Promise<PrinterDevice[]> => {
    const win = mainWindow ?? BrowserWindow.getAllWindows()[0]
    if (!win) return []
    const printers = await win.webContents.getPrintersAsync()
    return printers.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      description: p.description || '',
      isDefault: Boolean(p.isDefault),
      status: p.status,
    }))
  })

  ipcMain.handle(
    'pdf:save',
    async (
      _event,
      payload: { bytes: Uint8Array; defaultFileName: string },
    ): Promise<{ canceled: boolean; filePath?: string; error?: string }> => {
      try {
        const win = mainWindow ?? BrowserWindow.getFocusedWindow()
        const result = await dialog.showSaveDialog(win ?? undefined!, {
          title: '导出合并后的发票 PDF',
          defaultPath: join(app.getPath('documents'), payload.defaultFileName),
          filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
        })
        if (result.canceled || !result.filePath) {
          return { canceled: true }
        }
        await writeFile(result.filePath, Buffer.from(payload.bytes))
        return { canceled: false, filePath: result.filePath }
      } catch (err) {
        return {
          canceled: false,
          error: err instanceof Error ? err.message : String(err),
        }
      }
    },
  )

  ipcMain.handle(
    'file:save-binary',
    async (
      _event,
      options: SaveBinaryOptions,
    ): Promise<{ canceled: boolean; filePath?: string; error?: string }> => {
      try {
        const win = mainWindow ?? BrowserWindow.getFocusedWindow()
        const result = await dialog.showSaveDialog(win ?? undefined!, {
          title: options.title,
          defaultPath: join(app.getPath('documents'), options.defaultFileName),
          filters: [{ name: options.filterName, extensions: options.extensions }],
        })
        if (result.canceled || !result.filePath) {
          return { canceled: true }
        }
        await writeFile(result.filePath, Buffer.from(options.bytes))
        return { canceled: false, filePath: result.filePath }
      } catch (err) {
        return {
          canceled: false,
          error: err instanceof Error ? err.message : String(err),
        }
      }
    },
  )

  ipcMain.handle('pdf:print', async (_event, payload: PrintJobPayload): Promise<{ ok: boolean; error?: string }> => {
    if (!payload.pageImages || payload.pageImages.length === 0) {
      return { ok: false, error: '没有可打印的页面' }
    }

    const tempDir = join(
      app.getPath('temp'),
      `piaoprint-print-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    )

    const printWin = new BrowserWindow({
      parent: payload.silent ? undefined : (mainWindow ?? undefined),
      show: false,
      width: payload.landscape ? 1122 : 794,
      height: payload.landscape ? 794 : 1122,
      backgroundColor: '#ffffff',
      webPreferences: {
        sandbox: false,
        backgroundThrottling: false,
      },
    })

    try {
      await mkdir(tempDir, { recursive: true })

      // 将每页 PNG 落盘为真实临时文件，彻底避免 Chromium 2MB data:URL 上限截断导致打印失败/空白
      const pageFileNames: string[] = []
      for (let i = 0; i < payload.pageImages.length; i++) {
        const dataUrl = payload.pageImages[i]
        const commaIdx = dataUrl.indexOf(',')
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl
        const imgName = `page-${i + 1}.png`
        await writeFile(join(tempDir, imgName), Buffer.from(base64, 'base64'))
        pageFileNames.push(imgName)
      }

      const paperKeyword = payload.paperSize === 'A5' ? 'A5' : 'A4'
      const orientationKeyword = payload.landscape ? 'landscape' : 'portrait'
      const pagesHtml = pageFileNames
        .map(
          (file, idx) =>
            `<section class="sheet" data-page="${idx + 1}"><img src="./${file}" alt="page-${idx + 1}" /></section>`,
        )
        .join('\n')

      const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page {
    size: ${paperKeyword} ${orientationKeyword};
    margin: 0;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    margin: 0;
    padding: 0;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet {
    width: 100vw;
    height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .sheet:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .sheet img {
    display: block;
    max-width: 100%;
    max-height: 100%;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>
</head>
<body>${pagesHtml}</body>
</html>`

      const htmlPath = join(tempDir, 'print.html')
      await writeFile(htmlPath, html, 'utf-8')
      await printWin.loadFile(htmlPath)

      // 等待全部图片彻底解码并完成至少两帧排版，避免打印出白纸
      await printWin.webContents.executeJavaScript(`
        Promise.all(
          Array.from(document.images).map(async (img) => {
            if (!img.complete) {
              await new Promise((r) => { img.onload = r; img.onerror = r; });
            }
            if (typeof img.decode === 'function') {
              try { await img.decode(); } catch {}
            }
          })
        ).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      `)

      // 若选择静默直打但未指定打印机，自动回退到系统默认打印机
      let targetDevice = payload.deviceName || undefined
      if (payload.silent && !targetDevice) {
        const list = await printWin.webContents.getPrintersAsync()
        const def = list.find((p) => p.isDefault) || list[0]
        targetDevice = def?.name
      }

      const printResult = await new Promise<{ ok: boolean; error?: string }>((resolvePrint) => {
        printWin.webContents.print(
          {
            silent: payload.silent,
            printBackground: true,
            deviceName: targetDevice,
            copies: Math.max(1, Math.min(99, Math.round(payload.copies || 1))),
            color: payload.color,
            landscape: payload.landscape,
            pageSize: paperKeyword,
            margins: { marginType: 'none' },
          },
          (success, failureReason) => {
            if (success) {
              resolvePrint({ ok: true })
            } else {
              resolvePrint({
                ok: false,
                error:
                  failureReason === 'cancelled'
                    ? '已取消打印'
                    : failureReason || '打印未完成，请检查打印机连接或改用「导出 PDF」打印',
              })
            }
          },
        )
      })

      return printResult
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    } finally {
      if (!printWin.isDestroyed()) {
        printWin.close()
      }
      await rm(tempDir, { recursive: true, force: true }).catch(() => {})
    }
  })

  ipcMain.handle('shell:open-path', async (_event, targetPath: string) => {
    if (targetPath) {
      await shell.openPath(targetPath)
    }
  })

  ipcMain.handle('shell:show-in-folder', async (_event, targetPath: string) => {
    if (targetPath) {
      shell.showItemInFolder(targetPath)
    }
  })
}

function registerAppProtocol() {
  const distDir = resolve(__dirname, '../dist')
  protocol.handle('app', (request) => {
    const reqUrl = new URL(request.url)
    let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '')
    if (!relPath) relPath = 'index.html'
    const fullPath = resolve(distDir, relPath)
    // 防止路径穿越出 dist 目录
    if (!fullPath.startsWith(distDir)) {
      return new Response('Forbidden', { status: 403 })
    }
    return net.fetch(pathToFileURL(fullPath).toString())
  })
}

app.whenReady().then(() => {
  registerAppProtocol()
  registerIpcHandlers()
  mainWindow = createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
