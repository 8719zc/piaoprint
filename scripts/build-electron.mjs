import { build } from 'esbuild'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const rootDir = process.cwd()
const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf-8'))

const commonOptions = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron'],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_NAME__: JSON.stringify(pkg.productName || '票印通'),
  },
}

async function run() {
  await Promise.all([
    build({
      ...commonOptions,
      entryPoints: [resolve(rootDir, 'src/main/main.ts')],
      outfile: resolve(rootDir, 'dist-electron/main.cjs'),
    }),
    build({
      ...commonOptions,
      entryPoints: [resolve(rootDir, 'src/main/preload.ts')],
      outfile: resolve(rootDir, 'dist-electron/preload.cjs'),
    }),
  ])
  console.log(`[票印通 v${pkg.version}] Electron 主进程与 Preload 构建完成`)
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
