import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = process.cwd()
const args = process.argv.slice(2)
const mode = args.includes('dir') ? 'dir' : 'win'
const skipBuild = args.includes('--skip-build')

const electronPkg = JSON.parse(
  readFileSync(resolve(rootDir, 'node_modules/electron/package.json'), 'utf-8'),
)
const localElectronDist = resolve(rootDir, 'node_modules/electron/dist')

const electronCacheDir = resolve(rootDir, '.cache/electron')
const builderCacheDir = resolve(rootDir, '.cache/electron-builder')
mkdirSync(electronCacheDir, { recursive: true })
mkdirSync(builderCacheDir, { recursive: true })

const env = {
  ...process.env,
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  ELECTRON_BUILDER_BINARIES_MIRROR:
    process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||
    'https://npmmirror.com/mirrors/electron-builder-binaries/',
  ELECTRON_CACHE: electronCacheDir,
  ELECTRON_BUILDER_CACHE: builderCacheDir,
}

function runCmd(cmdLine) {
  return new Promise((res, rej) => {
    const child = spawn(cmdLine, {
      cwd: rootDir,
      stdio: 'inherit',
      shell: true,
      env,
    })
    child.on('exit', (code) => {
      if (code === 0) res()
      else rej(new Error(`Command failed (${code}): ${cmdLine}`))
    })
  })
}

async function main() {
  if (!skipBuild) {
    await runCmd('npm run build')
  }

  // 复用项目 node_modules 下已安装好的 Electron 二进制，免去重复下载 110MB zip
  const builderArgs = mode === 'dir' ? ['--dir'] : ['--win', 'nsis']
  if (existsSync(localElectronDist)) {
    builderArgs.push(`"-c.electronDist=${localElectronDist}"`)
    builderArgs.push(`-c.electronVersion=${electronPkg.version}`)
  }

  const builderBin = resolve(
    rootDir,
    'node_modules/.bin',
    process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder',
  )
  await runCmd(`"${builderBin}" ${builderArgs.join(' ')}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
