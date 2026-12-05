/**
 * 开发期自检脚本：用本机 Edge / Chrome（headless）打开本地 dev server 的各页面，
 * 截图并收集控制台错误与未捕获异常，用于开发时的可视化验证。
 *
 * 用法：node tools/screenshot.mjs [baseUrl] [outDir]
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'

const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const OUT = process.argv[3] ?? 'shots'

const CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]

const executablePath = CANDIDATES.find((p) => existsSync(p))
if (!executablePath) {
  console.error('未找到 Edge / Chrome 可执行文件')
  process.exit(1)
}

const ROUTES = [
  { path: '/', name: 'dashboard' },
  { path: '/reading', name: 'reading' },
  { path: '/study-plan', name: 'study-plan-week' },
  { path: '/tasks', name: 'tasks' },
  { path: '/notes', name: 'notes' },
  { path: '/resources', name: 'resources' },
  { path: '/settings', name: 'settings' },
]

mkdirSync(OUT, { recursive: true })

// 本机直接 launch 会立刻返回（Edge 单例 / 策略限制），改用 CDP 连接已启动的无头实例
const PORT = 9444
const profileDir = mkdtempSync(join(tmpdir(), 'phd-edge-'))

const edge = spawn(
  executablePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${PORT}`,
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

async function waitForCdp(timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      if (res.ok) return
    } catch {
      // 还没起来，继续等
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  throw new Error('Edge CDP 端口未就绪')
}

await waitForCdp()

const browser = await puppeteer.connect({
  browserURL: `http://127.0.0.1:${PORT}`,
  defaultViewport: { width: 1680, height: 1050, deviceScaleFactor: 1 },
})

let problems = 0
const page = await browser.newPage()

page.on('console', (msg) => {
  if (['error', 'warning'].includes(msg.type())) {
    problems += 1
    console.log(`[console.${msg.type()}] ${msg.text()}`)
  }
})
page.on('pageerror', (err) => {
  problems += 1
  console.log(`[pageerror] ${err.message}`)
})
page.on('requestfailed', (req) => {
  problems += 1
  console.log(`[requestfailed] ${req.url()} ${req.failure()?.errorText ?? ''}`)
})

for (const route of ROUTES) {
  // HashRouter：路由在 # 之后
  await page.goto(`${BASE}/#${route.path}`, { waitUntil: 'networkidle2', timeout: 30000 })
  await new Promise((resolve) => setTimeout(resolve, 1200))
  const file = `${OUT}/${route.name}.png`
  await page.screenshot({ path: file, fullPage: true })
  const title = await page.$eval('h1', (el) => el.textContent ?? '')
  console.log(`✓ ${route.path} → ${file} (h1: ${title.trim()})`)
}

// 学习计划：月视图（12 个月，3 列 × 4 行）
await page.goto(`${BASE}/#/study-plan`, { waitUntil: 'networkidle2' })
await new Promise((resolve) => setTimeout(resolve, 900))
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '月视图')
  btn?.click()
})
await new Promise((resolve) => setTimeout(resolve, 600))
await page.screenshot({ path: `${OUT}/study-plan-month.png`, fullPage: true })
console.log('✓ 学习计划月视图截图完成')

// 学习计划：学期视图
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '学期视图')
  btn?.click()
})
await new Promise((resolve) => setTimeout(resolve, 600))
await page.screenshot({ path: `${OUT}/study-plan-semester.png`, fullPage: true })
console.log('✓ 学习计划学期视图截图完成')

// 日历：拖拽任务时出现的底部删除区
await page.goto(`${BASE}/#/study-plan`, { waitUntil: 'networkidle2' })
await new Promise((resolve) => setTimeout(resolve, 900))
const dragStarted = await page.evaluate(() => {
  const block = document.querySelector('[data-task-id]')
  if (!block) return false
  block.dispatchEvent(new DragEvent('dragstart', { dataTransfer: new DataTransfer(), bubbles: true }))
  return true
})
await new Promise((resolve) => setTimeout(resolve, 500))
if (dragStarted) {
  await page.screenshot({ path: `${OUT}/calendar-trash.png` })
  await page.evaluate(() => {
    const block = document.querySelector('[data-task-id]')
    block?.dispatchEvent(new DragEvent('dragend', { bubbles: true }))
  })
  console.log('✓ 日历拖拽删除区截图完成')
}

// 交互冒烟：勾选第一个任务后检查 localStorage 是否写入
await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
await new Promise((resolve) => setTimeout(resolve, 800))
const snapshotBefore = await page.evaluate(() => localStorage.getItem('mind:v1')?.length ?? 0)
const clicked = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button[title="完成任务"]')]
  if (buttons.length === 0) return false
  buttons[0].click()
  return true
})
await new Promise((resolve) => setTimeout(resolve, 600))
const snapshotAfter = await page.evaluate(() => localStorage.getItem('mind:v1')?.length ?? 0)
console.log(`交互冒烟：点击完成任务=${clicked}，localStorage ${snapshotBefore} → ${snapshotAfter} 字符`)
await page.screenshot({ path: `${OUT}/dashboard-after-check.png`, fullPage: true })

// 任务管理：项目视图「只看进度」折叠态
await page.goto(`${BASE}/#/tasks`, { waitUntil: 'networkidle2' })
await new Promise((resolve) => setTimeout(resolve, 900))
await page.evaluate(() => {
  // 逐个点掉项目卡片，模拟「只看项目进度」
  document.querySelectorAll('div[role="button"]').forEach((el) => el.click())
})
await new Promise((resolve) => setTimeout(resolve, 700))
await page.screenshot({ path: `${OUT}/tasks-collapsed.png`, fullPage: true })
console.log('✓ 项目视图折叠态截图完成')

// 新建项目弹窗（预设色 + 自定义调色板）
await page.goto(`${BASE}/#/tasks`, { waitUntil: 'networkidle2' })
await new Promise((resolve) => setTimeout(resolve, 900))
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '新建项目')
  btn?.click()
})
await new Promise((resolve) => setTimeout(resolve, 700))
await page.screenshot({ path: `${OUT}/project-modal.png` })
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.fixed button')].find((b) => b.textContent?.trim() === '取消')
  btn?.click()
})
await page.waitForFunction(() => document.querySelectorAll('.fixed').length === 0, { timeout: 5000 }).catch(() => {})
console.log('✓ 新建项目弹窗截图完成')

// 新建任务弹窗（开始/结束时间 + 选择具体重复日期）
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '新建任务')
  btn?.click()
})
await new Promise((resolve) => setTimeout(resolve, 600))
const modalDiag = await page.evaluate(() => {
  const select = [...document.querySelectorAll('.fixed select')].find((s) =>
    [...s.options].some((o) => o.textContent?.includes('选择具体日期')),
  )
  const dates = [...document.querySelectorAll('.fixed input[type="date"]')]
  if (!select) return { selects: document.querySelectorAll('.fixed select').length, dates: dates.length }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
  setter?.call(select, 'dates')
  select.dispatchEvent(new Event('change', { bubbles: true }))
  const pad = (n) => String(n).padStart(2, '0')
  const start = dates[0]?.value || new Date().toISOString().slice(0, 10)
  const date = new Date(`${start}T00:00:00`)
  date.setDate(date.getDate() + 5)
  const end = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  if (dates[1]) {
    const inputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    inputSetter?.call(dates[1], end)
    dates[1].dispatchEvent(new Event('input', { bubbles: true }))
  }
  return { selects: document.querySelectorAll('.fixed select').length, dates: dates.length, end }
})
console.log('  任务弹窗诊断：', JSON.stringify(modalDiag))
await new Promise((resolve) => setTimeout(resolve, 500))
await page.screenshot({ path: `${OUT}/task-modal.png` })
await page.keyboard.press('Escape')
await new Promise((resolve) => setTimeout(resolve, 300))
console.log('✓ 新建任务弹窗截图完成')

// 专注计时运行态（首页圆环与任务按钮）
await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
await new Promise((resolve) => setTimeout(resolve, 900))
const focusStarted = await page.evaluate(() => {
  const btn = document.querySelector('button[title^="开始专注："]')
  btn?.click()
  return Boolean(btn)
})
await new Promise((resolve) => setTimeout(resolve, 2300))
await page.screenshot({ path: `${OUT}/focus-running.png`, fullPage: true })
const focusDiag = await page.evaluate(() => ({
  slices: document.querySelectorAll('[data-focus-slice]').length,
  runningButton: Boolean(document.querySelector('button[title^="停止专注："]')),
}))
console.log(
  `✓ 专注计时截图完成（开始=${focusStarted}，圆环段=${focusDiag.slices}，运行中=${focusDiag.runningButton}）`,
)
await page.evaluate(() => document.querySelector('button[title^="停止专注："]')?.click())
await new Promise((resolve) => setTimeout(resolve, 400))

// 深色主题截图
await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
await new Promise((resolve) => setTimeout(resolve, 900))
await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button')]
  const dark = buttons.find((b) => b.textContent?.trim() === '深色')
  dark?.click()
})
await new Promise((resolve) => setTimeout(resolve, 700))
await page.screenshot({ path: `${OUT}/dashboard-dark.png`, fullPage: true })
console.log('✓ 深色主题截图完成')

await browser.close()
edge.kill()
try {
  rmSync(profileDir, { recursive: true, force: true })
} catch {
  // 临时目录清理失败不影响结果
}
console.log(problems === 0 ? 'no console errors 🎉' : `发现 ${problems} 条警告 / 错误`)
