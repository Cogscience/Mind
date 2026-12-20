import {
  Bot,
  ChevronRight,
  Cloud,
  Database,
  Download,
  Moon,
  Palette,
  Puzzle,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ThemeMode, WorkspaceData } from '../types'
import { persistenceAdapter } from '../data/adapter'
import {
  getAPIVendorMeta,
  getActiveAPIProfile,
  getActiveAgentProfile,
  getAgentVendorMeta,
  isAIConfigured,
  useAIStore,
} from '../lib/ai'
import { isCloudSyncConfigured, useCloudSyncStore } from '../lib/cloudSync'
import { MIND_PLUGINS, usePluginsStore } from '../lib/plugins'
import { useSkillsStore } from '../lib/skills'
import { formatTimeFromISO } from '../lib/date'
import { ACCENT_THEMES, cn, formatBytes, safeParseJSON } from '../lib/utils'
import { useWorkspaceStore } from '../store/workspace'
import { toast } from '../store/ui'
import { PageHeader } from '../components/layout/PageHeader'
import { AISettingsCard } from '../components/settings/AISettingsCard'
import { CloudSyncCard } from '../components/settings/CloudSyncCard'
import { PluginsPanel } from '../components/settings/PluginsPanel'
import { SkillsPanel } from '../components/settings/SkillsPanel'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import { Badge, Button, StatCard } from '../components/ui'

type SettingsSection = 'theme' | 'sync' | 'ai' | 'data' | 'plugins' | 'skills'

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
  const monthlyProjectNotes = useWorkspaceStore((s) => s.monthlyProjectNotes)

  const syncConfig = useCloudSyncStore((s) => s.config)
  const syncStatus = useCloudSyncStore((s) => s.status)
  const lastSyncedAt = useCloudSyncStore((s) => s.lastSyncedAt)
  const syncConfigured = isCloudSyncConfigured(syncConfig)

  const aiConfig = useAIStore((s) => s.config)
  const aiConfigured = isAIConfigured(aiConfig)
  const activeAgentMeta = getAgentVendorMeta(aiConfig.agentVendor)
  const activeAgentProfile = getActiveAgentProfile(aiConfig)
  const activeVendor = getAPIVendorMeta(aiConfig.apiVendor)
  const activeAPIProfile = getActiveAPIProfile(aiConfig)

  const pluginEnabled = usePluginsStore((s) => s.enabled)
  const obsidianConfig = usePluginsStore((s) => s.obsidian)
  const enabledPluginCount = MIND_PLUGINS.filter((p) => pluginEnabled[p.id]).length

  const skillsEnabledMap = useSkillsStore((s) => s.enabled)
  const customSkills = useSkillsStore((s) => s.customSkills)
  const localSkills = useSkillsStore((s) => s.localSkills)
  const skillsScannedOnce = useSkillsStore((s) => s.scannedOnce)
  const getAllSkills = useSkillsStore((s) => s.getAllSkills)
  const isSkillEnabled = useSkillsStore((s) => s.isSkillEnabled)
  const scanLocalSkills = useSkillsStore((s) => s.scanLocalSkills)
  void skillsEnabledMap
  void customSkills
  void localSkills
  const allSkills = getAllSkills()
  const enabledSkills = allSkills.filter((sk) => isSkillEnabled(sk.id))

  useEffect(() => {
    if (!skillsScannedOnce) {
      void scanLocalSkills()
    }
  }, [skillsScannedOnce, scanLocalSkills])

  const [searchParams, setSearchParams] = useSearchParams()
  const [activeSection, setActiveSection] = useState<SettingsSection | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmClearFinal, setConfirmClearFinal] = useState(false)

  useEffect(() => {
    const param = searchParams.get('section')
    if (
      param === 'theme' ||
      param === 'sync' ||
      param === 'ai' ||
      param === 'data' ||
      param === 'plugins' ||
      param === 'skills'
    ) {
      setActiveSection(param)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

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
    monthlyProjectNotes,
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
    if (!payload || typeof payload !== 'object' || (!payload.tasks && !payload.plans && !payload.resources)) {
      toast('文件结构不符合工作台数据格式', 'danger')
      return
    }
    importData(payload as WorkspaceData)
  }

  const activeAccent = ACCENT_THEMES.find((t) => t.key === settings.accent) ?? ACCENT_THEMES[0]
  const storageSizeText = formatBytes(persistenceAdapter.size())

  const modules: Array<{
    id: SettingsSection
    title: string
    subtitle: string
    icon: typeof Palette
    iconBg: string
    statusText: string
    statusTone: 'ok' | 'neutral' | 'warn'
    meta: React.ReactNode
  }> = [
    {
      id: 'theme',
      title: '外观主题',
      subtitle: '切换浅色 / 深色毛玻璃模式，自定义按钮、导航与进度条的强调色方案。',
      icon: Palette,
      iconBg: 'bg-violet-500/15 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300',
      statusText: settings.theme === 'dark' ? '深色模式' : '浅色模式',
      statusTone: 'ok',
      meta: (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-navy-500 dark:text-ink-300">
          <span
            className="h-3 w-3 rounded-full"
            style={{ background: settings.theme === 'dark' ? activeAccent.darkHex : activeAccent.hex }}
          />
          当前强调色：{activeAccent.label}
        </span>
      ),
    },
    {
      id: 'sync',
      title: '同步',
      subtitle: '配置 Supabase 云端数据库，实现电脑端与手机网页版自动双向同步。',
      icon: Cloud,
      iconBg: 'bg-sky-500/15 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300',
      statusText:
        syncStatus === 'error'
          ? '同步出错'
          : syncStatus === 'syncing'
            ? '正在同步…'
            : syncConfigured
              ? '已连接'
              : '未配置',
      statusTone: syncStatus === 'error' ? 'warn' : syncConfigured ? 'ok' : 'neutral',
      meta: (
        <span className="text-[12px] text-navy-500 dark:text-ink-300">
          {syncConfigured
            ? lastSyncedAt
              ? `上次同步：${formatTimeFromISO(lastSyncedAt)} · 自动同步${syncConfig.autoSync ? '已开启' : '已关闭'}`
              : `已配置 · 自动同步${syncConfig.autoSync ? '已开启' : '已关闭'}`
            : '点击配置云端同步或粘贴手机配置口令'}
        </span>
      ),
    },
    {
      id: 'ai',
      title: 'AI设置',
      subtitle: '配置本地 Agent（Antigravity / Claude Code / Codex）与多厂商 API 对话。',
      icon: Bot,
      iconBg: 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
      statusText: aiConfigured
        ? aiConfig.provider === 'agent'
          ? `Agent · ${activeAgentMeta.shortLabel}`
          : `AI对话 · ${activeVendor.shortLabel}`
        : '待配置',
      statusTone: aiConfigured ? 'ok' : 'neutral',
      meta: (
        <span className="truncate text-[12px] text-navy-500 dark:text-ink-300">
          {aiConfig.provider === 'agent'
            ? `${activeAgentMeta.shortLabel}${activeAgentProfile.model ? ` · ${activeAgentProfile.model}` : ''}`
            : `${activeVendor.shortLabel} · ${activeAPIProfile.model || activeVendor.defaultModel}`}
          {' · Mind 上下文'}
          {aiConfig.includeMindContext ? '已开启' : '已关闭'}
        </span>
      ),
    },
    {
      id: 'data',
      title: '数据管理',
      subtitle: '导出本地 JSON 备份、导入恢复历史数据，或恢复示例与清空本机数据。',
      icon: Database,
      iconBg: 'bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300',
      statusText: storageSizeText,
      statusTone: 'neutral',
      meta: (
        <span className="text-[12px] text-navy-500 dark:text-ink-300">
          {projects.length} 个项目 · {tasks.length} 条任务 · {notes.length} 篇笔记
        </span>
      ),
    },
    {
      id: 'plugins',
      title: '插件',
      subtitle: '管理 Mind 已安装的扩展插件，查看功能介绍、配置参数并随时控制开关。',
      icon: Puzzle,
      iconBg: 'bg-fuchsia-500/15 text-fuchsia-600 dark:bg-fuchsia-500/20 dark:text-fuchsia-300',
      statusText: `已启用 ${enabledPluginCount}/${MIND_PLUGINS.length}`,
      statusTone: enabledPluginCount > 0 ? 'ok' : 'neutral',
      meta: (
        <span className="truncate text-[12px] text-navy-500 dark:text-ink-300">
          {[
            pluginEnabled['quota-monitor'] ? '额度监控' : null,
            pluginEnabled['obsidian-bridge']
              ? `Obsidian${obsidianConfig.vaultName ? ` (${obsidianConfig.vaultName})` : ''}`
              : null,
            pluginEnabled['zotero-bridge'] ? 'Zotero CLI' : null,
            pluginEnabled['neoread-bridge'] ? 'NeoRead CLI' : null,
            pluginEnabled['browser-bridge'] ? '浏览器' : null,
            pluginEnabled['social-bridge'] ? '微信/QQ' : null,
            pluginEnabled['office-bridge'] ? 'Office' : null,
            pluginEnabled['computer-use'] ? 'Computer Use' : null,
          ]
            .filter(Boolean)
            .join(' · ') || '当前暂无启用中的插件'}
        </span>
      ),
    },
    {
      id: 'skills',
      title: 'Skill',
      subtitle: '管理与新建你的专属 Skill 工作流，在 AI 输入框输入 / 即可随时唤起调用。',
      icon: Sparkles,
      iconBg: 'bg-cyan-500/15 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-300',
      statusText: `已启用 ${enabledSkills.length}/${allSkills.length}`,
      statusTone: enabledSkills.length > 0 ? 'ok' : 'neutral',
      meta: (
        <span className="truncate text-[12px] text-navy-500 dark:text-ink-300">
          {enabledSkills
            .slice(0, 5)
            .map((s) => `/${s.id}`)
            .join(' · ') || '当前暂无启用中的 Skill'}
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHeader title="设置" description="点击下方任意模块，在弹窗中完成对应配置。" />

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

      {/* 2 × 2 四个设置模块卡片 */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {modules.map(({ id, title, subtitle, icon: Icon, iconBg, statusText, statusTone, meta }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveSection(id)}
            className="card group flex min-h-[196px] flex-col justify-between border border-navy-200/80 p-6 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
          >
            <div className="flex w-full items-start justify-between gap-4">
              <div className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', iconBg)}>
                <Icon size={24} />
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  className={
                    statusTone === 'ok'
                      ? 'border-mint-200 bg-mint-50 text-mint-700 dark:border-mint-800 dark:bg-mint-900/30 dark:text-mint-200'
                      : statusTone === 'warn'
                        ? 'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-900 dark:bg-danger-900/30 dark:text-danger-200'
                        : 'border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300'
                  }
                >
                  {statusText}
                </Badge>
                <ChevronRight
                  size={16}
                  className="text-navy-300 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent-500 dark:text-ink-500"
                />
              </div>
            </div>

            <div className="mt-5">
              <h2 className="text-[18px] font-bold text-navy-900 dark:text-ink-50">{title}</h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-navy-400 dark:text-ink-400">{subtitle}</p>
            </div>

            <div className="mt-5 flex w-full items-center justify-between border-t border-navy-100/70 pt-3.5 dark:border-ink-800/80">
              {meta}
            </div>
          </button>
        ))}
      </div>

      {/* 弹窗 1：外观主题 */}
      <Modal
        open={activeSection === 'theme'}
        title="外观主题"
        subtitle="切换后立即生效，刷新也不会闪白"
        onClose={() => setActiveSection(null)}
        width="max-w-2xl"
      >
        <div className="flex gap-2">
          {(['light', 'dark'] as ThemeMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                if (settings.theme !== mode) toggleTheme()
              }}
              className={`btn flex-1 ${settings.theme === mode ? 'btn-primary' : 'btn-soft'}`}
            >
              {mode === 'light' ? <Sun size={14} /> : <Moon size={14} />}
              {mode === 'light' ? '浅色' : '深色'}
            </button>
          ))}
        </div>

        <div className="mt-4 border-t border-navy-50 pt-3.5 dark:border-ink-800">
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
          <p className="mt-2.5 text-[11.5px] text-navy-400">切换后立即生效；深色模式下会自动使用更通透的同色系。</p>
        </div>
      </Modal>

      {/* 弹窗 2：同步 */}
      <Modal
        open={activeSection === 'sync'}
        title="同步"
        subtitle="基于你自己的 Supabase 数据库：电脑端 Mind.exe 与手机网页版自动双向同步"
        onClose={() => setActiveSection(null)}
        width="max-w-3xl"
      >
        <CloudSyncCard embedded />
      </Modal>

      {/* 弹窗 3：AI设置 */}
      <Modal
        open={activeSection === 'ai'}
        title="AI设置"
        subtitle="配置本地 Agent（Antigravity / Claude Code / Codex / 自定义）与多厂商 AI对话 API"
        onClose={() => setActiveSection(null)}
        width="max-w-3xl"
      >
        <AISettingsCard embedded />
      </Modal>

      {/* 弹窗 4：数据管理 */}
      <Modal
        open={activeSection === 'data'}
        title="数据管理"
        subtitle="导出备份、导入恢复、清空本地数据"
        onClose={() => setActiveSection(null)}
        width="max-w-2xl"
      >
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="数据适配器" value={<span className="text-[15px]">{persistenceAdapter.label}</span>} />
          <StatCard label="占用体积" value={<span className="text-[15px]">{storageSizeText}</span>} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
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
        <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-navy-400">
          <Save size={12} />
          所有修改都会自动保存在本地（键名：mind:v1），关闭或重启软件都不会丢失。
        </p>
      </Modal>

      {/* 弹窗 5：插件 */}
      <Modal
        open={activeSection === 'plugins'}
        title="插件"
        subtitle="点击任意插件查看详细功能介绍与配置，使用右侧开关随时启用或关闭"
        onClose={() => setActiveSection(null)}
        width="max-w-3xl"
      >
        <PluginsPanel />
      </Modal>

      {/* 弹窗 6：Skill */}
      <Modal
        open={activeSection === 'skills'}
        title="Skill"
        subtitle="点击任意 Skill 查看详细介绍与指令，使用右侧开关控制启用，或新建你自己的 Skill"
        onClose={() => setActiveSection(null)}
        width="max-w-3xl"
      >
        <SkillsPanel />
      </Modal>

      <ConfirmDialog
        open={confirmReset}
        title="恢复示例数据"
        description="这会用初始示例任务、计划与资源覆盖你当前的本地修改，无法撤销（建议先导出 JSON 备份）。确定继续吗？"
        confirmText="恢复示例数据"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetAll()
          setConfirmReset(false)
        }}
      />

      <ConfirmDialog
        open={confirmClear}
        title="清除本地数据"
        description="将永久清空本机保存的所有任务、项目、学习计划、笔记、专注记录与提醒，且无法撤销！建议先点击「导出 JSON」做好备份。"
        confirmText="我已了解，下一步"
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false)
          setConfirmClearFinal(true)
        }}
      />

      <ConfirmDialog
        open={confirmClearFinal}
        title="再次确认：清空全部本地数据？"
        description="点击下方按钮后，工作台将立即重置为空白状态，所有本地记录都会被删除。确定要清除吗？"
        confirmText="确认彻底清除"
        danger
        onCancel={() => setConfirmClearFinal(false)}
        onConfirm={() => {
          clearAll()
          setConfirmClearFinal(false)
        }}
      />
    </>
  )
}
