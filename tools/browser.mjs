/**
 * 共享的无头浏览器启动器。
 * 本机直接 puppeteer.launch 不可用（Edge 单例 / 策略限制会立即返回），
 * 因此改为：spawn 一个带 --remote-debugging-port 的无头 Edge，再用 CDP 连接。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'

const CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]

export function findBrowser() {
  const found = CANDIDATES.find((p) => existsSync(p))
  if (!found) throw new Error('未找到 Edge / Chrome 可执行文件')
  return found
}

export async function launchHeadless({ width = 1680, height = 1050, port = 9455 } = {}) {
  const executablePath = findBrowser()
  const profileDir = mkdtempSync(join(tmpdir(), 'phd-edge-'))
  const proc = spawn(
    executablePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${port}`,
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )

  const deadline = Date.now() + 25000
  let ready = false
  while (Date.now() < deadline && !ready) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`)
      ready = res.ok
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
  }
  if (!ready) throw new Error('无头浏览器 CDP 端口未就绪')

  const browser = await puppeteer.connect({
    browserURL: `http://127.0.0.1:${port}`,
    defaultViewport: { width, height, deviceScaleFactor: 1 },
  })

  return {
    browser,
    async dispose() {
      await browser.close().catch(() => {})
      proc.kill()
      try {
        rmSync(profileDir, { recursive: true, force: true })
      } catch {
        // 忽略清理失败
      }
    },
  }
}

export function attachDiagnostics(page, onProblem) {
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) onProblem(`console.${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => onProblem(`pageerror: ${err.message}`))
  page.on('requestfailed', (req) => onProblem(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ''}`))
}
