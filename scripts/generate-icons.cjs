/**
 * 从 assets/logo.svg 自动渲染透明高保真 assets/icon.png (512x512)
 * 以及多分辨率 Windows 标准 assets/icon.ico (16/24/32/48/64/128/256)
 */
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { resolve } = require('node:path')

const rootDir = resolve(__dirname, '..')
const svgPath = resolve(rootDir, 'assets/logo.svg')
const pngOutPath = resolve(rootDir, 'assets/icon.png')
const icoOutPath = resolve(rootDir, 'assets/icon.ico')

/**
 * 将多个尺寸的 PNG Buffer 打包为标准 Windows ICO 文件（支持 Vista+ PNG 帧，透明抗锯齿无损）
 */
function buildIcoFromPngs(entries) {
  const headerSize = 6
  const dirEntrySize = 16
  const count = entries.length
  let offset = headerSize + dirEntrySize * count

  const header = Buffer.alloc(headerSize)
  header.writeUInt16LE(0, 0) // Reserved
  header.writeUInt16LE(1, 2) // Type: 1 = ICO
  header.writeUInt16LE(count, 4)

  const dirBuffers = []
  const dataBuffers = []

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(dirEntrySize)
    dir.writeUInt8(size >= 256 ? 0 : size, 0) // 0 表示 256
    dir.writeUInt8(size >= 256 ? 0 : size, 1)
    dir.writeUInt8(0, 2) // color palette
    dir.writeUInt8(0, 3) // reserved
    dir.writeUInt16LE(1, 4) // color planes
    dir.writeUInt16LE(32, 6) // bits per pixel
    dir.writeUInt32LE(png.length, 8) // image data size
    dir.writeUInt32LE(offset, 12) // offset
    dirBuffers.push(dir)
    dataBuffers.push(png)
    offset += png.length
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers])
}

app.whenReady().then(async () => {
  const svgSource = readFileSync(svgPath, 'utf-8')
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svgSource, 'utf-8').toString('base64')}`

  const win = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    transparent: true,
    webPreferences: {
      sandbox: false,
      backgroundThrottling: false,
    },
  })

  await win.loadURL('data:text/html;charset=utf-8,<!doctype html><html><body></body></html>')

  const renderSizePng = async (size) => {
    const base64 = await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = ${size};
          c.height = ${size};
          const ctx = c.getContext('2d');
          ctx.clearRect(0, 0, ${size}, ${size});
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, ${size}, ${size});
          resolve(c.toDataURL('image/png').split(',')[1]);
        };
        img.onerror = (e) => reject(e);
        img.src = ${JSON.stringify(svgDataUrl)};
      })
    `)
    return Buffer.from(base64, 'base64')
  }

  const png512 = await renderSizePng(512)
  writeFileSync(pngOutPath, png512)

  const icoSizes = [16, 24, 32, 48, 64, 128, 256]
  const icoEntries = []
  for (const s of icoSizes) {
    icoEntries.push({ size: s, png: await renderSizePng(s) })
  }
  const icoBuffer = buildIcoFromPngs(icoEntries)
  writeFileSync(icoOutPath, icoBuffer)

  app.quit()
})
