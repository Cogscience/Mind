import {
  AlertCircle,
  BookMarked,
  BookOpen,
  Bot,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderKanban,
  FolderOpen,
  Loader2,
  MessageSquare,
  Mic,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  TrendingUp,
  User,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AISettingsCard } from '../components/settings/AISettingsCard'
import { NotebookLMPanel } from '../components/ai/NotebookLMPanel'
import { Modal } from '../components/ui/Modal'
import {
  AGENT_VENDORS,
  API_VENDORS,
  fetchAPIBalance,
  getAPIVendorMeta,
  getAPIVendorModelOptions,
  getActiveAPIProfile,
  getActiveAgentProfile,
  getAgentVendorMeta,
  isAIConfigured,
  runBackgroundAIMessage,
  stopBackgroundAIMessage,
  useAIStore,
  type AIProvider,
  type APIBalanceResult,
  type APIVendorId,
  type AgentVendorId,
} from '../lib/ai'
import { isDesktopHost, type AgyUsageItem, type PickedAttachment } from '../lib/desktopBridge'
import { usePluginsStore } from '../lib/plugins'
import { expandSlashSkillPrompt, useSkillsStore, type MindSkill } from '../lib/skills'
import { cn, uid } from '../lib/utils'
import { toast } from '../store/ui'

interface ComposerAttachment extends PickedAttachment {
  id: string
}

const QUICK_PROMPTS = [
  {
    title: '今日排期建议',
    desc: '按今日任务与截止压力安排时段',
    icon: CalendarClock,
    prompt: '结合我今天的任务、临近截止日期和当前进度，帮我规划今天上午、下午、晚上的执行顺序和重点。',
  },
  {
    title: '项目进度诊断',
    desc: '找出最紧迫或滞后的子项目',
    icon: FolderKanban,
    prompt: '请分析我当前所有项目与子项目的进展，指出最临近截止日期或进度风险最高的 3 项，并给出具体的拆解推进建议。',
  },
  {
    title: '本周复盘总结',
    desc: '汇总完成率与专注时长起草周报',
    icon: TrendingUp,
    prompt: '请结合我本周的任务完成情况与专注时长，帮我起草一份简洁、结构化的本周复盘总结与下周改进建议。',
  },
  {
    title: '文献阅读框架',
    desc: '高效精读论文并沉淀到笔记',
    icon: BookOpen,
    prompt: '我准备阅读一篇新的科研文献，请给我一份精读提问清单（研究问题、实验方法、核心发现、局限与对我的启发），方便我边读边记录。',
  },
]

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={match.index}
          className="rounded px-1.5 py-0.5 font-mono text-[12px]"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={match.index} className="font-bold text-navy-900 dark:text-ink-50">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/)
      if (m) {
        parts.push(
          <a
            key={match.index}
            href={m[2]}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:opacity-80"
            style={{ color: 'var(--accent-strong)' }}
          >
            {m[1]}
          </a>,
        )
      }
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }
  return parts
}

function SimpleMarkdown({ content }: { content: string }) {
  const [copiedBlock, setCopiedBlock] = useState<number | null>(null)

  const blocks = useMemo(() => {
    const result: Array<{ type: 'code'; lang: string; text: string } | { type: 'text'; text: string }> = []
    const fenceRegex = /```([\w-]*)\r?\n([\s\S]*?)```/g
    let last = 0
    let m: RegExpExecArray | null
    while ((m = fenceRegex.exec(content)) !== null) {
      if (m.index > last) {
        result.push({ type: 'text', text: content.slice(last, m.index) })
      }
      result.push({ type: 'code', lang: m[1] || 'text', text: m[2].replace(/\n$/, '') })
      last = m.index + m[0].length
    }
    if (last < content.length) {
      result.push({ type: 'text', text: content.slice(last) })
    }
    return result
  }, [content])

  return (
    <div className="space-y-2 text-[13.5px] leading-relaxed text-navy-800 dark:text-ink-100">
      {blocks.map((block, bi) => {
        if (block.type === 'code') {
          return (
            <div
              key={bi}
              className="overflow-hidden rounded-xl border border-navy-200/80 bg-navy-900/95 text-ink-100 dark:border-ink-700/80 dark:bg-black/45"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-[11px] text-ink-400">
                <span className="font-mono">{block.lang}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(block.text)
                    setCopiedBlock(bi)
                    window.setTimeout(() => setCopiedBlock(null), 1500)
                  }}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-ink-300 hover:bg-white/10 hover:text-white"
                >
                  {copiedBlock === bi ? <Check size={11} /> : <Copy size={11} />}
                  {copiedBlock === bi ? '已复制' : '复制'}
                </button>
              </div>
              <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed">
                <code>{block.text}</code>
              </pre>
            </div>
          )
        }

        const lines = block.text.split(/\r?\n/)
        return (
          <div key={bi} className="space-y-1.5">
            {lines.map((line, li) => {
              const trimmed = line.trim()
              if (!trimmed) return <div key={li} className="h-1" />
              if (/^###\s+/.test(trimmed)) {
                return (
                  <h4 key={li} className="pt-1 text-[14px] font-bold text-navy-900 dark:text-ink-50">
                    {renderInlineMarkdown(trimmed.replace(/^###\s+/, ''))}
                  </h4>
                )
              }
              if (/^##\s+/.test(trimmed)) {
                return (
                  <h3 key={li} className="pt-1.5 text-[15px] font-bold text-navy-900 dark:text-ink-50">
                    {renderInlineMarkdown(trimmed.replace(/^##\s+/, ''))}
                  </h3>
                )
              }
              if (/^#\s+/.test(trimmed)) {
                return (
                  <h2 key={li} className="pt-1.5 text-[16px] font-bold text-navy-900 dark:text-ink-50">
                    {renderInlineMarkdown(trimmed.replace(/^#\s+/, ''))}
                  </h2>
                )
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: 'var(--accent-strong)' }}
                    />
                    <div className="min-w-0 flex-1">{renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''))}</div>
                  </div>
                )
              }
              const ordered = trimmed.match(/^(\d+)\.\s+(.*)$/)
              if (ordered) {
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span className="font-mono text-[12px] font-semibold" style={{ color: 'var(--accent-strong)' }}>
                      {ordered[1]}.
                    </span>
                    <div className="min-w-0 flex-1">{renderInlineMarkdown(ordered[2])}</div>
                  </div>
                )
              }
              if (/^>\s+/.test(trimmed)) {
                return (
                  <blockquote
                    key={li}
                    className="border-l-2 pl-3 text-navy-600 dark:text-ink-300"
                    style={{ borderColor: 'var(--accent-strong)' }}
                  >
                    {renderInlineMarkdown(trimmed.replace(/^>\s+/, ''))}
                  </blockquote>
                )
              }
              return <p key={li}>{renderInlineMarkdown(line)}</p>
            })}
          </div>
        )
      })}
    </div>
  )
}

export function AIPage() {
  const config = useAIStore((s) => s.config)
  const sessions = useAIStore((s) => s.sessions)
  const activeSessionIds = useAIStore((s) => s.activeSessionIds)
  const setConfig = useAIStore((s) => s.setConfig)
  const setAgentProfile = useAIStore((s) => s.setAgentProfile)
  const setAPIProfile = useAIStore((s) => s.setAPIProfile)
  const createSession = useAIStore((s) => s.createSession)
  const selectSession = useAIStore((s) => s.selectSession)
  const deleteSession = useAIStore((s) => s.deleteSession)
  const runningSessionIds = useAIStore((s) => s.runningSessionIds)

  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([])
  const [listening, setListening] = useState(false)
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null)
  const [showConfigModal, setShowConfigModal] = useState(false)
  const [notebookMode, setNotebookMode] = useState(false)

  useEffect(() => {
    const onOpenNotebook = () => setNotebookMode(true)
    window.addEventListener('mind:open-ai-notebook', onOpenNotebook)
    return () => window.removeEventListener('mind:open-ai-notebook', onOpenNotebook)
  }, [])
  const [slashIndex, setSlashIndex] = useState(0)
  const [slashDismissed, setSlashDismissed] = useState(false)
  const recognitionRef = useRef<{ stop: () => void } | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const webFileInputRef = useRef<HTMLInputElement>(null)

  // 插件 1：额度与余额状态
  const [agyUsage, setAgyUsage] = useState<AgyUsageItem[]>([])
  const [agyUsageLoading, setAgyUsageLoading] = useState(false)
  const [agyUsageError, setAgyUsageError] = useState<string | null>(null)
  const [apiBalance, setApiBalance] = useState<APIBalanceResult | null>(null)
  const [apiBalanceLoading, setApiBalanceLoading] = useState(false)

  const desktop = isDesktopHost()
  const configured = isAIConfigured(config)
  const quotaPluginEnabled = usePluginsStore((s) => s.enabled['quota-monitor'])
  const obsidianPluginEnabled = usePluginsStore((s) => s.enabled['obsidian-bridge'])
  const zoteroPluginEnabled = usePluginsStore((s) => s.enabled['zotero-bridge'])
  const neoreadPluginEnabled = usePluginsStore((s) => s.enabled['neoread-bridge'])
  const browserPluginEnabled = usePluginsStore((s) => s.enabled['browser-bridge'])
  const socialPluginEnabled = usePluginsStore((s) => s.enabled['social-bridge'])
  const officePluginEnabled = usePluginsStore((s) => s.enabled['office-bridge'])
  const computerPluginEnabled = usePluginsStore((s) => s.enabled['computer-use'])
  const obsidianConfig = usePluginsStore((s) => s.obsidian)
  const zoteroConfig = usePluginsStore((s) => s.zotero)
  const neoreadConfig = usePluginsStore((s) => s.neoread)
  const browserConfig = usePluginsStore((s) => s.browser)
  const socialConfig = usePluginsStore((s) => s.social)
  const officeConfig = usePluginsStore((s) => s.office)
  const computerConfig = usePluginsStore((s) => s.computer)
  const autoDetectObsidian = usePluginsStore((s) => s.autoDetectObsidian)
  const autoDetectZotero = usePluginsStore((s) => s.autoDetectZotero)
  const autoDetectNeoRead = usePluginsStore((s) => s.autoDetectNeoRead)
  const autoDetectBrowser = usePluginsStore((s) => s.autoDetectBrowser)
  const autoDetectSocial = usePluginsStore((s) => s.autoDetectSocial)
  const autoDetectOffice = usePluginsStore((s) => s.autoDetectOffice)
  const autoDetectComputerUse = usePluginsStore((s) => s.autoDetectComputerUse)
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

  // 输入 / 时弹出的 Slash Skill 选择列表（仅展示已启用的 Skill）
  const slashQuery = useMemo(() => {
    if (slashDismissed) return null
    const m = input.match(/^\/([^\s]*)$/)
    return m ? m[1].toLowerCase() : null
  }, [input, slashDismissed])

  const filteredSlashSkills = useMemo(() => {
    if (slashQuery === null) return []
    const enabledList = getAllSkills().filter((sk) => isSkillEnabled(sk.id))
    if (!slashQuery) return enabledList
    return enabledList.filter(
      (sk) =>
        sk.id.toLowerCase().includes(slashQuery) ||
        sk.name.toLowerCase().includes(slashQuery) ||
        sk.tagline.toLowerCase().includes(slashQuery) ||
        sk.category.toLowerCase().includes(slashQuery),
    )
  }, [slashQuery, getAllSkills, isSkillEnabled])

  const showSlashMenu = slashQuery !== null && filteredSlashSkills.length > 0

  useEffect(() => {
    setSlashIndex(0)
  }, [slashQuery])

  const handleSelectSlashSkill = (skill: MindSkill) => {
    setInput(`/${skill.id} `)
    setSlashDismissed(false)
    window.setTimeout(() => {
      const el = textareaRef.current
      if (el) {
        el.focus()
        const pos = `/${skill.id} `.length
        el.setSelectionRange(pos, pos)
      }
    }, 0)
  }
  const activeAgentMeta = getAgentVendorMeta(config.agentVendor)
  const activeAgentProfile = getActiveAgentProfile(config)
  const agentModelOptions =
    config.agentVendor === 'antigravity' ? config.agyCachedModels : activeAgentMeta.models
  const activeVendor = getAPIVendorMeta(config.apiVendor)
  const activeProfile = getActiveAPIProfile(config)
  const apiModelOptions = getAPIVendorModelOptions(config, activeVendor.id)

  // Agent 与 AI对话 的聊天记录完全独立分开
  const visibleSessions = useMemo(
    () => sessions.filter((s) => s.provider === config.provider),
    [sessions, config.provider],
  )
  const activeSessionId = activeSessionIds[config.provider]
  const activeSession = visibleSessions.find((s) => s.id === activeSessionId) ?? null
  const streaming = Boolean(activeSession && runningSessionIds[activeSession.id])

  const refreshAgyUsage = useCallback(async () => {
    if (!desktop || !window.mindDesktop?.ai?.getAgyUsage) return
    if (config.agentVendor !== 'antigravity') return
    setAgyUsageLoading(true)
    setAgyUsageError(null)
    const res = await window.mindDesktop.ai.getAgyUsage(activeAgentProfile.cliPath)
    setAgyUsageLoading(false)
    if (res.ok) {
      setAgyUsage(res.items)
    } else {
      setAgyUsageError(res.error || '获取失败')
    }
  }, [desktop, config.agentVendor, activeAgentProfile.cliPath])

  const refreshAPIBalance = useCallback(async () => {
    setApiBalanceLoading(true)
    const res = await fetchAPIBalance(config)
    setApiBalanceLoading(false)
    setApiBalance(res)
  }, [config])

  useEffect(() => {
    if (!desktop) return
    if (obsidianPluginEnabled && !obsidianConfig.vaultPath) {
      void autoDetectObsidian()
    }
    if (zoteroPluginEnabled && (!zoteroConfig.dataDir || !zoteroConfig.mcpRegistered)) {
      void autoDetectZotero()
    }
    if (neoreadPluginEnabled && (!neoreadConfig.libraryDir || !neoreadConfig.cliPath)) {
      void autoDetectNeoRead()
    }
    if (browserPluginEnabled && !browserConfig.mcpRegistered) {
      void autoDetectBrowser()
    }
    if (socialPluginEnabled && !socialConfig.cliPath) {
      void autoDetectSocial()
    }
    if (officePluginEnabled && !officeConfig.cliPath) {
      void autoDetectOffice()
    }
    if (computerPluginEnabled && !computerConfig.cliPath) {
      void autoDetectComputerUse()
    }
    if (!skillsScannedOnce) {
      void scanLocalSkills()
    }
  }, [
    desktop,
    obsidianPluginEnabled,
    obsidianConfig.vaultPath,
    zoteroPluginEnabled,
    zoteroConfig.dataDir,
    zoteroConfig.mcpRegistered,
    neoreadPluginEnabled,
    neoreadConfig.libraryDir,
    neoreadConfig.cliPath,
    browserPluginEnabled,
    browserConfig.mcpRegistered,
    socialPluginEnabled,
    socialConfig.cliPath,
    officePluginEnabled,
    officeConfig.cliPath,
    computerPluginEnabled,
    computerConfig.cliPath,
    skillsScannedOnce,
    autoDetectObsidian,
    autoDetectZotero,
    autoDetectNeoRead,
    autoDetectBrowser,
    autoDetectSocial,
    autoDetectOffice,
    autoDetectComputerUse,
    scanLocalSkills,
  ])

  // 打开 AI 页面或切换会话/模型时，后台静默预热本地 Antigravity 常驻进程（大幅加快首轮和后续响应）
  useEffect(() => {
    if (!desktop || config.provider !== 'agent' || config.agentVendor !== 'antigravity') return
    if (!window.mindDesktop?.ai?.warmupAgent) return
    const extraDirs = [
      obsidianPluginEnabled ? obsidianConfig.vaultPath.trim() : '',
      zoteroPluginEnabled ? zoteroConfig.dataDir.trim() : '',
      neoreadPluginEnabled ? neoreadConfig.libraryDir.trim() : '',
    ].filter(Boolean)
    const resumeId =
      activeSession?.agentVendor === 'antigravity' ? activeSession.agyConversationId : undefined
    const timer = window.setTimeout(() => {
      void window.mindDesktop?.ai?.warmupAgent({
        vendor: 'antigravity',
        cliPath: activeAgentProfile.cliPath,
        model: activeAgentProfile.model,
        cwd: activeAgentProfile.cwd,
        extraDirs,
        conversationId: resumeId,
        permissionMode: activeAgentProfile.permissionMode,
      })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [
    desktop,
    config.provider,
    config.agentVendor,
    activeAgentProfile.cliPath,
    activeAgentProfile.model,
    activeAgentProfile.cwd,
    activeAgentProfile.permissionMode,
    activeSession?.agyConversationId,
    activeSession?.agentVendor,
    obsidianPluginEnabled,
    obsidianConfig.vaultPath,
    zoteroPluginEnabled,
    zoteroConfig.dataDir,
    neoreadPluginEnabled,
    neoreadConfig.libraryDir,
  ])

  useEffect(() => {
    if (!quotaPluginEnabled) return
    if (config.provider === 'agent' && config.agentVendor === 'antigravity') {
      void refreshAgyUsage()
    } else if (config.provider === 'api') {
      void refreshAPIBalance()
    }
  }, [
    quotaPluginEnabled,
    config.provider,
    config.agentVendor,
    config.apiVendor,
    activeProfile.apiKey,
    activeProfile.baseUrl,
    refreshAgyUsage,
    refreshAPIBalance,
  ])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [activeSession?.messages.length, activeSession?.messages[activeSession.messages.length - 1]?.content])

  // 仅停止语音输入；绝不中断后台正在运行的 Agent / AI 任务，切换页面继续在后台默默执行
  useEffect(() => {
    const onFinished = () => {
      if (!quotaPluginEnabled) return
      if (config.provider === 'agent' && config.agentVendor === 'antigravity') {
        void refreshAgyUsage()
      } else if (config.provider === 'api') {
        void refreshAPIBalance()
      }
    }
    window.addEventListener('mind:ai:task-finished', onFinished)
    return () => {
      window.removeEventListener('mind:ai:task-finished', onFinished)
      recognitionRef.current?.stop()
    }
  }, [quotaPluginEnabled, config.provider, config.agentVendor, refreshAgyUsage, refreshAPIBalance])

  // 根据当前选中的模型自动匹配 Antigravity 的 Gemini / Claude 额度组
  const matchedQuota = useMemo(() => {
    if (agyUsage.length === 0) return { fiveHour: null as AgyUsageItem | null, weekly: null as AgyUsageItem | null }
    const isClaudeModel = /claude/i.test(activeAgentProfile.model)
    const targetGroup = isClaudeModel ? /claude|gpt/i : /gemini/i
    const groupItems = agyUsage.filter((x) => targetGroup.test(x.group))
    const pool = groupItems.length > 0 ? groupItems : agyUsage
    const fiveHour = pool.find((x) => /five\s*hour|5\s*h/i.test(x.metric)) ?? null
    const weekly = pool.find((x) => /week/i.test(x.metric)) ?? null
    return { fiveHour, weekly }
  }, [agyUsage, activeAgentProfile.model])

  const handleProviderSwitch = (provider: AIProvider) => {
    if (streaming) {
      toast('请先等待当前回复完成或点击停止后再切换模式', 'warning')
      return
    }
    if (provider === 'agent' && !desktop) {
      toast('仅桌面端 Mind.exe 可调用本地 Agent，手机端请使用「AI对话」', 'warning')
      return
    }
    setConfig({ provider })
  }

  const handlePickWorkspace = async () => {
    if (!window.mindDesktop?.ai?.pickDirectory) return
    const selected = await window.mindDesktop.ai.pickDirectory(activeAgentProfile.cwd)
    if (selected) {
      setAgentProfile(config.agentVendor, { cwd: selected })
      toast(`工作区已切换为：${selected}`, 'success')
    }
  }

  const handleAddAttachments = async () => {
    if (desktop && window.mindDesktop?.ai?.pickFiles) {
      const picked = await window.mindDesktop.ai.pickFiles(activeAgentProfile.cwd)
      if (picked.length > 0) {
        setAttachments((prev) => [...prev, ...picked.map((p) => ({ ...p, id: uid('att') }))])
      }
      return
    }
    webFileInputRef.current?.click()
  }

  const handleWebFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const added: ComposerAttachment[] = []
    for (const file of Array.from(files)) {
      const isImage = file.type.startsWith('image/')
      if (isImage) {
        const previewDataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
          reader.onerror = () => resolve('')
          reader.readAsDataURL(file)
        })
        added.push({ id: uid('att'), name: file.name, isImage: true, previewDataUrl })
      } else {
        let textContent = ''
        if (file.size <= 256 * 1024) {
          textContent = (await file.text().catch(() => '')).slice(0, 12000)
        }
        added.push({ id: uid('att'), name: file.name, isImage: false, textContent })
      }
    }
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added])
    }
  }

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? [])
    const imageItems = items.filter((item) => item.type.startsWith('image/'))
    if (imageItems.length === 0) return
    const added: ComposerAttachment[] = []
    for (const item of imageItems) {
      const file = item.getAsFile()
      if (!file) continue
      const previewDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
        reader.onerror = () => resolve('')
        reader.readAsDataURL(file)
      })
      added.push({
        id: uid('att'),
        name: file.name || `粘贴图片-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.png`,
        isImage: true,
        previewDataUrl,
      })
    }
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added])
    }
  }

  // 监听 Computer Use 全局快捷键唤起：自动切到 Agent 模式、聚焦输入框并开启语音输入
  useEffect(() => {
    const onSummon = (ev: Event) => {
      const detail = (ev as CustomEvent<{ autoVoice?: boolean }>).detail
      if (config.provider !== 'agent') {
        setConfig({ provider: 'agent' })
      }
      window.setTimeout(() => {
        textareaRef.current?.focus()
        if (detail?.autoVoice && desktop && window.mindDesktop?.ai?.triggerVoiceInput) {
          setListening(true)
          void window.mindDesktop.ai.triggerVoiceInput().then((res) => {
            window.setTimeout(() => setListening(false), 1200)
            if (!res.ok && res.message) toast(res.message, 'warning')
          })
        }
      }, 120)
    }
    window.addEventListener('mind:quick-voice-summon', onSummon)
    return () => window.removeEventListener('mind:quick-voice-summon', onSummon)
  }, [config.provider, setConfig, desktop])

  const handleStop = () => {
    if (activeSession) {
      stopBackgroundAIMessage(activeSession.id)
    }
  }

  const handleVoiceInput = async () => {
    textareaRef.current?.focus()

    // 桌面端 Mind.exe：唤起 Windows 11 原生神经语音听写（Win + H），直接实时输入到当前输入框
    if (desktop && window.mindDesktop?.ai?.triggerVoiceInput) {
      setListening(true)
      const res = await window.mindDesktop.ai.triggerVoiceInput()
      window.setTimeout(() => setListening(false), 1200)
      if (!res.ok && res.message) {
        toast(res.message, 'warning')
      }
      return
    }

    // 浏览器 / 手机端：使用 Web Speech API 实时语音转文字
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      recognitionRef.current = null
      setListening(false)
      return
    }

    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition

    if (!SpeechRecognitionCtor) {
      toast('当前浏览器不支持网页语音识别，请使用系统键盘语音输入', 'warning')
      return
    }

    const recognition = new SpeechRecognitionCtor() as {
      lang: string
      continuous: boolean
      interimResults: boolean
      onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
      onerror: ((event: { error: string }) => void) | null
      onend: (() => void) | null
      start: () => void
      stop: () => void
    }
    recognition.lang = 'zh-CN'
    recognition.continuous = true
    recognition.interimResults = false

    recognition.onresult = (event) => {
      let transcript = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript
        }
      }
      if (transcript) {
        setInput((prev) => (prev ? `${prev}${transcript}` : transcript))
      }
    }
    recognition.onerror = () => {
      setListening(false)
      recognitionRef.current = null
    }
    recognition.onend = () => {
      setListening(false)
      recognitionRef.current = null
    }

    recognitionRef.current = recognition
    setListening(true)
    recognition.start()
  }

  const handleSend = async (overrideText?: string) => {
    const rawText = (overrideText ?? input).trim()
    const currentAttachments = overrideText ? [] : attachments
    if ((!rawText && currentAttachments.length === 0) || streaming) return

    if (!configured) {
      toast(
        config.provider === 'api'
          ? `请先点击右上角「配置」填写 ${activeVendor.label} 的 API Key`
          : `当前环境无法连接本地 ${activeAgentMeta.shortLabel}，请点击右上角「配置」检查`,
        'warning',
      )
      setShowConfigModal(true)
      return
    }

    // 组装发给模型的实际文本（包含附件路径或文本内容）与界面展示文本
    const attachmentSummaryLines = currentAttachments.map((att) =>
      att.path ? `[附件：${att.name} (${att.path})]` : `[附件：${att.name}]`,
    )
    const displayContent = [rawText, attachmentSummaryLines.length > 0 ? attachmentSummaryLines.join('\n') : '']
      .filter(Boolean)
      .join('\n\n')

    // 若以 /skill-id 开头，自动展开对应已启用的 Skill 完整执行指令给模型，界面气泡仍保持简洁显示
    const { prompt: expandedRawText } = expandSlashSkillPrompt(rawText)

    const modelPayloadParts: string[] = []
    if (expandedRawText) modelPayloadParts.push(expandedRawText)
    if (currentAttachments.length > 0) {
      const attBlocks = currentAttachments.map((att) => {
        if (config.provider === 'agent' && att.path) {
          return `- 文件「${att.name}」路径：${att.path}（请直接读取该文件）`
        }
        if (att.textContent) {
          return `- 文件「${att.name}」内容：\n\`\`\`\n${att.textContent}\n\`\`\``
        }
        return `- 附件「${att.name}」${att.path ? `（路径：${att.path}）` : ''}`
      })
      modelPayloadParts.push(`附带文件：\n${attBlocks.join('\n')}`)
    }
    const promptForModel = modelPayloadParts.join('\n\n')

    const session = activeSession ?? createSession(config.provider)
    const historySnapshot = session.messages.slice()
    if (!overrideText) {
      setInput('')
      setAttachments([])
    }

    // 交由全局后台执行器运行：切到其他页面或最小化都不会中断，完成后自动桌面通知
    void runBackgroundAIMessage({
      sessionId: session.id,
      displayContent,
      promptForModel,
      historySnapshot,
    })
  }

  if (notebookMode) {
    return (
      <>
        <NotebookLMPanel
          onSwitchMainTab={(tab) => {
            if (tab === 'notebook') return
            setNotebookMode(false)
            handleProviderSwitch(tab)
          }}
          onOpenConfig={() => setShowConfigModal(true)}
        />
        <Modal
          open={showConfigModal}
          title="AI设置"
          subtitle="配置本地 Agent（Antigravity / Claude Code / Codex / 自定义）与多厂商 AI对话 API"
          onClose={() => setShowConfigModal(false)}
          width="max-w-3xl"
        >
          <AISettingsCard embedded />
        </Modal>
      </>
    )
  }

  return (
    <>
      <input
        ref={webFileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleWebFileSelect(e.target.files)
          e.target.value = ''
        }}
      />

      <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col gap-3 lg:h-[calc(100vh-2.6rem)] lg:flex-row">
        {/* 左侧历史对话栏（Agent 与 AI对话 各自独立显示） */}
        <aside className="card flex shrink-0 flex-col p-3 lg:w-[232px]">
          <button
            type="button"
            onClick={() => {
              if (streaming) handleStop()
              createSession(config.provider)
              textareaRef.current?.focus()
            }}
            className="btn btn-primary btn-sm w-full justify-center"
          >
            <Plus size={14} />
            新建{config.provider === 'agent' ? ' Agent ' : ' AI '}对话
          </button>

          <div className="mt-3 flex flex-1 gap-1.5 overflow-x-auto lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
            {visibleSessions.length === 0 ? (
              <div className="hidden flex-1 flex-col items-center justify-center px-3 text-center text-[12px] text-navy-400 dark:text-ink-500 lg:flex">
                <MessageSquare size={20} className="mb-2 opacity-50" />
                暂无{config.provider === 'agent' ? ' Agent ' : ' AI对话 '}历史
              </div>
            ) : (
              visibleSessions.map((s) => {
                const isActive = s.id === activeSession?.id
                return (
                  <div
                    key={s.id}
                    onClick={() => {
                      if (streaming) return
                      selectSession(config.provider, s.id)
                    }}
                    style={
                      isActive
                        ? {
                            borderColor: 'var(--accent-strong)',
                            backgroundColor: 'var(--accent-soft)',
                          }
                        : undefined
                    }
                    className={cn(
                      'group flex shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-[12.5px] transition-colors lg:w-full',
                      isActive
                        ? 'font-semibold text-navy-900 dark:text-ink-50'
                        : 'border-transparent text-navy-600 hover:bg-navy-50/80 dark:text-ink-300 dark:hover:bg-white/5',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{s.title}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[10.5px] font-normal text-navy-400 dark:text-ink-400">
                        <span>{s.provider === 'agent' ? 'Agent' : 'AI对话'}</span>
                        <span>·</span>
                        <span>{s.messages.length} 条</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      title="删除对话"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (streaming && isActive) handleStop()
                        deleteSession(s.id)
                      }}
                      className="rounded-lg p-1 text-navy-400 opacity-70 transition-opacity hover:bg-danger-50 hover:text-danger-600 dark:hover:bg-danger-900/30 dark:hover:text-danger-300 lg:opacity-0 lg:group-hover:opacity-100"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </aside>

        {/* 主对话区域 */}
        <section className="card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* 顶部引擎与模型控制条 */}
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-4 py-2.5 dark:border-ink-800">
            <div className="flex flex-wrap items-center gap-2">
              {/* 引擎切换胶囊：Agent / AI对话 */}
              <div className="inline-flex rounded-xl border border-navy-100 bg-navy-50/70 p-0.5 dark:border-ink-800 dark:bg-ink-900/60">
                <button
                  type="button"
                  onClick={() => handleProviderSwitch('agent')}
                  style={
                    config.provider === 'agent'
                      ? { backgroundColor: 'var(--accent-fill)', color: '#fff' }
                      : undefined
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-all',
                    config.provider === 'agent'
                      ? 'shadow-sm'
                      : 'text-navy-500 hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100',
                  )}
                >
                  <Terminal size={13} />
                  Agent
                </button>
                <button
                  type="button"
                  onClick={() => handleProviderSwitch('api')}
                  style={
                    config.provider === 'api'
                      ? { backgroundColor: 'var(--accent-fill)', color: '#fff' }
                      : undefined
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-all',
                    config.provider === 'api'
                      ? 'shadow-sm'
                      : 'text-navy-500 hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100',
                  )}
                >
                  <Sparkles size={13} />
                  AI对话
                </button>
                <button
                  type="button"
                  onClick={() => setNotebookMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold text-navy-500 transition-all hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100"
                >
                  <BookMarked size={13} />
                  资料库
                </button>
              </div>

              {/* 模型选择器 */}
              {config.provider === 'agent' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={config.agentVendor}
                    onChange={(e) => setConfig({ agentVendor: e.target.value as AgentVendorId })}
                    className="h-8 rounded-xl border border-navy-100 bg-white/80 px-2.5 text-[12px] font-medium text-navy-700 outline-none dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-200"
                  >
                    {AGENT_VENDORS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.shortLabel}
                      </option>
                    ))}
                  </select>
                  {agentModelOptions.length > 0 ? (
                    <select
                      value={activeAgentProfile.model}
                      onChange={(e) => setAgentProfile(config.agentVendor, { model: e.target.value })}
                      className="h-8 rounded-xl border border-navy-100 bg-white/80 px-2.5 text-[12px] font-medium text-navy-700 outline-none dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-200"
                    >
                      {agentModelOptions.map((m) => (
                        <option key={m.id || '__default__'} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={config.apiVendor}
                    onChange={(e) => setConfig({ apiVendor: e.target.value as APIVendorId })}
                    className="h-8 rounded-xl border border-navy-100 bg-white/80 px-2.5 text-[12px] font-medium text-navy-700 outline-none dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-200"
                  >
                    {API_VENDORS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.shortLabel}
                      </option>
                    ))}
                  </select>
                  {apiModelOptions.length > 0 ? (
                    <select
                      value={activeProfile.model}
                      onChange={(e) => setAPIProfile(activeVendor.id, { model: e.target.value })}
                      className="h-8 max-w-[260px] rounded-xl border border-navy-100 bg-white/80 px-2.5 text-[12px] font-medium text-navy-700 outline-none dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-200"
                    >
                      {apiModelOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                      {!apiModelOptions.some((m) => m.id === activeProfile.model) && activeProfile.model ? (
                        <option value={activeProfile.model}>{activeProfile.model}</option>
                      ) : null}
                    </select>
                  ) : (
                    <span className="rounded-xl border border-navy-100 px-2.5 py-1 font-mono text-[11.5px] text-navy-500 dark:border-ink-800 dark:text-ink-300">
                      {activeProfile.model || '未填模型'}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2">
              {/* 点击「配置」直接在当前 AI 页面弹窗配置，不跳转页面 */}
              <button
                type="button"
                onClick={() => setShowConfigModal(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-navy-100 px-2.5 text-[11.5px] font-medium text-navy-600 transition-colors hover:border-navy-200 hover:text-navy-900 dark:border-ink-800 dark:text-ink-300 dark:hover:text-ink-50"
              >
                <Settings2 size={13} />
                配置
              </button>
            </div>
          </header>

          {/* 消息流区域 */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 lg:px-6">
            {!activeSession || activeSession.messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-6">
                <div
                  className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
                >
                  <Bot size={26} />
                </div>
                <h2 className="text-[20px] font-bold text-navy-900 dark:text-ink-50">
                  Mind {config.provider === 'agent' ? 'Agent' : 'AI对话'}
                </h2>
                <p className="mt-1.5 text-center text-[13px] text-navy-400 dark:text-ink-400">
                  {config.provider === 'agent'
                    ? `当前为 Agent 模式（${activeAgentMeta.label}，支持本地文件、Skill、MCP 插件与多轮会话）`
                    : configured
                      ? `当前为 AI对话模式（${activeVendor.label} · ${activeProfile.model}）`
                      : `尚未配置 ${activeVendor.label} 的 API Key，点击右上角「配置」即可连接`}
                </p>

                {!configured ? (
                  <button
                    type="button"
                    onClick={() => setShowConfigModal(true)}
                    className="btn btn-primary btn-sm mt-4"
                  >
                    <Settings2 size={14} />
                    打开 AI设置
                  </button>
                ) : null}

                <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {QUICK_PROMPTS.map(({ title, desc, icon: Icon, prompt }) => (
                    <button
                      key={title}
                      type="button"
                      onClick={() => void handleSend(prompt)}
                      className="group flex items-start gap-3 rounded-xl border border-navy-100 bg-white/60 p-3.5 text-left transition-all hover:bg-navy-50/70 dark:border-ink-800 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                    >
                      <div
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
                      >
                        <Icon size={16} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-navy-900 dark:text-ink-50">{title}</p>
                        <p className="mt-0.5 text-[11.5px] text-navy-400 dark:text-ink-400">{desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto flex max-w-3xl flex-col gap-4">
                {activeSession.messages.map((msg) => {
                  const isUser = msg.role === 'user'
                  const msgVendorLabel = msg.vendor ? getAPIVendorMeta(msg.vendor).shortLabel : 'AI对话'
                  return (
                    <div key={msg.id} className={cn('flex gap-3', isUser ? 'justify-end' : 'justify-start')}>
                      {!isUser ? (
                        <div
                          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
                        >
                          {msg.provider === 'agent' ? <Terminal size={14} /> : <Sparkles size={14} />}
                        </div>
                      ) : null}

                      <div
                        style={isUser ? { backgroundColor: 'var(--accent-fill)', color: '#fff' } : undefined}
                        className={cn(
                          'group relative max-w-[85%] rounded-2xl px-4 py-3',
                          !isUser && 'border border-navy-100 bg-white/80 dark:border-ink-800 dark:bg-white/[0.04]',
                        )}
                      >
                        {isUser ? (
                          <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{msg.content}</p>
                        ) : (
                          <>
                            {msg.content ? <SimpleMarkdown content={msg.content} /> : null}

                            {msg.statusText ? (
                              <div className="mt-1.5 flex items-center gap-2 text-[12px] text-navy-400 dark:text-ink-400">
                                <Loader2 size={13} className="animate-spin" style={{ color: 'var(--accent-strong)' }} />
                                <span>{msg.statusText}</span>
                              </div>
                            ) : null}

                            {msg.error ? (
                              <div className="mt-2 flex items-start gap-2 rounded-xl border border-danger-200 bg-danger-50/80 px-3 py-2 text-[12px] text-danger-700 dark:border-danger-900/60 dark:bg-danger-900/25 dark:text-danger-200">
                                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                                <span className="whitespace-pre-wrap break-all">{msg.error}</span>
                              </div>
                            ) : null}

                            {msg.content && !msg.statusText ? (
                              <div className="mt-2 flex items-center justify-between gap-3 border-t border-navy-100/70 pt-1.5 text-[10.5px] text-navy-400 dark:border-ink-800/80 dark:text-ink-500">
                                <span>
                                  {msg.provider === 'agent'
                                    ? `Agent · ${getAgentVendorMeta(msg.agentVendor ?? 'antigravity').shortLabel}`
                                    : `AI对话 · ${msgVendorLabel}`}
                                  {msg.model ? ` · ${msg.model}` : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(msg.content)
                                    setCopiedMsgId(msg.id)
                                    window.setTimeout(() => setCopiedMsgId(null), 1500)
                                  }}
                                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-navy-100 hover:text-navy-700 dark:hover:bg-white/10 dark:hover:text-ink-200"
                                >
                                  {copiedMsgId === msg.id ? <Check size={11} /> : <Copy size={11} />}
                                  {copiedMsgId === msg.id ? '已复制' : '复制'}
                                </button>
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>

                      {isUser ? (
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-600 dark:bg-ink-800 dark:text-ink-300">
                          <User size={14} />
                        </div>
                      ) : null}
                    </div>
                  )
                })}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* 底部：上方可点击切换的工作区 + 流光输入框（带 + 添加附件）+ 右侧无边框额度/余额 */}
          <footer className="border-t border-navy-100 px-4 py-3 dark:border-ink-800">
            <div className="mx-auto max-w-4xl">
              {/* 工作区栏（位于输入框上方，点击即可切换工作区） */}
              {config.provider === 'agent' ? (
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => void handlePickWorkspace()}
                    disabled={!desktop}
                    title="点击切换工作区目录"
                    className="inline-flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-medium text-navy-500 transition-colors hover:bg-navy-100/80 hover:text-navy-900 disabled:cursor-default dark:text-ink-300 dark:hover:bg-white/10 dark:hover:text-ink-50"
                  >
                    <FolderOpen size={13} className="shrink-0" style={{ color: 'var(--accent-strong)' }} />
                    <span className="shrink-0 text-navy-400 dark:text-ink-400">工作区：</span>
                    <span className="truncate font-mono">{activeAgentProfile.cwd || '点击选择工作区目录'}</span>
                  </button>
                  {activeSession?.agyConversationId ? (
                    <span className="shrink-0 font-mono text-[10.5px] text-navy-400 opacity-80 dark:text-ink-500">
                      多轮记忆中
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                {/* 流光边框输入框（Antigravity 风格：顶部附件预览 + 文本输入 + 左下角 + 号添加按钮 + 右下角发送） */}
                <div className="relative min-w-0 flex-1">
                  {/* 输入 / 弹出的 Slash Skill 选择浮层（置于流光容器外层避免 overflow-hidden 裁切） */}
                  {showSlashMenu ? (
                    <div className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-2xl border border-navy-200/80 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#1d1e25]/95">
                      <div className="max-h-64 overflow-y-auto py-1.5">
                        {filteredSlashSkills.map((skill, idx) => {
                          const active = idx === slashIndex
                          return (
                            <button
                              key={skill.id}
                              type="button"
                              onMouseEnter={() => setSlashIndex(idx)}
                              onMouseDown={(e) => {
                                e.preventDefault()
                                handleSelectSlashSkill(skill)
                              }}
                              className={cn(
                                'flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors',
                                active
                                  ? 'bg-navy-100/90 dark:bg-white/10'
                                  : 'hover:bg-navy-50 dark:hover:bg-white/[0.06]',
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Sparkles
                                  size={14}
                                  style={active ? { color: 'var(--accent-strong)' } : undefined}
                                  className={cn(
                                    'shrink-0',
                                    !active && 'text-navy-400 dark:text-ink-400',
                                  )}
                                />
                                <span className="shrink-0 font-mono text-[13px] font-semibold text-navy-900 dark:text-ink-50">
                                  {skill.id}
                                </span>
                                <span className="truncate text-[12px] text-navy-400 dark:text-ink-400">
                                  {skill.tagline}
                                </span>
                              </div>
                              <span className="shrink-0 text-[11px] text-navy-400 dark:text-ink-500">
                                {skill.source === 'local'
                                  ? '本机 Skill'
                                  : skill.source === 'custom'
                                    ? '自定义'
                                    : skill.category}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                      <div className="flex items-center justify-between border-t border-navy-100/80 px-3.5 py-1.5 text-[10.5px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                        <span>↑↓ 选择 · Enter / Tab 确认 · Esc 关闭</span>
                        <span>设置 → Skill 可管理或新建</span>
                      </div>
                    </div>
                  ) : null}

                  <div className="aurora-border-card rounded-2xl">
                    <div className="relative z-10 flex flex-col rounded-2xl bg-white/95 p-2.5 dark:bg-[#191a20]/95">
                      {/* 已添加的图片/文件预览 */}
                      {attachments.length > 0 ? (
                        <div className="mb-2 flex flex-wrap gap-2 px-1">
                          {attachments.map((att) => (
                            <div
                              key={att.id}
                              className="group relative flex items-center gap-2 rounded-xl border border-navy-100 bg-navy-50/70 p-1.5 pr-2.5 dark:border-white/10 dark:bg-white/[0.06]"
                            >
                              {att.isImage && att.previewDataUrl ? (
                                <img
                                  src={att.previewDataUrl}
                                  alt={att.name}
                                  className="h-10 w-10 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-100 text-navy-500 dark:bg-white/10 dark:text-ink-300">
                                  <FileText size={15} />
                                </div>
                              )}
                              <span className="max-w-[140px] truncate text-[11.5px] text-navy-700 dark:text-ink-200">
                                {att.name}
                              </span>
                              <button
                                type="button"
                                title="移除"
                                onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                                className="ml-0.5 rounded-full bg-navy-200/80 p-0.5 text-navy-600 hover:bg-danger-500 hover:text-white dark:bg-white/15 dark:text-ink-200"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      <div className="flex items-start gap-2">
                        <textarea
                          ref={textareaRef}
                          rows={2}
                          value={input}
                          onChange={(e) => {
                            setInput(e.target.value)
                            setSlashDismissed(false)
                          }}
                          onPaste={(e) => void handlePaste(e)}
                          onKeyDown={(e) => {
                            if (showSlashMenu) {
                              if (e.key === 'ArrowDown') {
                                e.preventDefault()
                                setSlashIndex((prev) => (prev + 1) % filteredSlashSkills.length)
                                return
                              }
                              if (e.key === 'ArrowUp') {
                                e.preventDefault()
                                setSlashIndex(
                                  (prev) => (prev - 1 + filteredSlashSkills.length) % filteredSlashSkills.length,
                                )
                                return
                              }
                              if (e.key === 'Enter' || e.key === 'Tab') {
                                e.preventDefault()
                                const target = filteredSlashSkills[slashIndex] ?? filteredSlashSkills[0]
                                if (target) handleSelectSlashSkill(target)
                                return
                              }
                              if (e.key === 'Escape') {
                                e.preventDefault()
                                setSlashDismissed(true)
                                return
                              }
                            }
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault()
                              void handleSend()
                            }
                          }}
                          placeholder={
                            config.provider === 'agent'
                              ? `向 ${activeAgentMeta.shortLabel} 发送任务，或输入 /技能 指令…（Enter 发送，Shift+Enter 换行）`
                              : `向 ${activeVendor.shortLabel} 提问…（Enter 发送，Shift+Enter 换行）`
                          }
                          className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-1.5 py-1 text-[13.5px] leading-relaxed text-navy-900 outline-none placeholder:text-navy-400 dark:text-ink-50 dark:placeholder:text-ink-500"
                        />
                        <button
                          type="button"
                          onClick={() => void handleVoiceInput()}
                          title={listening ? '正在语音输入…' : '语音输入'}
                          className={cn(
                            'mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors',
                            listening
                              ? 'bg-navy-100 text-navy-900 dark:bg-white/15 dark:text-white'
                              : 'text-navy-500 hover:bg-navy-100/70 hover:text-navy-900 dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-white',
                          )}
                        >
                          <Mic size={16} className={listening ? 'animate-pulse' : ''} />
                        </button>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 px-0.5">
                        {/* 左下角圆形 + 按钮（添加图片或文件） */}
                        <button
                          type="button"
                          onClick={() => void handleAddAttachments()}
                          title="添加文件或图片（也支持直接 Ctrl+V 粘贴截图）"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-navy-200/80 bg-navy-50/80 text-navy-600 transition-colors hover:bg-navy-100 hover:text-navy-900 dark:border-white/15 dark:bg-white/[0.06] dark:text-ink-200 dark:hover:bg-white/15 dark:hover:text-white"
                        >
                          <Plus size={15} />
                        </button>

                        {streaming ? (
                          <button
                            type="button"
                            onClick={handleStop}
                            title="停止生成"
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-danger-600 px-3 text-[12px] font-semibold text-white transition-colors hover:bg-danger-700"
                          >
                            <Square size={11} fill="currentColor" />
                            停止
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleSend()}
                            disabled={!input.trim() && attachments.length === 0}
                            style={{ backgroundColor: 'var(--accent-fill)', color: '#fff' }}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold transition-all hover:brightness-110 disabled:opacity-40"
                          >
                            <Send size={12} />
                            发送
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 插件 1：无边框极简额度 / 余额小组件（点击可刷新） */}
                {quotaPluginEnabled ? (
                  <div className="flex shrink-0 flex-col justify-center px-1.5 py-1 sm:w-[144px]">
                    {config.provider === 'agent' ? (
                      config.agentVendor === 'antigravity' ? (
                        agyUsageError ? (
                          <button
                            type="button"
                            onClick={() => void refreshAgyUsage()}
                            className="text-left text-[11px] text-danger-500 hover:underline"
                            title={agyUsageError}
                          >
                            额度刷新失败，点击重试
                          </button>
                        ) : (
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => void refreshAgyUsage()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') void refreshAgyUsage()
                            }}
                            title="点击刷新 5小时与周额度"
                            className="cursor-pointer space-y-2.5 transition-opacity hover:opacity-85"
                          >
                            <div>
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-navy-500 dark:text-ink-300">5小时额度</span>
                                <span className="font-mono font-bold text-navy-800 dark:text-ink-100">
                                  {matchedQuota.fiveHour ? matchedQuota.fiveHour.percentStr : agyUsageLoading ? '…' : '--'}
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-navy-100 dark:bg-white/10">
                                <div
                                  className="progress-aurora h-full rounded-full transition-all duration-500"
                                  style={{ width: `${matchedQuota.fiveHour?.percent ?? 0}%` }}
                                />
                              </div>
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-navy-500 dark:text-ink-300">周额度</span>
                                <span className="font-mono font-bold text-navy-800 dark:text-ink-100">
                                  {matchedQuota.weekly ? matchedQuota.weekly.percentStr : agyUsageLoading ? '…' : '--'}
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-navy-100 dark:bg-white/10">
                                <div
                                  className="h-full rounded-full transition-all duration-500"
                                  style={{
                                    width: `${matchedQuota.weekly?.percent ?? 0}%`,
                                    backgroundColor: 'var(--accent-fill)',
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        )
                      ) : (
                        <div className="text-[11px] text-navy-400 dark:text-ink-400">
                          <p className="font-semibold text-navy-700 dark:text-ink-200">{activeAgentMeta.shortLabel}</p>
                          <p className="mt-0.5 text-[10.5px]">本地 CLI 计费</p>
                        </div>
                      )
                    ) : (
                      <div className="space-y-1" title={apiBalance?.detail}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] text-navy-400 dark:text-ink-400">{activeVendor.shortLabel} 余额</span>
                          <button
                            type="button"
                            onClick={() => void refreshAPIBalance()}
                            disabled={apiBalanceLoading}
                            title="刷新余额"
                            className="rounded p-0.5 text-navy-400 hover:bg-navy-100 hover:text-navy-700 dark:text-ink-400 dark:hover:bg-white/10 dark:hover:text-ink-100"
                          >
                            <RefreshCw size={11} className={apiBalanceLoading ? 'animate-spin' : ''} />
                          </button>
                        </div>
                        <p className="truncate font-mono text-[15px] font-bold text-navy-900 dark:text-ink-50">
                          {apiBalanceLoading ? '查询中…' : apiBalance?.balanceText ?? '--'}
                        </p>
                        {apiBalance?.billingUrl ? (
                          <a
                            href={apiBalance.billingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[10.5px] hover:underline"
                            style={{ color: 'var(--accent-strong)' }}
                          >
                            查看账单
                            <ExternalLink size={9} />
                          </a>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </footer>
        </section>
      </div>

      {/* 页内 AI设置弹窗（点击右上角「配置」直接弹出，不跳转页面） */}
      <Modal
        open={showConfigModal}
        title="AI设置"
        subtitle="配置本地 Agent（Antigravity / Claude Code / Codex / 自定义）与多厂商 AI对话 API"
        onClose={() => setShowConfigModal(false)}
        width="max-w-3xl"
      >
        <AISettingsCard embedded />
      </Modal>
    </>
  )
}
