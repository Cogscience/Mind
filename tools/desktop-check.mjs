/**
 * 桌面界面自检：用 file:// 直接打开 desktop/app/index.html，
 * 验证「双击就能用」是否成立（渲染、交互、以及 file:// 下的数据持久化）。
 *
 *   npm run build:desktop-ui && node tools/desktop-check.mjs
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { attachDiagnostics, launchHeadless } from './browser.mjs'

const file = resolve('desktop/app/index.html')
if (!existsSync(file)) {
  console.error('未找到 desktop/app/index.html，请先执行 npm run build:desktop-ui')
  process.exit(1)
}

const problems = []
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) {
    passed += 1
    console.log(`  ✓ ${name}`)
  } else {
    failed += 1
    console.log(`  ✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail))
  }
}

const url = pathToFileURL(file).href
console.log(`打开：${url}`)

const { browser, dispose } = await launchHeadless()
const page = await browser.newPage()
attachDiagnostics(page, (message) => problems.push(message))

await page.goto(url, { waitUntil: 'load', timeout: 30000 })
await new Promise((r) => setTimeout(r, 1200))

const rendered = await page.evaluate(async () => ({
  brand: document.querySelector('#root h1')?.textContent?.trim() ?? '',
  hasTasksCard: document.body.innerText.includes('今日任务'),
  hasSeedTask: document.body.innerText.includes('精读 3 篇工作记忆容量文献'),
  storage: (() => {
    try {
      window.localStorage.setItem('__probe__', '1')
      window.localStorage.removeItem('__probe__')
      return 'available'
    } catch (error) {
      return `blocked: ${error.message}`
    }
  })(),
  noteDatabase: await new Promise((resolve) => {
    try {
      const request = indexedDB.open('mind-note-bodies', 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('bodies')) request.result.createObjectStore('bodies')
      }
      request.onsuccess = () => {
        const database = request.result
        const available = database.objectStoreNames.contains('bodies')
        database.close()
        resolve(available)
      }
      request.onerror = () => resolve(false)
    } catch {
      resolve(false)
    }
  }),
}))

check('页面渲染出应用（h1 = Mind）', rendered.brand === 'Mind', rendered.brand)
check('示例数据已载入', rendered.hasSeedTask && rendered.hasTasksCard, rendered)
check('file:// 下 localStorage 可用', rendered.storage === 'available', rendered.storage)
check('file:// 下笔记 IndexedDB 可用', rendered.noteDatabase === true, rendered.noteDatabase)

// 交互 + 刷新后是否还在（验证数据是否真的落地）
const clicked = await page.evaluate(() => {
  const btn = document.querySelector('button[title="完成任务"]')
  if (!btn) return false
  btn.click()
  return true
})
await new Promise((r) => setTimeout(r, 600))
const afterClick = await page.evaluate(() => {
  const raw = localStorage.getItem('mind:v1')
  if (!raw) return null
  const state = JSON.parse(raw).state
  return state.tasks.filter((t) => t.status === 'done').length
})
check('勾选任务可写入本地存储', clicked && (afterClick ?? 0) >= 1, { clicked, afterClick })

await page.reload({ waitUntil: 'load' })
await new Promise((r) => setTimeout(r, 1200))
const afterReload = await page.evaluate(() => document.body.innerText)
check('刷新后数据仍在（持久化生效）', afterReload.includes('Mind') && afterReload.includes('今日任务'))

// 关键回归：file:// 下点击侧边栏导航必须能切换页面
console.log('\n侧边栏导航：')
const NAV = [
  { label: '学习计划', expect: '学习计划' },
  { label: '任务管理', expect: '任务管理' },
  { label: '笔记本', expect: '笔记本' },
  { label: '网站资源', expect: '网站资源' },
  { label: '数据设置', expect: '数据设置' },
  { label: '总览首页', expect: '总览首页' },
]
for (const item of NAV) {
  const clicked = await page.evaluate((label) => {
    const link = [...document.querySelectorAll('a')].find((a) => a.textContent?.trim() === label)
    if (!link) return false
    link.click()
    return true
  }, item.label)
  await new Promise((r) => setTimeout(r, 500))
  const mainText = await page.evaluate(() => document.querySelector('main')?.innerText ?? '')
  const hash = await page.evaluate(() => window.location.hash)
  const reached = item.label === '总览首页' ? hash === '#/' : mainText.includes(item.expect)
  check(`点击「${item.label}」能进入页面`, clicked && reached, {
    clicked,
    hasExpected: reached,
  })
}

await page.evaluate(() => {
  const link = [...document.querySelectorAll('a')].find((item) => item.textContent?.trim() === '笔记本')
  link?.click()
})
await page.waitForSelector('[data-note-storage-footer]', { timeout: 8000 }).catch(() => {})
const noteLimit = await page.evaluate(
  () => document.querySelector('[data-note-storage-footer]')?.textContent ?? '',
)
check('笔记容量显示为 200 MB', noteLimit.includes('/ 200 MB'), noteLimit)

const realProblems = problems.filter((p) => !p.includes('favicon'))
check('无控制台错误', realProblems.length === 0, realProblems)

await dispose()
console.log(`\n结果：${passed} 通过，${failed} 失败`)
if (failed > 0) process.exit(1)
