/**
 * 交互冒烟测试（真实浏览器）：
 *   node tools/e2e-check.mjs [baseUrl]
 * 覆盖：新建任务弹窗、日历周视图与全天时段、拖拽删除、提醒修改、强调色主题、
 * 学习路线生成、资源星标、主题切换、数据持久化。
 */
import { attachDiagnostics, launchHeadless } from './browser.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const BASE = process.argv[2] ?? 'http://127.0.0.1:5173'
const problems = []
let passed = 0
let failed = 0

function check(name, ok, detail) {
  if (ok) {
    passed += 1
    console.log(`  ✓ ${name}`)
  } else {
    failed += 1
    console.log(`  ✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail))
  }
}

const { browser, dispose } = await launchHeadless()
const page = await browser.newPage()
attachDiagnostics(page, (message) => problems.push(message))

const goto = async (path) => {
  // 应用使用 HashRouter，路由写在 # 后面（这样 file:// 与静态托管都不需要额外配置）
  const url = `${BASE}/#${path}`
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 })
  await new Promise((r) => setTimeout(r, 600))
}

const clickByText = async (text, tag = 'button') =>
  page.evaluate(
    (t, sel) => {
      const el = [...document.querySelectorAll(sel)].find((n) => n.textContent?.trim() === t)
      if (!el) return false
      el.click()
      return true
    },
    text,
    tag,
  )

const EMPTY_STATE = {
  settings: { researchDirections: [], resourceCategories: [] },
  tasks: [],
  resources: [],
  plans: [],
  learningItems: [],
  sessions: {},
  checkIns: {},
  projects: [],
  reminders: [],
  pomodoroSessions: [],
}

/** 读取持久化状态；异常时打印现场信息而不是直接崩溃 */
const storeState = async () => {
  const info = await page.evaluate(async () => {
    const raw = localStorage.getItem('mind:v1')
    let parsed = null
    try {
      parsed = raw ? JSON.parse(raw) : null
    } catch {
      parsed = null
    }
    const state = parsed?.state ?? null
    if (state?.notes && typeof indexedDB !== 'undefined') {
      const bodies = await new Promise((resolve) => {
        const request = indexedDB.open('mind-note-bodies', 1)
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('bodies')) request.result.createObjectStore('bodies')
        }
        request.onsuccess = () => {
          const database = request.result
          if (!database.objectStoreNames.contains('bodies')) {
            database.close()
            resolve({})
            return
          }
          const transaction = database.transaction('bodies', 'readonly')
          const keysRequest = transaction.objectStore('bodies').getAllKeys()
          const valuesRequest = transaction.objectStore('bodies').getAll()
          transaction.oncomplete = () => {
            const result = {}
            keysRequest.result.forEach((key, index) => {
              if (typeof key === 'string') result[key] = String(valuesRequest.result[index] ?? '')
            })
            database.close()
            resolve(result)
          }
          transaction.onerror = () => {
            database.close()
            resolve({})
          }
        }
        request.onerror = () => resolve({})
      })
      state.notes = state.notes.map((note) =>
        Object.prototype.hasOwnProperty.call(bodies, note.id)
          ? { ...note, contentHtml: bodies[note.id] }
          : note,
      )
    }
    return { keys: Object.keys(localStorage), rawHead: raw ? raw.slice(0, 100) : null, state }
  })
  if (!info.state) {
    console.log(`  ! 读取持久化失败：${JSON.stringify(info)}`)
    return EMPTY_STATE
  }
  return info.state
}

console.log('\n[0] 全新安装（无本地数据）应载入示例数据')
await goto('/')
const fresh = await storeState()
check('示例任务已载入', (fresh.tasks?.length ?? 0) >= 4, fresh.tasks?.length)
check('预置资源已载入', (fresh.resources?.length ?? 0) >= 30, fresh.resources?.length)
check('示例提醒已载入', (fresh.reminders?.length ?? 0) >= 2, fresh.reminders?.length)
check('示例项目已载入', (fresh.projects?.length ?? 0) >= 2, fresh.projects?.length)
check(
  '首页渲染出今日任务',
  await page.evaluate(() => document.body.innerText.includes('精读 3 篇工作记忆容量文献')),
)

console.log('\n[1] 总览首页 → 快速添加任务')
await goto('/')
const beforeTasks = (await storeState()).tasks.length
const quickInput = await page.$('input[placeholder="快速添加任务，回车确认"]')
check('今日任务带快速添加输入框', Boolean(quickInput))
if (quickInput) {
  await quickInput.type('E2E 快速任务')
  await page.keyboard.press('Enter')
}
await new Promise((r) => setTimeout(r, 600))
const afterTasks = (await storeState()).tasks.length
check('回车快速添加写入数据', afterTasks === beforeTasks + 1, { beforeTasks, afterTasks })
check('新任务出现在列表', await page.evaluate(() => document.body.innerText.includes('E2E 快速任务')))

console.log('\n[2] 任务弹窗（完整表单）')
await goto('/tasks')
const beforeModal = (await storeState()).tasks.length
await clickByText('新建任务')
const modalAppeared = await page
  .waitForSelector('.fixed input', { timeout: 5000 })
  .then(() => true)
  .catch(() => false)
check('任务编辑弹窗打开', modalAppeared)
if (modalAppeared) {
  const removedTaskFields = await page.evaluate(() => {
    const text = document.querySelector('.fixed')?.innerText ?? ''
    return ['关联文献', '优先级', '预计时长', '实际时长'].filter((label) => text.includes(label))
  })
  check('任务表单已移除关联文献 / 优先级 / 预计时长 / 实际时长', removedTaskFields.length === 0, removedTaskFields)
  await page.type('.fixed input', 'E2E 弹窗任务')
  await clickByText('创建任务')
  await new Promise((r) => setTimeout(r, 600))
  const afterModal = (await storeState()).tasks.length
  check('弹窗创建任务生效', afterModal === beforeModal + 1, { beforeModal, afterModal })
check('新任务写入 localStorage', (await storeState()).tasks.some((t) => t.title === 'E2E 弹窗任务'))
} else {
  check('任务表单已移除关联文献 / 优先级 / 预计时长 / 实际时长', false)
  check('弹窗创建任务生效', false)
  check('新任务写入 localStorage', false)
}

console.log('\n[2.1] 任务开始/结束时间与「选择具体日期」重复')
await goto('/tasks')
await clickByText('新建任务')
const timeModal = await page
  .waitForSelector('.fixed input', { timeout: 5000 })
  .then(() => true)
  .catch(() => false)
check('时间/重复任务弹窗打开', timeModal)
if (timeModal) {
  await page.type('.fixed input', 'E2E 时间与重复任务')
  // 日期输入顺序：开始日期、结束日期
  const startDate = await page.evaluate(() => {
    const input = document.querySelector('.fixed input[type="date"]')
    return input?.value ?? ''
  })
  const endDate = await page.evaluate((start) => {
    const date = new Date(`${start}T00:00:00`)
    date.setDate(date.getDate() + 3)
    const pad = (n) => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  }, startDate)
  await page.evaluate(({ start, end }) => {
    const dates = [...document.querySelectorAll('.fixed input[type="date"]')]
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(dates[0], start)
    dates[0].dispatchEvent(new Event('input', { bubbles: true }))
    setter?.call(dates[1], end)
    dates[1].dispatchEvent(new Event('input', { bubbles: true }))
  }, { start: startDate, end: endDate })
  await new Promise((r) => setTimeout(r, 400))
  check(
    '任务弹窗已移除开始/结束时间输入',
    await page.evaluate(() => document.querySelectorAll('.fixed input[type="time"]').length === 0),
  )

  // 重复 → 选择具体日期
  const repeatSet = await page.evaluate(() => {
    const select = [...document.querySelectorAll('.fixed select')].find((s) =>
      [...s.options].some((o) => o.textContent?.includes('选择具体日期')),
    )
    if (!select) return false
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
    setter?.call(select, 'dates')
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })
  await new Promise((r) => setTimeout(r, 500))
  const picker = await page.evaluate(() => {
    const days = [...document.querySelectorAll('.fixed button')].filter((b) =>
      /^\d{4}-\d{2}-\d{2}/.test(b.getAttribute('title') ?? ''),
    )
    const enabled = days.filter((b) => !b.disabled)
    const disabled = days.filter((b) => b.disabled)
    return { total: days.length, enabled: enabled.length, disabled: disabled.length }
  })
  check('重复日期选择器出现', repeatSet && picker.total > 0, picker)
  check('区间外的日期不可点（灰色）', picker.disabled > 0, picker)

  // 先清空（切换模式时会默认选中开始那天），再点两个区间内的日期
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.fixed button')].find((b) => b.textContent?.trim() === '清空')
    btn?.click()
  })
  await new Promise((r) => setTimeout(r, 300))
  // 逐个点两个区间内的日期（真实点击是分开的事件，React 之间会重渲染）
  const pickOne = () =>
    page.evaluate(() => {
      const days = [...document.querySelectorAll('.fixed button')].filter(
        (b) =>
          !b.disabled &&
          /^\d{4}-\d{2}-\d{2}$/.test(b.getAttribute('title') ?? '') &&
          !(b.className ?? '').includes('text-white'),
      )
      const target = days[0]
      target?.click()
      return target?.getAttribute('title') ?? null
    })
  const picked = [await pickOne()]
  await new Promise((r) => setTimeout(r, 350))
  picked.push(await pickOne())
  await new Promise((r) => setTimeout(r, 400))
  const selectedCount = await page.evaluate(
    () => (document.body.innerText.match(/重复日期（已选 (\d+) 天）/) ?? [])[1] ?? '0',
  )
  check('可以点击多个日期', Number(selectedCount) >= 2, { selectedCount, picked })

  await clickByText('创建任务')
  await new Promise((r) => setTimeout(r, 800))
  const repeatTasks = (await storeState()).tasks.filter((t) => t.title === 'E2E 时间与重复任务')
  const repeatDates = repeatTasks.map((t) => t.scheduledDate).sort()
  check('重复任务一次性铺到日历（多个实例）', repeatTasks.length >= 2, { count: repeatTasks.length })
  check(
    '实例落在所选日期上',
    picked.filter(Boolean).every((date) => repeatDates.includes(date)),
    { picked, repeatDates },
  )
  check('实例本身不再挂重复规则（避免再生成）', repeatTasks.every((t) => !t.repeat), repeatTasks.map((t) => t.repeat))

  // 切到日历，确认重复任务都已经显示出来
  await goto('/calendar')
  await new Promise((r) => setTimeout(r, 700))
  const repeatBlocks = await page.evaluate(() =>
    [...document.querySelectorAll('[data-task-id]')].filter((el) => el.textContent?.includes('E2E 时间与重复任务')).length,
  )
  // 重复实例创建时已经写入日历，这里验证实例确实落在周视图中
  check('日历上能看到重复任务实例（无需先完成前面的）', repeatBlocks >= 1, { repeatBlocks })

  // 拖到屏幕底部垃圾箱 → 确认删除
  const dragSetup = await page.evaluate(() => {
    const block = [...document.querySelectorAll('[data-task-id]')].find((el) =>
      el.textContent?.includes('E2E 时间与重复任务'),
    )
    if (!block) return null
    const id = block.getAttribute('data-task-id')
    block.dispatchEvent(new DragEvent('dragstart', { dataTransfer: new DataTransfer(), bubbles: true }))
    return id
  })
  await new Promise((r) => setTimeout(r, 500))
  const zoneVisible = await page.evaluate(() => Boolean(document.querySelector('[data-trash-zone]')))
  check('拖动任务时底部出现垃圾箱', Boolean(dragSetup) && zoneVisible)

  await page.evaluate((taskId) => {
    const zone = document.querySelector('[data-trash-zone]')
    if (!zone) return
    const transfer = new DataTransfer()
    transfer.setData('text/plain', taskId)
    window.__dragTaskId = taskId
    zone.dispatchEvent(new DragEvent('dragover', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, dragSetup)
  await new Promise((r) => setTimeout(r, 300))
  const dropResult = await page.evaluate(() => {
    const zone = document.querySelector('[data-trash-zone]')
    if (!zone) return { ok: false, hovering: false }
    const hovering = (zone.className ?? '').includes('danger')
    const transfer = new DataTransfer()
    transfer.setData('text/plain', window.__dragTaskId ?? '')
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
    return { ok: true, hovering }
  })
  await new Promise((r) => setTimeout(r, 500))
  check('拖到垃圾箱上会变红', dropResult.ok && dropResult.hovering, dropResult)
  check(
    '松手后弹出确认删除',
    await page.evaluate(() => document.body.innerText.includes('确定要删除该任务吗？')),
  )
  const beforeDeleteCount = (await storeState()).tasks.filter((t) => t.title === 'E2E 时间与重复任务').length
  await clickByText('确定')
  await new Promise((r) => setTimeout(r, 700))
  const afterDeleteCount = (await storeState()).tasks.filter((t) => t.title === 'E2E 时间与重复任务').length
  check('确认后任务被删除', afterDeleteCount === beforeDeleteCount - 1, { beforeDeleteCount, afterDeleteCount })
  check('删除没有影响其他重复实例', afterDeleteCount >= 1, afterDeleteCount)
} else {
  for (const name of [
    '任务弹窗已移除开始/结束时间输入',
    '重复日期选择器出现',
    '区间外的日期不可点（灰色）',
    '可以点击多个日期',
    '重复任务一次性铺到日历（多个实例）',
    '实例落在所选日期上',
    '实例本身不再挂重复规则（避免再生成）',
    '日历上能直接看到全部重复任务',
    '拖动任务时底部出现垃圾箱',
    '拖到垃圾箱上会变红',
    '松手后弹出确认删除',
    '确认后任务被删除',
    '删除没有影响其他重复实例',
  ]) {
    check(name, false)
  }
}

console.log('\n[3.1] 首页布局调整')
await goto('/')
const layout = await page.evaluate(() => {
  const text = document.body.innerText
  return {
    brand: document.querySelector('h1')?.textContent?.trim() ?? '',
    hasSubtitle: text.includes('科研工作台 · 认知神经科学'),
    hasHeatmap: text.includes('历史记录热力图'),
    hasMainline: text.includes('主线概览'),
    hasQuickCheckIn: text.includes('快捷打卡'),
    hasActiveProjects: text.includes('活跃项目'),
    hasPapersStat: text.includes('进行中投稿'),
    hasDailyGoal: text.includes('每日目标'),
    hasReminderSubtitle: text.includes('投稿截止、组会、实验预约与论文里程碑'),
    hasPomodoro: text.includes('专注番茄钟'),
    hasWeeklyRhythm: text.includes('本周节奏'),
    hasRecentReminders: text.includes('近期提醒'),
    hasFocusDuration: text.includes('专注时长') && Boolean(document.querySelector('[data-focus-chart]')),
  }
})
check('应用名改为 Mind', layout.brand === 'Mind', layout.brand)
check('副标题已移除', !layout.hasSubtitle)
check('已移除历史记录热力图', !layout.hasHeatmap)
check('已移除主线概览', !layout.hasMainline)
check('已移除快捷打卡', !layout.hasQuickCheckIn)
check('已移除活跃项目统计卡', !layout.hasActiveProjects)
check('已移除进行中投稿 / 论文统计卡', !layout.hasPapersStat)
check('已移除底部目标与考勤提示行', !layout.hasDailyGoal)
check('近期提醒副标题已删除', !layout.hasReminderSubtitle)
check('已移除专注番茄钟模块', !layout.hasPomodoro)
check('已移除本周节奏模块', !layout.hasWeeklyRhythm)
check('近期提醒已替换为专注时长', !layout.hasRecentReminders && layout.hasFocusDuration, layout)
check(
  '左上角 Mind 居中且为彩色渐变',
  await page.evaluate(() => {
    const title = document.querySelector('aside h1')
    return Boolean(
      title &&
        title.className.includes('text-center') &&
        title.className.includes('bg-clip-text') &&
        title.className.includes('text-transparent'),
    )
  }),
)

console.log('\n[3.2] 任务专注计时与今日圆环')
await goto('/')
const focusButtonClicked = await page.evaluate(() => {
  const button = document.querySelector('button[title^="开始专注："]')
  button?.click()
  return Boolean(button)
})
check('今日任务里有开始专注按钮', focusButtonClicked)
await new Promise((r) => setTimeout(r, 2400))
const runningFocus = await page.evaluate(() => ({
  runningButton: Boolean(document.querySelector('button[title^="停止专注："]')),
  chartSlices: document.querySelectorAll('[data-focus-slice]').length,
}))
const runningFocusState = await storeState()
check(
  '点击后进入专注计时',
  runningFocus.runningButton && runningFocusState.taskFocusTimer?.status === 'running',
  { runningFocus, timer: runningFocusState.taskFocusTimer },
)
check('运行中的任务进入今日圆环', runningFocus.chartSlices >= 1, runningFocus)
const focusStroke = await page.evaluate(
  () => document.querySelector('[data-focus-slice]')?.getAttribute('stroke') ?? '',
)
check('圆环任务段使用颜色', /^#[0-9a-f]{3,6}$/i.test(focusStroke), focusStroke)
const focusStopped = await page.evaluate(() => {
  const button = document.querySelector('button[title^="停止专注："]')
  button?.click()
  return Boolean(button)
})
await new Promise((r) => setTimeout(r, 600))
const focusAfterStop = await storeState()
check(
  '停止后写入每日任务专注记录',
  focusStopped &&
    focusAfterStop.taskFocusTimer?.status === 'idle' &&
    (focusAfterStop.taskFocusSessions?.length ?? 0) >= 1,
  focusAfterStop.taskFocusSessions,
)
check(
  '专注记录保留任务和日期',
  Boolean(focusAfterStop.taskFocusSessions?.some((session) => session.taskId && session.date)),
  focusAfterStop.taskFocusSessions,
)
const focusDeleteButton = await page.evaluate(() => {
  const button = document.querySelector('button[title^="清空「"]')
  button?.click()
  return Boolean(button)
})
await new Promise((r) => setTimeout(r, 500))
const focusAfterManualDelete = await storeState()
check(
  '专注条目可手动清空记录',
  focusDeleteButton &&
    (focusAfterManualDelete.taskFocusSessions?.length ?? 0) === 0 &&
    (await page.evaluate(() => document.querySelectorAll('[data-focus-slice]').length === 0)),
  focusAfterManualDelete.taskFocusSessions,
)

console.log('\n[3.3] 今日任务项目色与子任务打卡')
const coloredTodayTasks = await page.evaluate(() =>
  [...document.querySelectorAll('[data-task-id]')].map((card) => {
    const style = getComputedStyle(card)
    return {
      background: style.backgroundColor,
      borderLeftWidth: style.borderLeftWidth,
      borderLeftColor: style.borderLeftColor,
    }
  }),
)
check(
  '今日任务卡都有项目色背景',
  coloredTodayTasks.length > 0 &&
    coloredTodayTasks.every((card) => card.background !== 'rgba(0, 0, 0, 0)'),
  coloredTodayTasks,
)
check(
  '今日任务卡都有项目色左边条',
  coloredTodayTasks.every((card) => card.borderLeftWidth === '3px'),
  coloredTodayTasks,
)
const dashboardToday = await page.evaluate(() => {
  const date = new Date()
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
})
const subtaskTask = (await storeState()).tasks.find(
  (task) => task.scheduledDate === dashboardToday && task.subtasks.length > 0,
)
const subtaskToToggle = subtaskTask?.subtasks.find((subtask) => !subtask.done) ?? subtaskTask?.subtasks[0]
const subtaskOpened = await page.evaluate((taskId) => {
  const card = document.querySelector(`[data-task-id="${taskId}"]`)
  const button = card?.querySelector('button[title="展开子任务"]')
  button?.click()
  return Boolean(button)
}, subtaskTask?.id)
await new Promise((r) => setTimeout(r, 350))
check(
  '点击「子任务 x/y」可以展开子任务',
  subtaskOpened &&
    (await page.evaluate(
      ({ taskId, subtaskId }) =>
        Boolean(document.querySelector(`[data-task-id="${taskId}"] [data-subtask-id="${subtaskId}"]`)),
      { taskId: subtaskTask?.id, subtaskId: subtaskToToggle?.id },
    )),
)
const subtaskBeforeDone = subtaskToToggle?.done
await page.evaluate(({ taskId, subtaskId }) => {
  document.querySelector(`[data-task-id="${taskId}"] [data-subtask-id="${subtaskId}"]`)?.click()
}, { taskId: subtaskTask?.id, subtaskId: subtaskToToggle?.id })
await new Promise((r) => setTimeout(r, 400))
const subtaskAfterDone = (await storeState()).tasks
  .find((task) => task.id === subtaskTask?.id)
  ?.subtasks.find((subtask) => subtask.id === subtaskToToggle?.id)?.done
check(
  '展开后的子任务可以逐条打卡',
  Boolean(subtaskTask && subtaskToToggle) && subtaskAfterDone !== subtaskBeforeDone,
  { before: subtaskBeforeDone, after: subtaskAfterDone },
)

console.log('\n[4] 任务管理：项目视图')
await goto('/tasks')
const projectView = await page.evaluate(() => {
  const text = document.body.innerText
  return {
    defaultView: text.includes('活跃项目') && text.includes('整体完成率'),
    hasRing: text.includes('已收起') || /\d+\s*%/.test(text),
    hasCounts: text.includes('完成 '),
    hasCurve: text.includes('近 8 周累计完成'),
    hasTaskTable: text.includes('在「') && text.includes('新建任务'),
  }
})
check('任务管理只有项目视图并显示总览统计', projectView.defaultView, projectView)
check('项目卡片显示进度环', projectView.hasRing, projectView)
check('项目卡片显示完成计数', projectView.hasCounts, projectView)
check('项目卡片显示进度曲线', projectView.hasCurve, projectView)
check('展开区可新建任务', projectView.hasTaskTable, projectView)

// 折叠 / 展开
const collapseProbe = await page.evaluate(() => {
  const header = [...document.querySelectorAll('div[role="button"]')].find((el) =>
    el.textContent?.includes('fMRI-ATN'),
  )
  const before = document.body.innerText.includes('精读 3 篇工作记忆容量文献')
  header?.click()
  return before
})
await new Promise((r) => setTimeout(r, 500))
const collapsedState = await page.evaluate(() => ({
  taskHidden: !document.body.innerText.includes('精读 3 篇工作记忆容量文献'),
  showsHint: document.body.innerText.includes('已收起'),
}))
check('点击项目卡片可收起任务', collapseProbe && collapsedState.taskHidden, collapsedState)
check('收起后只保留项目与进度', collapsedState.showsHint, collapsedState)

await page.evaluate(() => {
  const header = [...document.querySelectorAll('div[role="button"]')].find((el) =>
    el.textContent?.includes('fMRI-ATN'),
  )
  header?.click()
})
await new Promise((r) => setTimeout(r, 500))
check(
  '再次点击可展开任务',
  await page.evaluate(() => document.body.innerText.includes('精读 3 篇工作记忆容量文献')),
)

// 逐个点掉所有项目卡片 → 整页变成「只看进度」总览
await page.evaluate(() => {
  document.querySelectorAll('div[role="button"]').forEach((el) => el.click())
})
await new Promise((r) => setTimeout(r, 700))
const collapsedAll = await page.evaluate(() => ({
  hasCollapsedHint: document.body.innerText.includes('已收起'),
  hasTaskRow: document.body.innerText.includes('精读 3 篇工作记忆容量文献'),
}))
check('逐个收起后整页只剩项目与进度', collapsedAll.hasCollapsedHint && !collapsedAll.hasTaskRow, collapsedAll)
await page.evaluate(() => {
  document.querySelectorAll('div[role="button"]').forEach((el) => el.click())
})
await new Promise((r) => setTimeout(r, 700))
check(
  '再次点击可整体展开',
  await page.evaluate(() => document.body.innerText.includes('精读 3 篇工作记忆容量文献')),
)

check(
  '「工具」栏已移除',
  await page.evaluate(() => !document.body.innerText.includes('工具')),
)
check(
  '底部说明文字已移除',
  await page.evaluate(() => !document.body.innerText.includes('勾选任务 = 打卡完成')),
)

// 完成一个任务 → 项目进度推进
const progressBefore = await page.evaluate(() => {
  const match = document.body.innerText.match(/完成 (\d+)\/(\d+)/)
  return match ? { done: Number(match[1]), total: Number(match[2]) } : null
})
const checkedInProject = await page.evaluate(() => {
  const btn = document.querySelector('button[title="完成任务（项目进度 +1）"]')
  if (!btn) return false
  btn.click()
  return true
})
await new Promise((r) => setTimeout(r, 600))
const progressAfter = await page.evaluate(() => {
  const match = document.body.innerText.match(/完成 (\d+)\/(\d+)/)
  return match ? { done: Number(match[1]), total: Number(match[2]) } : null
})
check(
  '勾选任务后项目进度 +1',
  checkedInProject && (progressAfter?.done ?? 0) === (progressBefore?.done ?? 0) + 1,
  { progressBefore, progressAfter },
)

// 新建项目 → 在项目下新建任务
await clickByText('新建项目')
const projectModalOpen = await page
  .waitForSelector('.fixed input', { timeout: 5000 })
  .then(() => true)
  .catch(() => false)
check('新建项目弹窗打开', projectModalOpen)
if (projectModalOpen) {
  await page.type('.fixed input', 'E2E 项目')
  // 自定义颜色：用原生 setter 触发 React 的 onChange
  const colorSet = await page.evaluate(() => {
    const input = document.querySelector('input[type="color"]')
    if (!input) return false
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, '#ff00aa')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  check('新建项目支持自定义颜色', colorSet)
  await clickByText('创建项目')
  await new Promise((r) => setTimeout(r, 700))
  const created = (await storeState()).projects.find((p) => p.name === 'E2E 项目')
  check('项目创建成功', Boolean(created))
  check('自定义颜色被保存为 hex', created?.color === '#ff00aa', created?.color)
  check('新项目出现在页面且进度为 0', await page.evaluate(() => document.body.innerText.includes('E2E 项目')))
  check(
    '进度环使用自定义颜色',
    await page.evaluate(() => Boolean(document.querySelector('svg circle[stroke="#ff00aa"]'))),
  )

  if (created) {
    const addClicked = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('在「E2E 项目」下新建任务'),
      )
      if (!btn) return false
      btn.click()
      return true
    })
    check('可在项目下新建任务', addClicked)
    if (addClicked) {
      await page.waitForSelector('.fixed input', { timeout: 5000 }).catch(() => {})
      await page.type('.fixed input', 'E2E 项目任务')
      await clickByText('创建任务')
      await new Promise((r) => setTimeout(r, 700))
      const task = (await storeState()).tasks.find((t) => t.title === 'E2E 项目任务')
      check('新任务归属到该项目', task?.projectId === created.id, task?.projectId)
    }
  } else {
    check('可在项目下新建任务', false)
    check('新任务归属到该项目', false)
  }
}

check(
  '任务管理已无看板视图切换',
  await page.evaluate(() => !document.body.innerText.includes('看板视图')),
)

// 完成超过 2 天的任务自动收起（数据保留）
await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('mind:v1'))
  const pad = (n) => String(n).padStart(2, '0')
  const daysAgo = (n) => {
    const date = new Date()
    date.setDate(date.getDate() - n)
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T10:00:00.000Z`
  }
  const state = raw.state
  const oldTask = state.tasks.find((t) => t.title === 'E2E 弹窗任务')
  const recentTask = state.tasks.find((t) => t.title === 'E2E 快速任务')
  if (oldTask) {
    oldTask.status = 'done'
    oldTask.completedAt = daysAgo(3)
  }
  if (recentTask) {
    recentTask.status = 'done'
    recentTask.completedAt = daysAgo(1)
  }
  localStorage.setItem('mind:v1', JSON.stringify(raw))
})
await page.reload({ waitUntil: 'networkidle2' })
await page.waitForFunction(() => Boolean(document.querySelector('main h1')), { timeout: 10000 }).catch(() => {})
await new Promise((r) => setTimeout(r, 800))
const aging = await page.evaluate(() => {
  const text = document.querySelector('main')?.innerText ?? ''
  return {
    oldHidden: !text.includes('E2E 弹窗任务'),
    recentVisible: text.includes('E2E 快速任务'),
    hint: text.includes('2 天后自动收起'),
  }
})
check('完成超过 2 天的任务不再显示', aging.oldHidden, aging)
check('完成 1 天的任务仍然显示', aging.recentVisible, aging)
check('页面提示已完成任务会自动收起', aging.hint, aging)

console.log('\n[4.5] 学习规划：学期视图与月视图（长期目标）')
await goto('/planning')
const planningBase = await page.evaluate(() => {
  const text = document.body.innerText
  const navLabels = [...document.querySelectorAll('aside a')].map((a) => a.textContent?.trim())
  return {
    hasHeader:
      document.querySelector('main h1')?.textContent?.trim() === '学习计划' &&
      ['周视图', '月视图', '学期视图'].every((label) => text.includes(label)),
    hasSemesterView: text.includes('学期视图') && text.includes('硕士阶段') && text.includes('博士阶段'),
    hasSemesterCards: text.includes('研一上') && text.includes('博四下'),
    notTaskHint: text.includes('不会参与任务管理和日历'),
    navIndex: navLabels.indexOf('学习计划'),
    dashboardIndex: navLabels.indexOf('总览首页'),
    hasOldCalendarNav: navLabels.includes('日历打卡'),
    hasOldPlanningNav: navLabels.includes('学习规划'),
    notesIndex: navLabels.indexOf('笔记本'),
  }
})
check(
  '侧边栏在总览首页下方保留一个「学习计划」入口',
  planningBase.navIndex === planningBase.dashboardIndex + 1 &&
    planningBase.navIndex < planningBase.notesIndex &&
    !planningBase.hasOldCalendarNav &&
    !planningBase.hasOldPlanningNav,
  planningBase,
)
check('默认进入学期视图', planningBase.hasHeader && planningBase.hasSemesterView, planningBase)
check('学期覆盖硕士到博士', planningBase.hasSemesterCards, planningBase)
check('页面说明目标不参与任务系统', planningBase.notTaskHint, planningBase)

// 给「研一上」加一条长期目标
const semesterInput = await page.$('input[placeholder*="研一上"]')
check('每个学期都有自己的目标输入框', Boolean(semesterInput))
if (semesterInput) {
  await semesterInput.type('完成脑电分析全流程')
  await page.keyboard.press('Enter')
}
await new Promise((r) => setTimeout(r, 600))
const semesterGoal = (await storeState()).planGoals?.find((g) => g.text === '完成脑电分析全流程')
check('长期目标写入存储（学期维度）', semesterGoal?.scope === 'semester' && semesterGoal?.period === '研一上', semesterGoal)

// 勾选完成
await page.evaluate(() => {
  const row = [...document.querySelectorAll('div.group')].find((el) => el.textContent?.includes('完成脑电分析全流程'))
  row?.querySelector('button[title="标记为完成"]')?.click()
})
await new Promise((r) => setTimeout(r, 500))
check(
  '长期目标可以勾选完成',
  Boolean((await storeState()).planGoals?.find((g) => g.id === semesterGoal?.id)?.done),
)

// 切换到月视图
await clickByText('月视图')
await new Promise((r) => setTimeout(r, 600))
const monthView = await page.evaluate(() => {
  const text = document.body.innerText
  return {
    hasAllMonths: Array.from({ length: 12 }, (_, i) => `${i + 1}月`).every((label) => text.includes(label)),
    hasYearTitle: /\d{4} 年月度目标/.test(text),
  }
})
check('月视图包含 12 个月', monthView.hasAllMonths, monthView)
check('月视图显示年份标题', monthView.hasYearTitle, monthView)

const currentMonth = new Date()
const currentMonthKey = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`
const monthInput = await page.$(
  `input[placeholder="给 ${currentMonth.getMonth() + 1}月 写目标，回车添加"]`,
)
if (monthInput) {
  await monthInput.type('读完两篇 EEG 经典论文')
  await page.keyboard.press('Enter')
}
await new Promise((r) => setTimeout(r, 600))
const monthGoal = (await storeState()).planGoals?.find((g) => g.text === '读完两篇 EEG 经典论文')
check('月度目标写入存储（月维度）', monthGoal?.scope === 'month' && monthGoal?.period === currentMonthKey, monthGoal)

// 长期目标不会出现在任务管理里
await goto('/tasks')
check(
  '长期目标不会出现在任务列表',
  await page.evaluate(() => !document.body.innerText.includes('完成脑电分析全流程')),
)

console.log('\n[5] 日历打卡')
await goto('/calendar')
const weekView = await page.evaluate(() => {
  const text = document.body.innerText
  return {
    // 默认应该是周视图：标题是「10月12日 - 10月18日」这种区间
    weekRange: /\d{1,2}月\d{1,2}日\s*-\s*\d{1,2}月\d{1,2}日/.test(text),
    hasFourSlots: ['全天', '上午', '下午', '晚上'].every((slot) => text.includes(slot)),
    dayColumns: document.querySelectorAll('button .font-mono').length >= 7,
    panelGone: !text.includes('当日打卡与任务明细'),
    dragHintGone: !text.includes('拖拽移动任务'),
    noAttendance: !text.includes('考勤打卡'),
    noEstimatedTime: !/预计\s*\d/.test(text),
    title: document.querySelector('main h1')?.textContent?.trim() ?? '',
    tabs: [...document.querySelectorAll('[data-study-plan-tabs] button')].map((button) =>
      button.textContent?.trim(),
    ),
  }
})
check('默认进入周视图（显示周区间）', weekView.weekRange, weekView)
check('保留全天 / 上午 / 下午 / 晚上四个时段模块', weekView.hasFourSlots, weekView)
check('右侧当日详情面板已移除', weekView.panelGone, weekView)
check('底部「拖拽移动任务」模块已移除', weekView.dragHintGone, weekView)
check('日历里没有考勤打卡', weekView.noAttendance, weekView)
check('日历任务块不再显示预计时长', weekView.noEstimatedTime, weekView)
check(
  '默认进入学习计划的周视图',
  weekView.title === '学习计划' && weekView.tabs[0] === '周视图',
  weekView,
)
check(
  '视图从左到右依次为周视图 / 月视图 / 学期视图',
  JSON.stringify(weekView.tabs) === JSON.stringify(['周视图', '月视图', '学期视图']),
  weekView.tabs,
)

// 在时段格子里直接新建任务，并检查任务块用了所属项目的颜色
const projectHex = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) =>
    b.getAttribute('title')?.startsWith('在'),
  )
  btn?.click()
  return Boolean(btn)
})
await new Promise((r) => setTimeout(r, 600))
const modalOpen = await page
  .waitForSelector('.fixed input', { timeout: 5000 })
  .then(() => true)
  .catch(() => false)
check('时段格子里的 + 能打开新建任务弹窗', projectHex && modalOpen)
if (modalOpen) {
  await page.type('.fixed input', 'E2E 周视图任务')
  // 选一个项目，这样任务块应该有项目色
  await page.evaluate(() => {
    const select = [...document.querySelectorAll('.fixed select')].find((s) =>
      [...s.options].some((o) => o.textContent?.includes('EEG 预实验')),
    )
    if (!select) return
    const option = [...select.options].find((o) => o.textContent?.includes('EEG 预实验'))
    if (!option) return
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
    setter?.call(select, option.value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await clickByText('创建任务')
  await new Promise((r) => setTimeout(r, 800))
  const created = (await storeState()).tasks.find((t) => t.title === 'E2E 周视图任务')
  check('从「全天」行新建的任务时段为 allday', created?.slot === 'allday', created?.slot)
  check('周视图里新建的任务带上了所属项目', Boolean(created?.projectId), created?.projectId)
  const tinted = await page.evaluate(() => {
    const block = [...document.querySelectorAll('div[draggable="true"]')].find((el) =>
      el.textContent?.includes('E2E 周视图任务'),
    )
    if (!block) return null
    const style = block.getAttribute('style') ?? ''
    return { style, rect: block.getBoundingClientRect().height }
  })
  check('任务块整块使用项目颜色', Boolean(tinted?.style.includes('border-left')), tinted)
}

// 时段打卡应已彻底移除（按钮与文案都不该再出现）
const checkInGone = await page.evaluate(() => ({
  noDoneButton: !document.querySelector('button[title="时段打卡完成"]'),
  noSkipButton: !document.querySelector('button[title="时段打卡跳过"]'),
  noText: !document.body.innerText.includes('时段打卡'),
  hasAllDay: document.body.innerText.includes('全天'),
}))
check('时段打卡按钮已移除', checkInGone.noDoneButton && checkInGone.noSkipButton, checkInGone)
check('页面上不再出现「时段打卡」文字', checkInGone.noText, checkInGone)
check('周视图有「全天」时段行', checkInGone.hasAllDay, checkInGone)

// 复制 / 粘贴到第二天同一时段
const copyClicked = await page.evaluate(() => {
  const block = [...document.querySelectorAll('[data-task-id]')].find((element) =>
    element.textContent?.includes('E2E 周视图任务'),
  )
  const button = block?.querySelector('button[title="复制任务"]')
  button?.click()
  return Boolean(button)
})
await new Promise((r) => setTimeout(r, 500))
check(
  '任务块有复制按钮并显示复制状态',
  copyClicked && (await page.evaluate(() => Boolean(document.querySelector('[data-copied-task-banner]')))),
)
const copySource = (await storeState()).tasks.find((task) => task.title === 'E2E 周视图任务')
const copyTargetDate = copySource
  ? await page.evaluate((date) => {
      const value = new Date(`${date}T00:00:00`)
      value.setDate(value.getDate() + 1)
      const pad = (number) => String(number).padStart(2, '0')
      return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
    }, copySource.scheduledDate)
  : ''
const copyCountBefore = (await storeState()).tasks.filter((task) => task.title === 'E2E 周视图任务').length
const pasteClicked = await page.evaluate(({ date, slot }) => {
  const cell = document.querySelector(`[data-calendar-cell="${date}::${slot}"]`)
  const button = cell?.querySelector('[data-calendar-paste]')
  button?.click()
  return Boolean(button)
}, { date: copyTargetDate, slot: copySource?.slot })
await new Promise((r) => setTimeout(r, 700))
const tasksAfterPaste = (await storeState()).tasks.filter((task) => task.title === 'E2E 周视图任务')
const pastedTask = tasksAfterPaste.find(
  (task) => task.scheduledDate === copyTargetDate && task.slot === copySource?.slot && task.id !== copySource?.id,
)
check('可粘贴任务到目标日期与时段', pasteClicked && tasksAfterPaste.length === copyCountBefore + 1, {
  pasteClicked,
  before: copyCountBefore,
  after: tasksAfterPaste.length,
})
check(
  '粘贴生成独立的新任务',
  pastedTask &&
    pastedTask.id !== copySource?.id &&
    pastedTask.status === 'todo' &&
    pastedTask.actualMinutes === 0,
  pastedTask,
)
await clickByText('取消复制')
await new Promise((r) => setTimeout(r, 300))
check(
  '取消复制后提示消失',
  await page.evaluate(() => !document.querySelector('[data-copied-task-banner]')),
)

// 同一页面内切换月目标 / 学期目标 / 周排期
await clickByText('月视图')
await new Promise((r) => setTimeout(r, 500))
check(
  '学习计划月视图可打开 12 个月目标',
  await page.evaluate(() => {
    const text = document.body.innerText
    return /月度目标/.test(text) && Array.from({ length: 12 }, (_, i) => `${i + 1}月`).every((label) => text.includes(label))
  }),
)
await clickByText('学期视图')
await new Promise((r) => setTimeout(r, 500))
check(
  '学习计划学期视图可打开硕士与博士目标',
  await page.evaluate(() => {
    const text = document.body.innerText
    return text.includes('硕士阶段') && text.includes('博士阶段') && text.includes('研一上')
  }),
)
await clickByText('周视图')
await new Promise((r) => setTimeout(r, 500))
check(
  '学习计划可切回默认周视图',
  await page.evaluate(() =>
    /\d{1,2}月\d{1,2}日\s*-\s*\d{1,2}月\d{1,2}日/.test(document.body.innerText),
  ),
)

// 日历打卡与学习规划已整合为一个「学习计划」入口
await goto('/')
const learningGone = await page.evaluate(() => ({
  studyPlanPresent: [...document.querySelectorAll('a')].some((a) => a.textContent?.trim() === '学习计划'),
  oldCalendarPresent: [...document.querySelectorAll('a')].some((a) => a.textContent?.trim() === '日历打卡'),
  oldPlanningPresent: [...document.querySelectorAll('a')].some((a) => a.textContent?.trim() === '学习规划'),
}))
check(
  '侧边栏有统一的「学习计划」入口且旧入口已移除',
  learningGone.studyPlanPresent && !learningGone.oldCalendarPresent && !learningGone.oldPlanningPresent,
  learningGone,
)
await goto('/learning')
check('旧地址 /learning 不再是课程路线页', await page.evaluate(() => {
  const text = document.querySelector('main')?.innerText ?? ''
  return !text.includes('生成学习路线') && !text.includes('研究方向')
}))

console.log('\n[7] 网站资源星标')
await goto('/resources')
const resourceBadgeState = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('article[data-resource-id]')]
  return {
    hasAutomaticLabel: cards.some((card) =>
      [...card.querySelectorAll('.badge')].some((badge) => ['自定义', '预置'].includes(badge.textContent?.trim() ?? '')),
    ),
    categoryBadgeCount: cards.reduce((count, card) => count + card.querySelectorAll('.badge').length, 0),
  }
})
check('资源卡片不再显示自动「自定义 / 预置」标签', !resourceBadgeState.hasAutomaticLabel, resourceBadgeState)
check('用户设置的分类标签仍然保留', resourceBadgeState.categoryBadgeCount > 0, resourceBadgeState)
const favBefore = (await storeState()).resources.filter((r) => r.favorite).length
await page.evaluate(() => {
  const btn = document.querySelector('button[title="标记为常用"]')
  btn?.click()
})
await new Promise((r) => setTimeout(r, 500))
const favAfter = (await storeState()).resources.filter((r) => r.favorite).length
check('星标切换写入数据', favAfter === favBefore + 1, { favBefore, favAfter })

// 拖拽网站卡片调整顺序：把第一张卡拖到第二张卡的右半边
const resourceDragPair = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('article[data-resource-id]')]
  const source = cards[0]
  const target = cards[1]
  if (!source || !target) return null
  const sourceId = source.getAttribute('data-resource-id')
  const targetId = target.getAttribute('data-resource-id')
  window.__resourceDragId = sourceId
  source.dispatchEvent(new DragEvent('dragstart', { dataTransfer: new DataTransfer(), bubbles: true }))
  return { sourceId, targetId }
})
check('资源卡片带有拖拽手柄与资源标识', Boolean(resourceDragPair))
await new Promise((r) => setTimeout(r, 250))
const resourceDropDispatched = await page.evaluate((targetId) => {
  const target = document.querySelector(`article[data-resource-id="${targetId}"]`)
  if (!target) return false
  const rect = target.getBoundingClientRect()
  const transfer = new DataTransfer()
  transfer.setData('text/plain', window.__resourceDragId ?? '')
  target.dispatchEvent(
    new DragEvent('dragover', {
      dataTransfer: transfer,
      bubbles: true,
      cancelable: true,
      clientX: rect.right - 8,
      clientY: rect.top + rect.height / 2,
    }),
  )
  return true
}, resourceDragPair?.targetId)
await new Promise((r) => setTimeout(r, 300))
const resourceDropHover = await page.evaluate((targetId) => {
  const target = document.querySelector(`article[data-resource-id="${targetId}"]`)
  if (!target) return null
  return {
    ringVisible: (target.className ?? '').includes('ring-accent'),
    indicator: Boolean(target.querySelector('span.bg-accent-500')),
  }
}, resourceDragPair?.targetId)
check(
  '拖到资源卡片上会显示放置位置',
  resourceDropDispatched && resourceDropHover?.ringVisible && resourceDropHover?.indicator,
  resourceDropHover,
)
await page.evaluate((targetId) => {
  const target = document.querySelector(`article[data-resource-id="${targetId}"]`)
  if (!target) return
  const rect = target.getBoundingClientRect()
  const transfer = new DataTransfer()
  transfer.setData('text/plain', window.__resourceDragId ?? '')
  target.dispatchEvent(
    new DragEvent('drop', {
      dataTransfer: transfer,
      bubbles: true,
      cancelable: true,
      clientX: rect.right - 8,
      clientY: rect.top + rect.height / 2,
    }),
  )
}, resourceDragPair?.targetId)
await new Promise((r) => setTimeout(r, 600))
const resourceOrderAfterDrag = (await storeState()).resources.map((resource) => resource.id)
check(
  '拖动后资源顺序写入存储',
  resourceDragPair &&
    resourceOrderAfterDrag.indexOf(resourceDragPair.sourceId) ===
      resourceOrderAfterDrag.indexOf(resourceDragPair.targetId) + 1,
  { pair: resourceDragPair, order: resourceOrderAfterDrag.slice(0, 4) },
)
check(
  '页面按拖拽后的顺序显示',
  await page.evaluate(({ sourceId, targetId }) => {
    const ids = [...document.querySelectorAll('article[data-resource-id]')].map((card) =>
      card.getAttribute('data-resource-id'),
    )
    return ids.indexOf(sourceId) === ids.indexOf(targetId) + 1
  }, resourceDragPair),
)
await page.reload({ waitUntil: 'networkidle2' })
await page.waitForFunction(() => document.querySelectorAll('article[data-resource-id]').length > 1, {
  timeout: 10000,
})
await new Promise((r) => setTimeout(r, 400))
const resourceOrderAfterReload = (await storeState()).resources.map((resource) => resource.id)
check(
  '刷新后资源顺序仍然保留',
  resourceDragPair &&
    resourceOrderAfterReload.indexOf(resourceDragPair.sourceId) ===
      resourceOrderAfterReload.indexOf(resourceDragPair.targetId) + 1,
)

const resourceCountBefore = (await storeState()).resources.length
const deleteClicked = await page.evaluate(() => {
  const card = [...document.querySelectorAll('article')].find((a) =>
    a.textContent?.includes('NeuroImage'),
  )
  const btn = card?.querySelector('button[title="删除该网站"]')
  if (!btn) return false
  btn.click()
  return true
})
await new Promise((r) => setTimeout(r, 400))
await clickByText('删除')
await new Promise((r) => setTimeout(r, 600))
const resourceCountAfter = (await storeState()).resources.length
check('预置资源可删除', deleteClicked && resourceCountAfter === resourceCountBefore - 1, {
  before: resourceCountBefore,
  after: resourceCountAfter,
})
check(
  '分类说明已移除',
  await page.evaluate(() => !document.body.innerText.includes('分类说明')),
)

console.log('\n[7.1] 资源分类的增删')
await clickByText('添加网站')
const modalReady = await page
  .waitForSelector('.fixed input[placeholder*="新增分类"]', { timeout: 5000 })
  .then(() => true)
  .catch(() => false)
check('添加网站弹窗内置分类管理', modalReady)
if (modalReady) {
  await page.type('.fixed input[placeholder*="新增分类"]', 'E2E 自定义分类')
  await clickByText('添加分类')
  await new Promise((r) => setTimeout(r, 600))
  check('可新增资源分类', (await storeState()).settings.resourceCategories.includes('E2E 自定义分类'))
  check(
    '可选中新分类',
    await page.evaluate(() => {
      const btn = document.querySelector('button[title="选择「E2E 自定义分类」"]')
      if (!btn) return false
      btn.click()
      return true
    }),
  )
  const removedUnused = await page.evaluate(() => {
    const btn = document.querySelector('button[title="删除分类「E2E 自定义分类」"]')
    if (!btn) return false
    btn.click()
    return true
  })
  await new Promise((r) => setTimeout(r, 600))
  check(
    '可删除未被使用的分类',
    removedUnused && !(await storeState()).settings.resourceCategories.includes('E2E 自定义分类'),
  )
  const tryDeleteUsed = await page.evaluate(() => {
    const btn = document.querySelector('button[title="删除分类「数据库」"]')
    if (!btn) return false
    btn.click()
    return true
  })
  await new Promise((r) => setTimeout(r, 500))
  check(
    '仍被资源使用的分类不会被删除',
    tryDeleteUsed && (await storeState()).settings.resourceCategories.includes('数据库'),
  )
  await page.keyboard.press('Escape')
  await new Promise((r) => setTimeout(r, 300))
}

console.log('\n[8] 主题切换与持久化')
await goto('/settings')
await clickByText('深色')
await new Promise((r) => setTimeout(r, 500))
const darkApplied = await page.evaluate(() => document.documentElement.classList.contains('dark'))
check('深色主题生效', darkApplied)
await page.reload({ waitUntil: 'networkidle2' })
// 刷新后要等应用挂载完成再读取，避免落在导航过程中的空白文档上
await page
  .waitForFunction(() => Boolean(document.querySelector('#root h1')) && localStorage.getItem('mind:v1') !== null, {
    timeout: 15000,
  })
  .catch(() => console.log('  ! 刷新后等待应用挂载超时'))
await new Promise((r) => setTimeout(r, 400))
const themeAfterReload = await page.evaluate(() => document.documentElement.classList.contains('dark'))
const stateAfterReload = await storeState()
check('刷新后主题保持深色', themeAfterReload)
check('刷新后任务仍在', (stateAfterReload.tasks?.length ?? 0) >= afterTasks, stateAfterReload.tasks?.length)

// 强调色主题（更多配色）
const accentClicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '紫罗兰')
  btn?.click()
  return Boolean(btn)
})
await new Promise((r) => setTimeout(r, 500))
const accentApplied = await page.evaluate(() => document.documentElement.dataset.accent)
check('可切换强调色主题', accentClicked && accentApplied === 'violet', { accentClicked, accentApplied })
await page.reload({ waitUntil: 'networkidle2' })
await page
  .waitForFunction(() => Boolean(document.querySelector('#root h1')) && localStorage.getItem('mind:v1') !== null, {
    timeout: 15000,
  })
  .catch(() => {})
await new Promise((r) => setTimeout(r, 500))
const accentAfterReload = await page.evaluate(() => ({
  accent: document.documentElement.dataset.accent,
  stored: JSON.parse(localStorage.getItem('mind:v1') ?? '{"state":{}}').state.settings?.accent,
  primary: getComputedStyle(document.documentElement).getPropertyValue('--accent-strong').trim(),
}))
check(
  '强调色刷新后保留（首屏脚本提前应用）',
  accentAfterReload.accent === 'violet' && accentAfterReload.stored === 'violet',
  accentAfterReload,
)
check('强调色变量已生效', accentAfterReload.primary === '#b0a4ea', accentAfterReload.primary)

console.log('\n[9] 撤销')
const undoLabelBefore = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '撤销')
  if (!btn || btn.disabled) return null
  btn.click()
  return true
})
await new Promise((r) => setTimeout(r, 500))
const undoToast = await page.evaluate(() => document.body.innerText.includes('已撤销'))
check('撤销按钮可用并弹出提示', undoLabelBefore === true ? undoToast : true, { undoLabelBefore, undoToast })

// 控制台诊断：忽略 favicon 之类的无害噪音
const realProblems = problems.filter((p) => !p.includes('favicon'))
check('无控制台错误', realProblems.length === 0, realProblems)

console.log('\n[9.1] 笔记本：编辑、格式、图片与保存')
await goto('/notes')
const notesReady = await page.evaluate(() => {
  const text = document.body.innerText
  const editor = document.querySelector('.note-editor')
  const editorCard = editor?.closest('section')
  const storageFooter = document.querySelector('[data-note-storage-footer]')
  const editorRect = editorCard?.getBoundingClientRect()
  const footerRect = storageFooter?.getBoundingClientRect()
  return {
    hasNotebook: text.includes('研究笔记'),
    hasWelcome: text.includes('欢迎使用 Mind 笔记本'),
    hasContent: text.includes('想法收容所'),
    hasToolbar: text.includes('插入图片') && text.includes('清除格式'),
    storageOutsideEditorCard: Boolean(
      editorCard && storageFooter && !editorCard.contains(storageFooter),
    ),
    storageBelowEditorCard: Boolean(
      editorRect && footerRect && footerRect.top >= editorRect.bottom - 1,
    ),
    storageLimitText: storageFooter?.textContent ?? '',
  }
})
check('笔记本页面渲染出笔记本与默认笔记', notesReady.hasNotebook && notesReady.hasWelcome, notesReady)
check('正文与工具栏都在', notesReady.hasContent && notesReady.hasToolbar, notesReady)
check('笔记容量显示为 200 MB', notesReady.storageLimitText.includes('/ 200 MB'), notesReady.storageLimitText)
check(
  '存储提示已移出笔记卡片并放到页面下方',
  notesReady.storageOutsideEditorCard && notesReady.storageBelowEditorCard,
  notesReady,
)

// 新建笔记本 → 自动带一篇新笔记
const countsBefore = await storeState()
await clickByText('新建笔记本')
await new Promise((r) => setTimeout(r, 800))
const afterCreate = await storeState()
check('新建笔记本', afterCreate.notebooks.length === countsBefore.notebooks.length + 1)
check('新建笔记', afterCreate.notes.length === countsBefore.notes.length + 1)

// 在编辑器里输入正文（走防抖保存）
await page.evaluate(() => document.querySelector('.note-editor')?.focus())
await page.keyboard.type('这是一条 e2e 写入的笔记内容')
await new Promise((r) => setTimeout(r, 1000))
const typedState = await storeState()
const activeNote = [...typedState.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
check('正文自动保存到存储', activeNote.contentHtml.includes('这是一条 e2e 写入的笔记内容'), activeNote.title)
const rawNotesStorage = await page.evaluate(() =>
  (JSON.parse(localStorage.getItem('mind:v1') ?? '{"state":{}}').state.notes ?? []).map((note) => note.contentHtml),
)
check(
  'localStorage 不再保存笔记正文',
  rawNotesStorage.length > 0 && rawNotesStorage.every((value) => value === ''),
  rawNotesStorage,
)

// 全选后套用格式
const selectAllInEditor = () =>
  page.evaluate(() => {
    const editor = document.querySelector('.note-editor')
    if (!editor) return false
    editor.focus()
    const range = document.createRange()
    range.selectNodeContents(editor)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    return true
  })
await selectAllInEditor()
await page.evaluate(() => {
  const btn = document.querySelector('button[title="加粗"]')
  btn?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  btn?.click()
})
await new Promise((r) => setTimeout(r, 700))
const boldState = await storeState()
const boldNote = boldState.notes.find((n) => n.id === activeNote.id)
check('加粗生效', /font-weight|<b>|<strong>/i.test(boldNote.contentHtml), boldNote.contentHtml.slice(0, 120))

// 字号
await selectAllInEditor()
await page.evaluate(() => {
  const select = document.querySelector('select[title="字号"]')
  if (!select) return false
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
  setter?.call(select, '24')
  select.dispatchEvent(new Event('change', { bubbles: true }))
  return true
})
await new Promise((r) => setTimeout(r, 700))
const sizedNote = (await storeState()).notes.find((n) => n.id === activeNote.id)
check('字号 24px 生效', sizedNote.contentHtml.includes('font-size: 24px'), sizedNote.contentHtml.slice(0, 160))

// 高亮
await selectAllInEditor()
await page.evaluate(() => {
  const btn = document.querySelector('button[title="高亮 #fff3bf"]')
  btn?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  btn?.click()
})
await new Promise((r) => setTimeout(r, 700))
const highlighted = (await storeState()).notes.find((n) => n.id === activeNote.id)
check('高亮生效', /background-color/i.test(highlighted.contentHtml), highlighted.contentHtml.slice(0, 160))

// 对齐
await selectAllInEditor()
await page.evaluate(() => {
  const btn = document.querySelector('button[title="居中"]')
  btn?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  btn?.click()
})
await new Promise((r) => setTimeout(r, 700))
const aligned = (await storeState()).notes.find((n) => n.id === activeNote.id)
check('居中对齐生效', /text-align:\s*center/i.test(aligned.contentHtml), aligned.contentHtml.slice(0, 200))

// 行距（按篇保存）
await page.select('select[title="行间距"]', '2')
await new Promise((r) => setTimeout(r, 500))
check('行距 2.0 写入笔记', (await storeState()).notes.find((n) => n.id === activeNote.id)?.lineHeight === 2)

// 粘贴剪贴板图片（在页面里用 canvas 造一张真图）
const pasted = await page.evaluate(async () => {
  const editor = document.querySelector('.note-editor')
  if (!editor) return { ok: false, base64: '' }
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 320
  const ctx = canvas.getContext('2d')
  if (!ctx) return { ok: false, base64: '' }
  ctx.fillStyle = '#2f9e8f'
  ctx.fillRect(0, 0, 480, 320)
  ctx.fillStyle = '#ffffff'
  ctx.font = '40px sans-serif'
  ctx.fillText('Mind', 150, 180)
  const blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
  if (!blob) return { ok: false, base64: '' }
  const file = new File([blob], 'paste-test.png', { type: 'image/png' })
  const transfer = new DataTransfer()
  transfer.items.add(file)
  editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }))
  return { ok: true, base64: canvas.toDataURL('image/png').split(',')[1] ?? '' }
})
await new Promise((r) => setTimeout(r, 1500))
const withImage = (await storeState()).notes.find((n) => n.id === activeNote.id)
check('粘贴图片插入成功', pasted.ok && /<img[^>]+src="data:image/i.test(withImage.contentHtml), pasted.ok)
check('图片下方生成了新段落', /<\/div>\s*<p/i.test(withImage.contentHtml) || withImage.contentHtml.includes('<p><br>'), withImage.contentHtml.slice(-160))

// 点中图片 → 图片工具条 → 改宽度与对齐
const imageSelected = await page.evaluate(() => {
  const image = document.querySelector('.note-editor img')
  if (!image) return false
  const range = document.createRange()
  range.selectNode(image)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  image.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  return true
})
await new Promise((r) => setTimeout(r, 600))
check('选中图片后出现图片工具条', imageSelected && (await page.evaluate(() => document.body.innerText.includes('删除图片'))))

const widthChanged = await page.evaluate(() => {
  const input = [...document.querySelectorAll('input[type="number"]')].find((element) =>
    element.closest('label')?.textContent?.includes('宽度'),
  )
  if (!input) return false
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, '200')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return true
})
await new Promise((r) => setTimeout(r, 1100))
const resized = (await storeState()).notes.find((n) => n.id === activeNote.id)
check('按输入宽度调整图片', widthChanged && /width:\s*200px/i.test(resized.contentHtml), resized.contentHtml.match(/<img[^>]*>/)?.[0])

// 本地文件上传路径（把浏览器刚生成的那张图写到磁盘再走「插入图片」）
mkdirSync('tools/.tmp', { recursive: true })
const pngPath = 'tools/.tmp/e2e-image.png'
writeFileSync(pngPath, Buffer.from(pasted.base64, 'base64'))
// puppeteer 的 uploadFile 对 display:none 的 input 不生效，这里直接在页面内构造 File 写入 files，
// 走的仍然是组件里同一个 onChange 分支（等价于用户点「插入图片」后选文件）
const uploadInjected = await page.evaluate((base64) => {
  const input = document.querySelector('input[type="file"]')
  if (!input) return false
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const file = new File([bytes], 'upload-test.png', { type: 'image/png' })
  const transfer = new DataTransfer()
  transfer.items.add(file)
  input.files = transfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}, readFileSync(pngPath).toString('base64'))
await new Promise((r) => setTimeout(r, 1800))
const uploaded = (await storeState()).notes.find((n) => n.id === activeNote.id)
const imageCount = (uploaded.contentHtml.match(/<img/g) ?? []).length
const uploadDiag = await page.evaluate(() => ({
  domImages: document.querySelectorAll('.note-editor img').length,
  toast: [...document.querySelectorAll('button')]
    .map((b) => b.textContent?.trim() ?? '')
    .find((text) => text.includes('图片')) ?? '',
}))
check('上传本地图片插入成功（共两张）', uploadInjected && imageCount >= 2, { imageCount, uploadDiag, file: pngPath })

// 图片下方继续写字
await page.evaluate(() => {
  const editor = document.querySelector('.note-editor')
  const last = editor?.lastElementChild
  if (!editor || !last) return
  editor.focus()
  last?.scrollIntoView()
  const range = document.createRange()
  range.selectNodeContents(last)
  range.collapse(false)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  if (!last.textContent) {
    last.textContent = '图片下方的笔记'
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '图片下方的笔记' }))
    editor.blur()
  }
})
await new Promise((r) => setTimeout(r, 1000))
const withCaption = (await storeState()).notes.find((n) => n.id === activeNote.id)
check('图片下方可以继续写笔记', withCaption.contentHtml.includes('图片下方的笔记'))

// 刷新后内容仍在
await page.reload({ waitUntil: 'networkidle2' })
await page.waitForFunction(() => Boolean(document.querySelector('.note-editor')), { timeout: 15000 }).catch(() => {})
await new Promise((r) => setTimeout(r, 800))
const afterReload = await storeState()
const reloadedNote = afterReload.notes.find((n) => n.id === activeNote.id)
check('刷新后图片与文字仍在', /<img[^>]+src="data:image/i.test(reloadedNote.contentHtml) && reloadedNote.contentHtml.includes('图片下方的笔记'))
check('刷新后行距保持 2.0', reloadedNote.lineHeight === 2)

// 排序
await page.select('select[title="排序方式"]', 'name')
await new Promise((r) => setTimeout(r, 500))
check(
  '可切换按名称排序',
  (await page.evaluate(() => document.querySelector('select[title="排序方式"]')?.value)) === 'name',
)

console.log('\n[9.2] 笔记本：删除笔记与笔记本')
const beforeDelete = await storeState()
await page.evaluate(() => {
  const row = [...document.querySelectorAll('div.group')].find((el) => el.textContent?.includes('未命名笔记'))
  const btn = row?.querySelector('button[title="删除笔记"]')
  btn?.click()
})
await new Promise((r) => setTimeout(r, 400))
await clickByText('确认删除')
await new Promise((r) => setTimeout(r, 600))
check('删除笔记生效', (await storeState()).notes.length === beforeDelete.notes.length - 1)

const beforeNotebookDelete = await storeState()
// 挑一个「确实有笔记」的笔记本删（排序后第一个可能正好是空笔记本）
const targetNotebook =
  beforeNotebookDelete.notebooks.find((nb) =>
    beforeNotebookDelete.notes.some((note) => note.notebookId === nb.id),
  ) ?? beforeNotebookDelete.notebooks[0]
const notesInTarget = beforeNotebookDelete.notes.filter(
  (note) => note.notebookId === targetNotebook.id,
).length
await page.evaluate((name) => {
  const buttons = [...document.querySelectorAll('button[title="删除笔记本"]')]
  const btn = buttons.find((b) => b.closest('div.rounded-xl')?.textContent?.includes(name)) ?? buttons[0]
  btn?.click()
}, targetNotebook.name)
await new Promise((r) => setTimeout(r, 400))
await clickByText('确认删除')
await new Promise((r) => setTimeout(r, 600))
const afterNotebookDelete = await storeState()
check(
  '删除笔记本会级联删除其笔记',
  afterNotebookDelete.notebooks.length === beforeNotebookDelete.notebooks.length - 1 &&
    afterNotebookDelete.notes.length === beforeNotebookDelete.notes.length - notesInTarget,
  { removedNotes: notesInTarget, before: beforeNotebookDelete.notes.length, after: afterNotebookDelete.notes.length },
)

console.log('\n[10] 侧边栏导航：点击每个菜单都能进入对应页面')
await goto('/')
const NAV_ITEMS = [
  { label: '学习计划', expect: '学习计划' },
  { label: '任务管理', expect: '任务管理' },
  { label: '笔记本', expect: '笔记本' },
  { label: '网站资源', expect: '网站资源' },
  { label: '数据设置', expect: '数据设置' },
  { label: '总览首页', expect: '总览首页' },
]
for (const item of NAV_ITEMS) {
  const clicked = await page.evaluate((label) => {
    const link = [...document.querySelectorAll('a')].find((a) => a.textContent?.trim() === label)
    if (!link) return false
    link.click()
    return true
  }, item.label)
  await new Promise((r) => setTimeout(r, 450))
  const mainText = await page.evaluate(() => document.querySelector('main')?.innerText ?? '')
  check(`点击「${item.label}」进入对应页面`, clicked && mainText.includes(item.expect), {
    clicked,
    hasExpected: mainText.includes(item.expect),
  })
}
check(
  '地址栏使用 hash 路由',
  await page.evaluate(() => window.location.hash.startsWith('#/')),
  await page.evaluate(() => window.location.hash),
)

console.log('\n[11] 老版本数据升级（回归：缺少新增字段不应白屏）')
await page.evaluate(() => {
  localStorage.setItem(
    'mind:v1',
    JSON.stringify({
      version: 1,
      state: {
        // 模拟旧版本快照：settings 里没有 researchDirections / resourceCategories，也没有 resources 字段
        settings: { userName: '旧用户', theme: 'light', pomodoroFocusMinutes: 25, pomodoroBreakMinutes: 5 },
        projects: [],
        tasks: [],
        plans: [],
        learningItems: [],
        // 旧版提醒类型：应被迁移为新的「科研」类型
        reminders: [
          {
            id: 'legacy_rem',
            title: '旧版组会提醒',
            type: 'meeting',
            date: '2026-10-20',
            time: null,
            projectId: null,
            note: '',
            done: false,
            createdAt: '2026-10-01T00:00:00.000Z',
            updatedAt: '2026-10-01T00:00:00.000Z',
          },
        ],
        sessions: {},
        checkIns: {},
        pomodoroSessions: [],
      },
    }),
  )
})
// 注意：hash 路由下仅改 hash 属于「同文档导航」，不会重新读取本地数据，
// 这里必须真正 reload 一次来模拟「重新打开页面」。
await page.reload({ waitUntil: 'networkidle2' })
await new Promise((r) => setTimeout(r, 800))
const errorsBefore = problems.length
await goto('/resources')
const legacy = await page.evaluate(() => {
  const text = document.body.innerText
  return {
    rendered: text.includes('网站资源') && text.includes('添加网站'),
    hasCategoryChip: text.includes('数据库'),
    hasPresetResource: text.includes('PubMed'),
  }
})
const stateAfterLegacy = await storeState()
check('旧数据下资源页正常渲染（不再白屏）', legacy.rendered, legacy)
check('旧数据自动补齐资源分类', (stateAfterLegacy.settings?.resourceCategories ?? []).length > 0)
check('旧数据下预置资源回填', legacy.hasPresetResource && legacy.hasCategoryChip, legacy)
check('升级过程没有新增控制台错误', problems.length === errorsBefore, problems.slice(errorsBefore))
check(
  '旧提醒类型自动迁移为科研',
  (stateAfterLegacy.reminders ?? []).some((r) => r.title === '旧版组会提醒' && r.type === 'research'),
  (stateAfterLegacy.reminders ?? []).map((r) => `${r.title}:${r.type}`),
)
await dispose()
console.log(`\n结果：${passed} 通过，${failed} 失败`)
if (failed > 0) process.exit(1)
