import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { packager } from '@electron/packager'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')
const electronDir = path.join(rootDir, 'electron')
const iconPath = path.join(rootDir, 'desktop', 'mind.ico')
const releaseDir = path.join(rootDir, 'release')
const targetDir = path.join(releaseDir, 'Mind')

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('Missing dist/index.html. Run "npm run build:web" first.')
}

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
const electronPkg = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'node_modules', 'electron', 'package.json'), 'utf8'),
)

// 仅打包运行时需要的文件（dist + electron + mind.ico），避免把 devDependencies 塞进产物
const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mind-electron-stage-'))
try {
  fs.writeFileSync(
    path.join(stageDir, 'package.json'),
    JSON.stringify(
      {
        name: 'mind',
        productName: 'Mind',
        version: pkg.version || '0.1.0',
        main: 'electron/main.cjs',
      },
      null,
      2,
    ),
  )

  fs.cpSync(distDir, path.join(stageDir, 'dist'), { recursive: true })
  fs.mkdirSync(path.join(stageDir, 'electron'), { recursive: true })
  fs.copyFileSync(path.join(electronDir, 'main.cjs'), path.join(stageDir, 'electron', 'main.cjs'))
  fs.copyFileSync(path.join(electronDir, 'preload.cjs'), path.join(stageDir, 'electron', 'preload.cjs'))

  if (fs.existsSync(iconPath)) {
    fs.mkdirSync(path.join(stageDir, 'desktop'), { recursive: true })
    fs.copyFileSync(iconPath, path.join(stageDir, 'desktop', 'mind.ico'))
  }

  const outPaths = await packager({
    dir: stageDir,
    out: releaseDir,
    name: 'Mind',
    platform: 'win32',
    arch: 'x64',
    electronVersion: electronPkg.version,
    overwrite: true,
    asar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    appVersion: pkg.version || '0.1.0',
    win32metadata: {
      CompanyName: 'Mind',
      FileDescription: 'Mind 个人规划与项目管理工作台',
      OriginalFilename: 'Mind.exe',
      ProductName: 'Mind',
      InternalName: 'Mind',
    },
  })

  const builtDir = outPaths[0]
  if (builtDir && path.resolve(builtDir) !== path.resolve(targetDir)) {
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true })
    }
    fs.renameSync(builtDir, targetDir)
  }

  // 将 Mind 内置插件 CLI（zotero-cli / neoread-cli）复制到 resources/cli 外部目录，供本地 Agent 直接调用
  const cliSrcDir = path.join(electronDir, 'cli')
  if (fs.existsSync(cliSrcDir)) {
    const cliDestDir = path.join(targetDir, 'resources', 'cli')
    fs.mkdirSync(cliDestDir, { recursive: true })
    fs.cpSync(cliSrcDir, cliDestDir, { recursive: true })
  }

  const exePath = path.join(targetDir, 'Mind.exe')
  console.log(`Built Electron Chromium desktop app: ${exePath}`)
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true })
}
