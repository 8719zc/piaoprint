import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

async function start() {
  // 1. 先构建主进程和 preload
  const buildProc = spawn(process.execPath, [resolve('scripts/build-electron.mjs')], {
    stdio: 'inherit',
  })
  await new Promise((res, rej) => {
    buildProc.on('exit', (code) => (code === 0 ? res() : rej(new Error(`build-electron exit ${code}`))))
  })

  // 2. 启动 Vite 渲染层开发服务
  const server = await createServer({
    configFile: resolve('vite.config.ts'),
  })
  await server.listen()
  const devUrl = server.resolvedUrls?.local?.[0] || 'http://localhost:5173'
  console.log(`[票印通] 渲染层已启动: ${devUrl}`)

  // 3. 启动 Electron
  const electronBinary = require('electron')
  const electronProc = spawn(electronBinary, ['.'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: devUrl,
    },
  })

  electronProc.on('close', () => {
    server.close()
    process.exit(0)
  })
}

start().catch((err) => {
  console.error(err)
  process.exit(1)
})
