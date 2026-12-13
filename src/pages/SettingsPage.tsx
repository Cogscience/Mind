import { BellRing, Database, Download, Moon, RotateCcw, Save, Sun, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ThemeMode, WorkspaceData } from '../types'
import { persistenceAdapter } from '../data/adapter'
import { ACCENT_THEMES, cn, formatBytes, safeParseJSON } from '../lib/utils'
import { useWorkspaceStore } from '../store/workspace'
import { toast } from '../store/ui'
import { PageHeader } from '../components/layout/PageHeader'
import { CloudSyncCard } from '../components/settings/CloudSyncCard'
import { ConfirmDialog } from '../components/ui/Modal'
import { Badge, Button, Card, CardHeader, StatCard } from '../components/ui'
import { Field, TextInput } from '../components/ui/form'


export function SettingsPage() {
  const settings = useWorkspaceStore((s) => s.settings)
  const updateSettings = useWorkspaceStore((s) => s.updateSettings)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const resetAll = useWorkspaceStore((s) => s.resetAll)
  const clearAll = useWorkspaceStore((s) => s.clearAll)
  const importData = useWorkspaceStore((s) => s.importData)
  const tasks = useWorkspaceStore((s) => s.tasks)
  const projects = useWorkspaceStore((s) => s.projects)
  const projectStages = useWorkspaceStore((s) => s.projectStages)
  const sessions = useWorkspaceStore((s) => s.sessions)
  const checkIns = useWorkspaceStore((s) => s.checkIns)
  const plans = useWorkspaceStore((s) => s.plans)
  const learningItems = useWorkspaceStore((s) => s.learningItems)
  const resources = useWorkspaceStore((s) => s.resources)
  const pomodoroSessions = useWorkspaceStore((s) => s.pomodoroSessions)
  const taskFocusSessions = useWorkspaceStore((s) => s.taskFocusSessions)
  const reminders = useWorkspaceStore((s) => s.reminders)
  const notebooks = useWorkspaceStore((s) => s.notebooks)
  const notes = useWorkspaceStore((s) => s.notes)
  const planGoals = useWorkspaceStore((s) => s.planGoals)
  const weeklySummaries = useWorkspaceStore((s) => s.weeklySummaries)

  const fileRef = useRef<HTMLInputElement>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmClearFinal, setConfirmClearFinal] = useState(false)

  const collect = (): WorkspaceData => ({
    settings,
    projects,
    projectStages,
    tasks,
    sessions,
    checkIns,
    plans,
    learningItems,
    resources,
    pomodoroSessions,
    pomodoro: useWorkspaceStore.getState().pomodoro,
    taskFocusSessions,
    taskFocusTimer: useWorkspaceStore.getState().taskFocusTimer,
    reminders,
    notebooks,
    notes,
    planGoals,
    weeklySummaries,
  })

  const exportJSON = () => {
    const payload = {
      app: 'Mind',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: collect(),
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const blob = JSON.stringify(payload, null, 2)
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `mind-${stamp}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast('数据已导出为 JSON 文件', 'success')
  }

  const handleImportFile = async (file: File) => {
    const text = await file.text()
    const parsed = safeParseJSON<Record<string, unknown>>(text)
    if (!parsed) {
      toast('文件不是有效的 JSON', 'danger')
      return
    }
    const payload = (parsed.data ?? parsed.state ?? parsed) as Partial<WorkspaceData>
    if (
      !payload ||
      typeof payload !== 'object' ||
      (!payload.tasks && !payload.plans && !payload.resources)
    ) {
      toast('文件结构不符合工作台数据格式', 'danger')
      return
    }
    importData(payload as WorkspaceData)
  }

  const entities: Array<{ name: string; count: number; desc: string }> = [
    { name: 'UserSettings', count: 1, desc: '主题、番茄钟时长、每日目标、提醒、研究方向' },
    { name: 'Task', count: tasks.length, desc: '标题、项目、优先级、时段、时长、重复、子任务' },
    { name: 'TaskSession', count: Object.keys(sessions).length, desc: '上午 / 下午 / 晚上时段的打卡状态与备注' },
    { name: 'DailyCheckIn', count: Object.keys(checkIns).length, desc: '考勤打卡、专注分钟、当日完成任务' },
    { name: 'Project', count: projects.length, desc: '项目名称、代码、颜色、状态、标签' },
    { name: 'LearningPlan', count: plans.length, desc: '学习路线：方向、起止时间、说明' },
    { name: 'LearningItem', count: learningItems.length, desc: '学习条目：阶段、状态、学时、目标日期' },
    { name: 'AcademicResource', count: resources.length, desc: '网站资源入口：名称、网址、分类、星标' },
    { name: 'PomodoroSession', count: pomodoroSessions.length, desc: '番茄钟记录：模式、任务、专注分钟' },
    { name: 'TaskFocusSession', count: taskFocusSessions.length, desc: '任务专注记录：日期、任务、开始与结束时间、持续秒数' },
    { name: 'Reminder', count: reminders.length, desc: '提醒：类型、日期、时间、关联项目' },
    { name: 'Notebook', count: notebooks.length, desc: '笔记本：名称、创建与更新时间' },
    { name: 'Note', count: notes.length, desc: '笔记：标题、HTML 正文、行间距（图片内嵌为 data URL）' },
    { name: 'PlanGoal', count: planGoals.length, desc: '学习规划的长期目标（学期 / 月份，不进入任务系统）' },
  ]

  return (
    <>
      <PageHeader
        title="数据设置"
        description="个性化偏好、数据导入导出与本地数据管理。数据默认保存在浏览器 localStorage，自动保存。"
        actions={
          <>
            <Button onClick={exportJSON}>
              <Download size={14} />
              导出 JSON
            </Button>
            <Button onClick={() => fileRef.current?.click()}>
              <Upload size={14} />
              导入 JSON
            </Button>
          </>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void handleImportFile(file)
          e.target.value = ''
        }}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-6">
          <CardHeader title="外观主题" subtitle="切换后立即生效，刷新也不会闪白" />
          <div className="flex gap-2">
            {(['light', 'dark'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  if (settings.theme !== mode) toggleTheme()
                }}
                className={`btn flex-1 ${
                  settings.theme === mode ? 'btn-primary' : 'btn-soft'
                }`}
              >
                {mode === 'light' ? <Sun size={14} /> : <Moon size={14} />}
                {mode === 'light' ? '浅色' : '深色'}
              </button>
            ))}
          </div>

          <div className="mt-4 border-t border-navy-50 pt-3 dark:border-ink-800">
            <span className="field-label">强调色（按钮 / 选中导航 / 进度条）</span>
            <div className="flex flex-wrap gap-2">
              {ACCENT_THEMES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  onClick={() => updateSettings({ accent: item.key })}
                  className={cn(
                    'flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors',
                    settings.accent === item.key
                      ? 'border-navy-800 text-navy-900 dark:border-ink-200 dark:text-ink-50'
                      : 'border-navy-100 text-navy-500 hover:border-navy-300 dark:border-ink-800 dark:text-ink-300',
                  )}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ background: settings.theme === 'dark' ? item.darkHex : item.hex }}
                  />
                  {item.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-navy-400">切换后立即生效；深色模式下会自动用更亮的同色系。</p>
          </div>

          <div className="mt-4 border-t border-navy-50 pt-4 dark:border-ink-800">
            <Field label="称呼">
              <TextInput
                value={settings.userName}
                onChange={(e) => updateSettings({ userName: e.target.value })}
                placeholder="PhD"
              />
            </Field>
          </div>
        </Card>


        <Card className="xl:col-span-6">
          <CardHeader title="每日目标与提醒" subtitle="用于首页完成率与专注目标统计" />
          <div className="grid grid-cols-2 gap-3">
            <Field label="每日目标任务数">
              <TextInput
                type="number"
                min={1}
                value={settings.dailyTaskGoal}
                onChange={(e) => updateSettings({ dailyTaskGoal: Number(e.target.value) })}
              />
            </Field>
            <Field label="每日专注（分钟）">
              <TextInput
                type="number"
                min={15}
                step={15}
                value={settings.dailyFocusGoalMinutes}
                onChange={(e) => updateSettings({ dailyFocusGoalMinutes: Number(e.target.value) })}
              />
            </Field>
          </div>
          <div className="mt-3 flex items-end gap-3">
            <Field label="打卡提醒时间" className="flex-1">
              <TextInput
                type="time"
                value={settings.checkInReminderTime}
                onChange={(e) => updateSettings({ checkInReminderTime: e.target.value })}
              />
            </Field>
            <button
              type="button"
              onClick={() => updateSettings({ checkInReminderEnabled: !settings.checkInReminderEnabled })}
              className={`btn flex-1 ${settings.checkInReminderEnabled ? 'btn-primary' : 'btn-soft'}`}
            >
              <BellRing size={14} />
              {settings.checkInReminderEnabled ? '提醒已开启' : '提醒已关闭'}
            </button>
          </div>
        </Card>

        <CloudSyncCard />

        <Card className="xl:col-span-12">
          <CardHeader title="数据管理" subtitle="导出备份、导入恢复、清空本地数据" />
          <div className="grid grid-cols-2 gap-3">
            <StatCard label="数据适配器" value={<span className="text-[15px]">{persistenceAdapter.label}</span>} />
            <StatCard label="占用体积" value={<span className="text-[15px]">{formatBytes(persistenceAdapter.size())}</span>} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={exportJSON}>
              <Download size={14} />
              导出 JSON
            </Button>
            <Button onClick={() => fileRef.current?.click()}>
              <Upload size={14} />
              导入 JSON
            </Button>
            <Button onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} />
              恢复示例数据
            </Button>
            <Button variant="danger" onClick={() => setConfirmClear(true)}>
              <Trash2 size={14} />
              清除本地数据
            </Button>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-navy-400">
            <Save size={12} />
            所有修改都会自动写入 localStorage（键名：mind:v1），刷新与重启浏览器都不会丢失。
          </p>
        </Card>

        <Card className="xl:col-span-12">
          <CardHeader
            title="数据模型"
            subtitle="数据层通过 PersistenceAdapter 抽象，替换为 Supabase / SQLite / IndexedDB 时业务代码无需改动"
            action={
              <Badge className="border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                <Database size={11} />
                {persistenceAdapter.label}
              </Badge>
            }
          />
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-5">
            {entities.map((entity) => (
              <div key={entity.name} className="rounded-xl border border-navy-100 px-3 py-2.5 dark:border-ink-800">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] font-semibold text-navy-800 dark:text-ink-100">
                    {entity.name}
                  </span>
                  <span className="font-mono text-[13px] font-bold text-navy-500 dark:text-ink-300">
                    {entity.count}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-navy-400">{entity.desc}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="恢复为初始示例数据"
        description="当前所有任务、打卡、学习规划与提醒都会被示例数据覆盖。建议先导出备份（可用「撤销」恢复上一步）。"
        danger
        confirmText="确认恢复"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetAll()
          setConfirmReset(false)
        }}
      />

      <ConfirmDialog
        open={confirmClear}
        title="清除本地数据"
        description="将删除全部项目、任务、打卡记录、学习规划与提醒（用户设置与预置资源保留）。该操作不可自动恢复，是否继续？"
        danger
        confirmText="继续"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false)
          setConfirmClearFinal(true)
        }}
      />

      <ConfirmDialog
        open={confirmClearFinal}
        title="再次确认"
        description="确认清空所有本地记录？建议先点击「导出 JSON」保存备份。"
        danger
        confirmText="我确认清空"
        onCancel={() => setConfirmClearFinal(false)}
        onConfirm={() => {
          clearAll()
          setConfirmClearFinal(false)
        }}
      />
    </>
  )
}

