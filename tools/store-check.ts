/**
 * 数据层冒烟测试（无需浏览器）：
 *   node_modules/.bin/esbuild tools/store-check.ts --bundle --platform=node --format=esm \
 *     --outfile=tools/.store-check.mjs && node tools/.store-check.mjs
 *
 * 覆盖：任务 CRUD、完成打卡联动、重复任务生成、时段打卡、考勤打卡、
 * 番茄钟结算、学习路线生成与排入日历、导入导出、撤销、清空。
 */
import './node-shims'
import { selectResourceCategories, useWorkspaceStore } from '../src/store/workspace'
import { LEARNING_TEMPLATES, RESEARCH_DIRECTIONS, getTemplate } from '../src/data/seed'
import {
  buildHeatmap,
  checkInStreak,
  dailySeries,
  isCompletedExpired,
  learningProgress,
  projectBreakdown,
  projectCompletionSeries,
} from '../src/lib/stats'
import { addDays, fromISODate, isoWeekLabel, monthMatrix, startOfWeek, todayISO, weekDays } from '../src/lib/date'
import { buildFocusSummaries, focusColorForTask } from '../src/lib/focus'
import { nextOccurrence } from '../src/lib/repeat'
import { isHexColor, migrateReminderType, resolveProjectColor } from '../src/lib/utils'
import { NOTE_BODY_LIMIT_BYTES, isNoteBodyWithinLimit } from '../src/data/noteBodies'

let passed = 0
let failed = 0

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${name}`)
  } else {
    failed += 1
    console.log(`  ✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail))
  }
}

const store = useWorkspaceStore
const get = () => store.getState()
const today = todayISO()

console.log('\n[1] 初始数据')
check('预置资源已载入', get().resources.length >= 30, get().resources.length)
check('初始任务存在', get().tasks.length >= 3, get().tasks.length)
check('设置默认番茄钟 25/5', get().settings.pomodoroFocusMinutes === 25 && get().settings.pomodoroBreakMinutes === 5)
check('默认强调色为藏青', get().settings.accent === 'navy', get().settings.accent)

console.log('\n[2] 任务 CRUD 与完成打卡联动')
const taskId = get().createTask({ title: '冒烟测试任务', scheduledDate: today, slot: 'afternoon', dueDate: today })
check('任务创建成功', get().tasks.some((t) => t.id === taskId))
get().updateTask(taskId, { estimatedMinutes: 60, linkedRefs: ['测试'] })
check('任务更新生效', get().tasks.find((t) => t.id === taskId)?.estimatedMinutes === 60)
get().toggleTaskDone(taskId)
check('任务状态变为 done', get().tasks.find((t) => t.id === taskId)?.status === 'done')
check('完成任务后写入当日打卡历史', (get().checkIns[today]?.completedTaskIds ?? []).includes(taskId))
check('completedAt 已记录', Boolean(get().tasks.find((t) => t.id === taskId)?.completedAt))
get().toggleTaskDone(taskId)
check('取消完成后从打卡历史移除', !(get().checkIns[today]?.completedTaskIds ?? []).includes(taskId))

console.log('\n[3] 排期拖拽与时段')
get().moveTask(taskId, addDays(today, 1), 'evening')
const moved = get().tasks.find((t) => t.id === taskId)
check('任务移动日期与时段', moved?.scheduledDate === addDays(today, 1) && moved?.slot === 'evening')
get().setSessionStatus(today, 'morning', 'done')
check('时段打卡状态记录', get().sessions[`${today}::morning`]?.status === 'done')
check('时段打卡写时间戳', Boolean(get().sessions[`${today}::morning`]?.checkedInAt))

console.log('\n[4] 考勤打卡')
get().quickCheckIn('work_start')
get().quickCheckIn('work_end')
get().quickCheckIn('work_start')
check('上工/下工各记录一次', get().checkIns[today]?.attendance.length === 2, get().checkIns[today]?.attendance.length)
get().quickCheckIn('leave')
check('请假可重复记录', get().checkIns[today]?.attendance.length === 3)
const attId = get().checkIns[today]?.attendance[2]?.id
get().removeAttendance(today, attId)
check('删除打卡记录', get().checkIns[today]?.attendance.length === 2)

console.log('\n[5] 重复任务')
get().createTask({
  title: '每周组会准备',
  scheduledDate: today,
  slot: 'morning',
  repeat: { frequency: 'weekly', daysOfWeek: [1, 4] },
})
const weeklyInstances = get().tasks.filter((t) => t.title === '每周组会准备')
check('每周重复：创建时就在日历上铺开多个实例', weeklyInstances.length >= 3, weeklyInstances.length)
check(
  '每周重复：开始之后的实例都落在周一或周四',
  weeklyInstances
    .filter((t) => (t.scheduledDate ?? '') > today)
    .every((t) => [1, 4].includes(fromISODate(t.scheduledDate as string).getDay())),
  weeklyInstances.map((t) => t.scheduledDate),
)
check(
  '每周重复：包含今天之后的日期（不用先完成）',
  weeklyInstances.some((t) => (t.scheduledDate ?? '') > today),
  weeklyInstances.map((t) => t.scheduledDate),
)
check('nextOccurrence 每 3 天', nextOccurrence({ frequency: 'custom', intervalDays: 3 }, '2026-01-01') === '2026-01-04')
check('until 之后不再重复', nextOccurrence({ frequency: 'daily', until: '2026-01-01' }, '2026-01-01') === null)

console.log('\n[6] 番茄钟结算')
const focusTask = get().tasks.find((t) => t.status !== 'done')
if (focusTask) {
  get().setPomodoro({ taskId: focusTask.id, mode: 'focus', status: 'running', remainingSeconds: 1, startedAt: today })
  const minutesBefore = get().checkIns[today]?.focusMinutes ?? 0
  const actualBefore = focusTask.actualMinutes
  get().finishPomodoroRound('finished')
  check('专注分钟写入当日打卡', (get().checkIns[today]?.focusMinutes ?? 0) === minutesBefore + 25, get().checkIns[today]?.focusMinutes)
  check('专注分钟累加到任务实际用时', get().tasks.find((t) => t.id === focusTask.id)?.actualMinutes === actualBefore + 25)
  check('生成番茄钟记录', get().pomodoroSessions.length === 1)
  check('专注结束后自动切到休息', get().pomodoro.mode === 'break')
}

console.log('\n[6.1] 任务专注计时与每日记录')
check('初始任务专注记录为空', get().taskFocusSessions.length === 0)
const taskFocusTask = get().tasks.find((task) => task.status !== 'done')
if (taskFocusTask) {
  const actualBeforeFocus = taskFocusTask.actualMinutes
  get().toggleTaskFocus(taskFocusTask.id)
  check(
    '点击任务开始专注',
    get().taskFocusTimer.status === 'running' && get().taskFocusTimer.taskId === taskFocusTask.id,
    get().taskFocusTimer,
  )
  store.setState({
    taskFocusTimer: {
      status: 'running',
      taskId: taskFocusTask.id,
      date: today,
      startedAt: new Date(Date.now() - 125_000).toISOString(),
    },
  })
  get().toggleTaskFocus(taskFocusTask.id)
  const focusRecord = get().taskFocusSessions[0]
  check('再次点击停止并生成今日专注记录', Boolean(focusRecord && focusRecord.date === today), focusRecord)
  check('专注记录保留任务与项目信息', focusRecord?.taskId === taskFocusTask.id && focusRecord?.taskTitle === taskFocusTask.title)
  check('专注秒数按真实计时累计', (focusRecord?.durationSeconds ?? 0) >= 120, focusRecord?.durationSeconds)
  check(
    '专注分钟累加到任务历史实际用时',
    (get().tasks.find((task) => task.id === taskFocusTask.id)?.actualMinutes ?? 0) >= actualBeforeFocus + 2,
  )
  check('停止后计时器回到空闲', get().taskFocusTimer.status === 'idle')

  const summaries = buildFocusSummaries(
    get().tasks,
    get().taskFocusSessions,
    get().taskFocusTimer,
    get().projects,
    today,
    Date.now(),
  )
  check('今日专注汇总包含该任务', summaries.some((item) => item.taskId === taskFocusTask.id), summaries)
  get().updateTask(taskFocusTask.id, { title: '更新后的专注任务标题' })
  const renamedSummaries = buildFocusSummaries(
    get().tasks,
    get().taskFocusSessions,
    get().taskFocusTimer,
    get().projects,
    today,
    Date.now(),
  )
  check(
    '任务改名后专注汇总同步显示新标题',
    renamedSummaries.some(
      (item) => item.taskId === taskFocusTask.id && item.taskTitle === '更新后的专注任务标题',
    ),
    renamedSummaries,
  )

  const projectTaskGroup = get().tasks.filter(
    (task) => task.projectId && task.projectId === get().projects[0]?.id,
  )
  if (projectTaskGroup.length >= 2) {
    check(
      '同项目不同任务使用不同深浅的项目色',
      focusColorForTask(projectTaskGroup[0], get().tasks, get().projects) !==
        focusColorForTask(projectTaskGroup[1], get().tasks, get().projects),
      projectTaskGroup.slice(0, 2).map((task) => focusColorForTask(task, get().tasks, get().projects)),
    )
  }
  const unassignedTasks = get().tasks.filter((task) => !task.projectId)
  if (unassignedTasks.length >= 2) {
    check(
      '未归属项目的任务统一使用同一种颜色',
      focusColorForTask(unassignedTasks[0], get().tasks, get().projects) ===
        focusColorForTask(unassignedTasks[1], get().tasks, get().projects),
    )
  }
}

const manualFocusTaskId = get().createTask({
  title: '手动清空专注测试',
  scheduledDate: today,
  slot: 'afternoon',
  dueDate: today,
})
get().toggleTaskFocus(manualFocusTaskId)
store.setState({
  taskFocusTimer: {
    status: 'running',
    taskId: manualFocusTaskId,
    date: today,
    startedAt: new Date(Date.now() - 65_000).toISOString(),
  },
})
get().toggleTaskFocus(manualFocusTaskId)
check(
  '测试任务已有专注记录',
  get().taskFocusSessions.some((session) => session.taskId === manualFocusTaskId),
)
get().deleteTaskFocus(manualFocusTaskId)
check(
  '手动清空专注记录但保留任务',
  get().tasks.some((task) => task.id === manualFocusTaskId) &&
    !get().taskFocusSessions.some((session) => session.taskId === manualFocusTaskId),
)

const deletedFocusTaskId = get().createTask({
  title: '删除任务专注联动测试',
  scheduledDate: today,
  slot: 'evening',
  dueDate: today,
})
get().toggleTaskFocus(deletedFocusTaskId)
store.setState({
  taskFocusTimer: {
    status: 'running',
    taskId: deletedFocusTaskId,
    date: today,
    startedAt: new Date(Date.now() - 65_000).toISOString(),
  },
})
get().toggleTaskFocus(deletedFocusTaskId)
get().deleteTask(deletedFocusTaskId)
const summariesAfterTaskDelete = buildFocusSummaries(
  get().tasks,
  get().taskFocusSessions,
  get().taskFocusTimer,
  get().projects,
  today,
  Date.now(),
)
check(
  '删除任务后专注记录自动移除',
  !get().taskFocusSessions.some((session) => session.taskId === deletedFocusTaskId) &&
    !summariesAfterTaskDelete.some((item) => item.taskId === deletedFocusTaskId),
)

console.log('\n[7] 学习规划')
const stageCounts = RESEARCH_DIRECTIONS.map((direction) => ({
  direction,
  stages: new Set(LEARNING_TEMPLATES[direction].map((item) => item.stage)).size,
}))
check('所有方向模板都覆盖四个阶段', stageCounts.every((s) => s.stages === 4), stageCounts)
get().createPlanFromDirections('脑成像（fMRI / EEG / MEG / fNIRS）')
const plan = get().plans[0]
const planItems = get().learningItems.filter((i) => i.planId === plan.id)
check('生成学习计划', Boolean(plan))
check('生成学习条目', planItems.length >= 6, planItems.length)
check('覆盖四个阶段', new Set(planItems.map((i) => i.stage)).size === 4)
const firstItem = planItems[0]
get().setLearningStatus(firstItem.id, 'done')
check('学习条目可标记完成', get().learningItems.find((i) => i.id === firstItem.id)?.status === 'done')
check('完成时间已记录', Boolean(get().learningItems.find((i) => i.id === firstItem.id)?.completedAt))
const secondItem = planItems[1]
const tasksBefore = get().tasks.length
get().scheduleLearningItem(secondItem.id, addDays(today, 2), 'afternoon')
check('学习条目排入日历生成任务', get().tasks.length === tasksBefore + 1)
check('任务与学习条目互相关联', Boolean(get().tasks.find((t) => t.learningItemId === secondItem.id)))
check('学习条目状态改为学习中', get().learningItems.find((i) => i.id === secondItem.id)?.status === 'learning')

// 自定义研究方向：走通用模板，仍要生成完整的四阶段路线
get().updateSettings({ researchDirections: [...get().settings.researchDirections, 'MEG 时频分析'] })
check('可添加自定义研究方向', get().settings.researchDirections.includes('MEG 时频分析'))
const customTemplate = getTemplate('MEG 时频分析')
check('自定义方向使用通用模板', customTemplate.length >= 6, customTemplate.length)
check('通用模板覆盖四个阶段', new Set(customTemplate.map((i) => i.stage)).size === 4)
const plansBefore = get().plans.length
get().createPlanFromDirections('MEG 时频分析')
const customPlan = get().plans[get().plans.length - 1]
check('自定义方向可生成计划', get().plans.length === plansBefore + 1)
check(
  '自定义方向计划含条目',
  get().learningItems.filter((i) => i.planId === customPlan.id).length === customTemplate.length,
)
get().updateSettings({
  researchDirections: get().settings.researchDirections.filter((d) => d !== 'MEG 时频分析'),
})
check('可删除研究方向', !get().settings.researchDirections.includes('MEG 时频分析'))
check('删除方向不影响已生成计划', get().plans.some((p) => p.id === customPlan.id))

console.log('\n[7.1] 资源删除（含预置资源）')
const builtinResource = get().resources.find((r) => r.builtin)
const resourceCount = get().resources.length
get().deleteResource(builtinResource!.id)
check('预置资源可删除', get().resources.length === resourceCount - 1)
get().undo()
check('撤销可恢复被删资源', get().resources.length === resourceCount)

console.log('\n[7.2] 资源分类的增删')
const presetCategories = get().settings.resourceCategories
check('初始分类为 6 个预置项', presetCategories.length === 6, presetCategories)
get().updateSettings({ resourceCategories: [...presetCategories, '数据分析工具'] })
check('可添加分类', get().settings.resourceCategories.includes('数据分析工具'))
check('分类列表包含新分类', selectResourceCategories(get()).includes('数据分析工具'))
get().updateSettings({
  resourceCategories: get().settings.resourceCategories.filter((c) => c !== '数据分析工具'),
})
check('可删除未被使用的分类', !get().settings.resourceCategories.includes('数据分析工具'))
get().createResource({ name: '测试入口', url: 'https://example.com', category: '自建分类' })
check('新添加的资源排在最前面', get().resources[0]?.name === '测试入口', get().resources.slice(0, 3).map((r) => r.name))
check(
  '资源自带的新分类会进入分类列表',
  selectResourceCategories(get()).includes('自建分类'),
  selectResourceCategories(get()),
)
check('分类列表不重复', new Set(selectResourceCategories(get())).size === selectResourceCategories(get()).length)
const movableResource = get().resources[0]
const moveTarget = get().resources[2]
get().moveResource(movableResource.id, moveTarget.id, 'after')
const afterMoveOrder = get().resources.map((resource) => resource.id)
check(
  '资源可以拖到目标后面',
  afterMoveOrder.indexOf(movableResource.id) === afterMoveOrder.indexOf(moveTarget.id) + 1,
  afterMoveOrder.slice(0, 4),
)
get().moveResource(movableResource.id, moveTarget.id, 'before')
const beforeMoveOrder = get().resources.map((resource) => resource.id)
check(
  '资源可以拖到目标前面',
  beforeMoveOrder.indexOf(movableResource.id) === beforeMoveOrder.indexOf(moveTarget.id) - 1,
  beforeMoveOrder.slice(0, 4),
)

console.log('\n[8] 提醒与项目')
get().createReminder({ title: '投稿截止测试', type: 'research', date: addDays(today, 3), time: '23:59' })
check('提醒创建成功', get().reminders.some((r) => r.title === '投稿截止测试'))
get().createReminder({ title: '晚跑测试', type: 'sport', date: addDays(today, 1) })
check('提醒可设为运动类型', get().reminders.some((r) => r.title === '晚跑测试' && r.type === 'sport'))
check('旧类型「组会」迁移为科研', migrateReminderType('meeting') === 'research')
check('旧类型「投稿截止」迁移为科研', migrateReminderType('submission') === 'research')
check('旧类型「自定义」迁移为活动', migrateReminderType('custom') === 'activity')
check('新类型保持不变', migrateReminderType('sport') === 'sport' && migrateReminderType('study') === 'study')
const projectId = get().upsertProject({ name: '冒烟测试项目', code: 'SMOKE', color: 'teal' })
check('项目创建成功', get().projects.some((p) => p.id === projectId))
get().deleteProject(projectId)
check('删除项目后任务解绑', get().tasks.every((t) => t.projectId !== projectId))

console.log('\n[9] 撤销')
const titleBefore = get().tasks.find((t) => t.id === taskId)?.title
get().updateTask(taskId, { title: '被撤销的标题' })
check('更新生效', get().tasks.find((t) => t.id === taskId)?.title === '被撤销的标题')
get().undo()
check('撤销恢复原标题', get().tasks.find((t) => t.id === taskId)?.title === titleBefore)
const undoCountBefore = get().undoStack.length
get().toggleResourceFavorite(get().resources[0].id)
get().undo()
check('撤销后栈减少', get().undoStack.length === undoCountBefore, {
  before: undoCountBefore,
  after: get().undoStack.length,
})

console.log('\n[10] 导入 / 导出 / 清空')
const exported = JSON.stringify({ version: 1, data: { ...get(), undoStack: undefined } })
const taskCountBefore = get().tasks.length
get().importData(JSON.parse(exported).data)
check('导入后任务数一致', get().tasks.length === taskCountBefore, {
  before: taskCountBefore,
  after: get().tasks.length,
})
get().clearAll()
check('清空后任务为 0', get().tasks.length === 0)
check('清空后保留预置资源', get().resources.length >= 30, get().resources.length)
check('清空后保留用户设置', get().settings.pomodoroFocusMinutes === 25)
get().resetAll()
check('恢复示例数据', get().tasks.length >= 3)

console.log('\n[11] 统计与日期工具')
const s = get()
const matrix = monthMatrix(today)
check('月矩阵 6×7', matrix.length === 6 && matrix.every((row) => row.length === 7))
check('周视图 7 天', weekDays(today).length === 7)
check('周起点为周一', new Date(`${startOfWeek(today)}T00:00:00`).getDay() === 1)
check('isoWeekLabel 格式', /^\d{4}-W\d{2}$/.test(isoWeekLabel(today)), isoWeekLabel(today))
const heat = buildHeatmap(s.tasks, s.checkIns, addDays(startOfWeek(today), -7 * 5), 6)
check('热力图 6 列 × 7 行', heat.length === 6 && heat.every((c) => c.cells.length === 7))
check('热力图 level 在 0-4', heat.every((c) => c.cells.every((cell) => cell.level >= 0 && cell.level <= 4)))
check('连续打卡为非负整数', Number.isInteger(checkInStreak(s.tasks, s.checkIns)) && checkInStreak(s.tasks, s.checkIns) >= 0)
check('14 天序列长度', dailySeries(s.tasks, s.checkIns, 14).length === 14)
check('学习进度 8 周', learningProgress(s.learningItems, 'week', 8).length === 8)
check('学习进度 6 月', learningProgress(s.learningItems, 'month', 6).length === 6)

console.log('\n[12] 项目进度：分布与进度曲线')
const focusProjectId = get().projects[0].id
const projectTasks = get().tasks.filter((t) => t.projectId === focusProjectId)
const emptyBreakdown = projectBreakdown(get().tasks, focusProjectId)
check('项目分布统计已生成', emptyBreakdown.total === projectTasks.length, emptyBreakdown)
check('进度率在 0-100 之间', emptyBreakdown.rate >= 0 && emptyBreakdown.rate <= 100, emptyBreakdown.rate)
check(
  '剩余预计时长只统计未完成任务',
  emptyBreakdown.remainingMinutes ===
    projectTasks
      .filter((t) => t.status !== 'done' && t.status !== 'skipped')
      .reduce((sum, t) => sum + t.estimatedMinutes, 0),
)

// 完成一条任务 → 进度推进
const target = projectTasks.find((t) => t.status !== 'done' && t.status !== 'skipped')
if (target) {
  get().toggleTaskDone(target.id)
  const after = projectBreakdown(get().tasks, focusProjectId)
  check('完成任务后项目完成数 +1', after.done === emptyBreakdown.done + 1, {
    before: emptyBreakdown.done,
    after: after.done,
  })
  check('完成任务后项目进度率上升', after.rate > emptyBreakdown.rate, {
    before: emptyBreakdown.rate,
    after: after.rate,
  })
}

const series = projectCompletionSeries(get().tasks, focusProjectId, 8)
check('进度曲线为 8 个点', series.length === 8)
check(
  '进度曲线累计值单调不减',
  series.every((point, index) => index === 0 || point.cumulative >= series[index - 1].cumulative),
  series.map((p) => p.cumulative),
)
const totalDone = get().tasks.filter((t) => t.projectId === focusProjectId && t.completedAt).length
check('曲线终点等于累计完成数', series[series.length - 1].cumulative === totalDone, {
  end: series[series.length - 1].cumulative,
  totalDone,
})

const unassigned = projectBreakdown(get().tasks, null)
check('未归属项目统计可单独计算', unassigned.total === get().tasks.filter((t) => !t.projectId).length, unassigned.total)

console.log('\n[13] 项目颜色：预设与自定义')
const presetColor = resolveProjectColor('teal')
check('预设色解析出 hex 与样式类名', presetColor.hex === '#2f9e8f' && presetColor.custom === false && presetColor.barClass !== '')
const customColor = resolveProjectColor('#ff00aa')
check('自定义 hex 原样保留', customColor.hex === '#ff00aa' && customColor.custom === true, customColor)
check('自定义色不使用固定类名（改用 style 上色）', customColor.barClass === '')
check('三位 hex 也识别', isHexColor('#f0a') && resolveProjectColor('#f0a').hex === '#f0a')
check('非法值回退到默认色', resolveProjectColor('not-a-color').hex === presetColorFallback(), resolveProjectColor('not-a-color'))
check('空值回退到默认色', resolveProjectColor(undefined).custom === false)

const customProjectId = get().upsertProject({ name: '自定义色项目', color: '#ff00aa' })
check(
  '项目可以保存自定义颜色',
  get().projects.find((p) => p.id === customProjectId)?.color === '#ff00aa',
)

console.log('\n[13.1] 任务时间与「指定日期」重复')
check(
  '指定日期：取之后最近的一天',
  nextOccurrence({ frequency: 'dates', dates: ['2026-01-05', '2026-01-09'] }, '2026-01-01') === '2026-01-05',
)
check(
  '指定日期：取中间的日期',
  nextOccurrence({ frequency: 'dates', dates: ['2026-01-05', '2026-01-09'] }, '2026-01-05') === '2026-01-09',
)
check('指定日期：最后一天之后不再重复', nextOccurrence({ frequency: 'dates', dates: ['2026-01-05'] }, '2026-01-05') === null)

const beforeRepeatCount = get().tasks.length
get().createTask({
  title: '重复任务铺开测试',
  scheduledDate: today,
  slot: 'morning',
  dueDate: addDays(today, 5),
  repeat: { frequency: 'dates', dates: [today, addDays(today, 2), addDays(today, 3)] },
})
const spreadTasks = get().tasks.filter((t) => t.title === '重复任务铺开测试')
check('指定日期重复：创建时一次性铺开 3 个实例', spreadTasks.length === 3, {
  before: beforeRepeatCount,
  after: get().tasks.length,
})
check(
  '实例日期与所选日期一致',
  JSON.stringify([...new Set(spreadTasks.map((t) => t.scheduledDate))].sort()) ===
    JSON.stringify([today, addDays(today, 2), addDays(today, 3)].sort()),
  spreadTasks.map((t) => t.scheduledDate),
)
check('实例不再携带重复规则（不会递归生成）', spreadTasks.every((t) => t.repeat === null))

// 完成其中一个后不会再多出任务
const countBeforeDone = get().tasks.filter((t) => t.title === '重复任务铺开测试').length
get().setTaskStatus(spreadTasks[0].id, 'done')
const countAfterDone = get().tasks.filter((t) => t.title === '重复任务铺开测试').length
check('完成一个实例不会再生出新的任务', countAfterDone === countBeforeDone, {
  countBeforeDone,
  countAfterDone,
})

// 每天重复：按结束日期铺开
const dailyStart = addDays(today, 10)
get().createTask({
  title: '每天重复铺开测试',
  scheduledDate: dailyStart,
  slot: 'allday',
  dueDate: addDays(dailyStart, 3),
  repeat: { frequency: 'daily' },
})
check(
  '每天重复按开始～结束日期铺开 4 天',
  get().tasks.filter((t) => t.title === '每天重复铺开测试').length === 4,
)

console.log('\n[13.2] 已完成任务 2 天后自动收起')
const agedTask = {
  ...get().tasks[0],
  status: 'done' as const,
  completedAt: `${addDays(today, -3)}T10:00:00.000Z`,
}
const recentTask = { ...agedTask, completedAt: `${addDays(today, -1)}T10:00:00.000Z` }
check('完成 3 天前判定为过期（页面不再显示）', isCompletedExpired(agedTask, today))
check('完成 1 天前仍在显示期', !isCompletedExpired(recentTask, today))
check('未完成任务不会被收起', !isCompletedExpired({ ...agedTask, status: 'todo' }, today))

console.log('\n[14] 笔记本与笔记')
check('初始数据带 notebooks / notes 字段', Array.isArray(get().notebooks) && Array.isArray(get().notes))
check('初始数据带 planGoals 字段', Array.isArray(get().planGoals))
const notebookId = get().createNotebook('冒烟测试笔记本')
check('新建笔记本', get().notebooks.some((nb) => nb.id === notebookId && nb.name === '冒烟测试笔记本'))
get().renameNotebook(notebookId, '改名后的笔记本')
check('重命名笔记本', get().notebooks.find((nb) => nb.id === notebookId)?.name === '改名后的笔记本')

const notebookId2 = get().createNotebook('第二个笔记本')
const noteId = get().createNote(notebookId, '第一篇笔记')
check('新建笔记挂在笔记本下', get().notes.find((n) => n.id === noteId)?.notebookId === notebookId)
check('新笔记默认行距 1.5', get().notes.find((n) => n.id === noteId)?.lineHeight === 1.5)
check('单篇笔记容量上限为 200 MB', NOTE_BODY_LIMIT_BYTES === 200 * 1024 * 1024)
check('小型笔记正文在容量上限内', isNoteBodyWithinLimit('<p>测试正文</p>'))

const undoCountBeforeTyping = get().undoStack.length
get().setNoteContent(noteId, '<p><strong>正文</strong>内容</p>')
check('正文写入成功', get().notes.find((n) => n.id === noteId)?.contentHtml.includes('<strong>正文</strong>'))
check(
  '正文输入不进撤销栈（高频操作不该刷屏）',
  get().undoStack.length === undoCountBeforeTyping,
  { before: undoCountBeforeTyping, after: get().undoStack.length },
)
get().updateNote(noteId, { title: '改过名的笔记', lineHeight: 2 })
check('笔记可改名与改行距', get().notes.find((n) => n.id === noteId)?.title === '改过名的笔记' && get().notes.find((n) => n.id === noteId)?.lineHeight === 2)

const noteInSecond = get().createNote(notebookId2, '第二本的笔记')
get().deleteNote(noteInSecond.id)
check('删除单篇笔记', !get().notes.some((n) => n.id === noteInSecond.id))

const beforeCascade = get().notes.filter((n) => n.notebookId === notebookId).length
get().deleteNotebook(notebookId)
check('删除笔记本会级联删除其笔记', get().notes.filter((n) => n.notebookId === notebookId).length === 0 && beforeCascade > 0)
get().undo()
check('撤销可恢复笔记本与笔记', get().notes.some((n) => n.id === noteId) && get().notebooks.some((nb) => nb.id === notebookId))

// 导出 / 导入后笔记仍在
const snapshotWithNotes = JSON.parse(JSON.stringify({ ...get(), undoStack: undefined }))
get().clearAll()
check('清空数据后笔记为空', get().notes.length === 0 && get().notebooks.length === 0)
get().importData(snapshotWithNotes)
check('导入后笔记本与笔记恢复', get().notes.some((n) => n.id === noteId) && get().notebooks.some((nb) => nb.id === notebookId))

console.log('\n[14.1] 学习规划长期目标')
const goalId = get().addPlanGoal('semester', '研一上', '完成脑电分析全流程')
check(
  '新增学期目标',
  get().planGoals.some(
    (goal) => goal.id === goalId && goal.scope === 'semester' && goal.period === '研一上',
  ),
)
get().togglePlanGoal(goalId)
check('长期目标可以勾选完成', get().planGoals.find((goal) => goal.id === goalId)?.done === true)
get().updatePlanGoal(goalId, { text: '完成脑电分析全流程（含 ICA）' })
check('长期目标可以编辑', get().planGoals.find((goal) => goal.id === goalId)?.text.includes('含 ICA'))
const monthGoalId = get().addPlanGoal('month', '2026-10', '读完两篇 EEG 经典论文')
check(
  '新增月度目标',
  get().planGoals.some(
    (goal) => goal.id === monthGoalId && goal.scope === 'month' && goal.period === '2026-10',
  ),
)
check(
  '长期目标不会出现在任务里',
  !get().tasks.some((task) => task.title.includes('完成脑电分析全流程') || task.title.includes('读完两篇 EEG')),
  get().tasks.length,
)
get().deletePlanGoal(goalId)
check('长期目标可以删除', !get().planGoals.some((goal) => goal.id === goalId))
check('不同维度的目标互不影响', get().planGoals.some((goal) => goal.id === monthGoalId))

console.log(`\n结果：${passed} 通过，${failed} 失败`)
if (failed > 0) process.exit(1)

function presetColorFallback() {
  return resolveProjectColor('navy').hex
}
