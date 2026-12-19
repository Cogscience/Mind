import { create } from 'zustand'
import { diffDays, todayISO, weekDays } from './date'
import { isDesktopHost, type AgyModelOption, type AgyStreamEvent } from './desktopBridge'
import { uid } from './utils'
import { useWorkspaceStore } from '../store/workspace'

export type AIProvider = 'antigravity' | 'gemini-cli' | 'gemini'
export type AgyPermissionMode = 'auto' | 'accept-edits' | 'plan' | 'bypass'
export type GeminiCliApprovalMode = 'default' | 'auto_edit' | 'yolo' | 'plan'

export interface AIConfig {
  provider: AIProvider
  agyPath: string
  agyCwd: string
  agyModel: string
  agyPermissionMode: AgyPermissionMode
  agyCachedModels: AgyModelOption[]
  geminiCliPath: string
  geminiCliCwd: string
  geminiCliModel: string
  geminiCliApprovalMode: GeminiCliApprovalMode
  geminiCliCachedModels: AgyModelOption[]
  geminiApiKey: string
  geminiModel: string
  geminiBaseUrl: string
  includeMindContext: boolean
  systemPrompt: string
}

export interface AIMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  provider?: AIProvider
  model?: string
  statusText?: string
  error?: string
}

export interface AISession {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  provider: AIProvider
  agyConversationId?: string
  geminiCliSessionId?: string
  messages: AIMessage[]
}

export const AI_CONFIG_KEY = 'mind:ai-config:v1'
export const AI_SESSIONS_KEY = 'mind:ai-sessions:v1'

export const DEFAULT_AGY_MODELS: AgyModelOption[] = [
  { id: 'gemini-4-neon-medium', label: 'Gemini Neon (Medium)' },
  { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)' },
  { id: 'gemini-4-carbon-medium', label: 'Gemini Carbon (Medium)' },
  { id: 'gemini-4-hydrogen-medium', label: 'Gemini Hydrogen (Medium)' },
  { id: 'gemini-pro-orchestrator-neon', label: 'Orchestrator (Neon)' },
  { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)' },
  { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' },
]

export const DEFAULT_GEMINI_CLI_MODELS: AgyModelOption[] = [
  { id: 'auto', label: 'Auto（自动选择最佳模型）' },
  { id: 'gemini-2.5-pro', label: 'gemini-2.5-pro' },
  { id: 'gemini-3.5-flash', label: 'gemini-3.5-flash' },
  { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite' },
]

export const GEMINI_MODEL_PRESETS: Array<{ id: string; label: string }> = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash（推荐 · 快速均衡）' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro（深度推理）' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite（极速轻量）' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
]

export const DEFAULT_SYSTEM_PROMPT =
  '你是内置在 Mind 个人规划与科研自律工作台中的智能助手。请用清晰、简洁、可执行的中文回答；当提供用户的 Mind 上下文时，请结合其项目进度、截止日期、学习计划与专注数据给出具体建议。'

export function createDefaultAIConfig(): AIConfig {
  return {
    provider: isDesktopHost() ? 'antigravity' : 'gemini',
    agyPath: '',
    agyCwd: '',
    agyModel: 'gemini-4-neon-medium',
    agyPermissionMode: 'auto',
    agyCachedModels: DEFAULT_AGY_MODELS,
    geminiCliPath: '',
    geminiCliCwd: '',
    geminiCliModel: 'auto',
    geminiCliApprovalMode: 'default',
    geminiCliCachedModels: DEFAULT_GEMINI_CLI_MODELS,
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    geminiBaseUrl: 'https://generativelanguage.googleapis.com',
    includeMindContext: true,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
  }
}

function loadAIConfig(): AIConfig {
  const defaults = createDefaultAIConfig()
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<AIConfig>
    return {
      ...defaults,
      ...parsed,
      provider:
        parsed.provider === 'antigravity' || parsed.provider === 'gemini-cli' || parsed.provider === 'gemini'
          ? parsed.provider
          : defaults.provider,
      agyCachedModels:
        Array.isArray(parsed.agyCachedModels) && parsed.agyCachedModels.length > 0
          ? parsed.agyCachedModels
          : defaults.agyCachedModels,
      geminiCliCachedModels:
        Array.isArray(parsed.geminiCliCachedModels) && parsed.geminiCliCachedModels.length > 0
          ? parsed.geminiCliCachedModels
          : defaults.geminiCliCachedModels,
    }
  } catch {
    return defaults
  }
}

function saveAIConfig(config: AIConfig) {
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(config))
  } catch {
    // ignore storage quota errors
  }
}

function loadAISessions(): AISession[] {
  try {
    const raw = localStorage.getItem(AI_SESSIONS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed as AISession[]
  } catch {
    return []
  }
}

function saveAISessions(sessions: AISession[]) {
  try {
    localStorage.setItem(AI_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 60)))
  } catch {
    // ignore
  }
}

interface AIStoreState {
  config: AIConfig
  sessions: AISession[]
  activeSessionId: string | null
  setConfig: (patch: Partial<AIConfig>) => void
  resetConfig: () => void
  createSession: (provider?: AIProvider) => AISession
  selectSession: (id: string) => void
  deleteSession: (id: string) => void
  updateSession: (id: string, updater: (session: AISession) => AISession) => void
  appendMessage: (sessionId: string, msg: AIMessage) => void
  updateMessage: (sessionId: string, messageId: string, updater: (msg: AIMessage) => AIMessage) => void
}

const initialConfig = loadAIConfig()
const initialSessions = loadAISessions()

export const useAIStore = create<AIStoreState>((set, get) => ({
  config: initialConfig,
  sessions: initialSessions,
  activeSessionId: initialSessions[0]?.id ?? null,

  setConfig: (patch) => {
    const next = { ...get().config, ...patch }
    saveAIConfig(next)
    set({ config: next })
  },

  resetConfig: () => {
    const next = createDefaultAIConfig()
    saveAIConfig(next)
    set({ config: next })
  },

  createSession: (provider) => {
    const now = new Date().toISOString()
    const session: AISession = {
      id: uid('ai'),
      title: '新对话',
      createdAt: now,
      updatedAt: now,
      provider: provider ?? get().config.provider,
      messages: [],
    }
    const next = [session, ...get().sessions]
    saveAISessions(next)
    set({ sessions: next, activeSessionId: session.id })
    return session
  },

  selectSession: (id) => set({ activeSessionId: id }),

  deleteSession: (id) => {
    const next = get().sessions.filter((s) => s.id !== id)
    saveAISessions(next)
    const active = get().activeSessionId === id ? (next[0]?.id ?? null) : get().activeSessionId
    set({ sessions: next, activeSessionId: active })
  },

  updateSession: (id, updater) => {
    const next = get().sessions.map((s) => (s.id === id ? updater(s) : s))
    saveAISessions(next)
    set({ sessions: next })
  },

  appendMessage: (sessionId, msg) => {
    const now = new Date().toISOString()
    const next = get().sessions.map((s) => {
      if (s.id !== sessionId) return s
      const isFirstUser = s.messages.length === 0 && msg.role === 'user'
      const title = isFirstUser ? msg.content.trim().replace(/\s+/g, ' ').slice(0, 22) || '新对话' : s.title
      return {
        ...s,
        title,
        updatedAt: now,
        messages: [...s.messages, msg],
      }
    })
    saveAISessions(next)
    set({ sessions: next })
  },

  updateMessage: (sessionId, messageId, updater) => {
    const next = get().sessions.map((s) => {
      if (s.id !== sessionId) return s
      return {
        ...s,
        updatedAt: new Date().toISOString(),
        messages: s.messages.map((m) => (m.id === messageId ? updater(m) : m)),
      }
    })
    saveAISessions(next)
    set({ sessions: next })
  },
}))

/** 构造当前 Mind 工作台数据摘要，用于注入 AI 上下文 */
export function buildMindContextSnapshot(): string {
  const state = useWorkspaceStore.getState()
  const today = todayISO()
  const thisWeek = new Set(weekDays(today))

  const projectMap = new Map(state.projects.map((p) => [p.id, p.name]))
  const todayTasks = state.tasks.filter(
    (t) => t.status !== 'skipped' && (t.scheduledDate === today || (!t.scheduledDate && t.dueDate === today)),
  )
  const todayLines =
    todayTasks.length > 0
      ? todayTasks.map(
          (t) =>
            `- [${t.status === 'done' ? '已完成' : '待办'}] ${t.title}${t.projectId ? `（项目：${projectMap.get(t.projectId) ?? ''}）` : ''} [${t.slot}]`,
        )
      : ['- 暂无已排期任务']

  const projectLines = state.projects.map((p) => {
    const pTasks = state.tasks.filter((t) => t.projectId === p.id && t.status !== 'skipped')
    const done = pTasks.filter((t) => t.status === 'done').length
    const rate = pTasks.length > 0 ? Math.round((done / pTasks.length) * 100) : 0
    const stages = state.projectStages
      .filter((s) => s.projectId === p.id)
      .map((s) => {
        const sTasks = pTasks.filter((t) => t.stageId === s.id)
        const sDone = sTasks.filter((t) => t.status === 'done').length
        const remain = s.endDate ? `，截止 ${s.endDate}（剩 ${diffDays(s.endDate, today)} 天）` : ''
        return `  * ${s.title}：${sDone}/${sTasks.length}${remain}`
      })
    return `- ${p.name}：${done}/${pTasks.length} (${rate}%)${stages.length ? '\n' + stages.join('\n') : ''}`
  })

  const weekFocusSeconds = state.taskFocusSessions
    .filter((f) => thisWeek.has(f.date))
    .reduce((acc, f) => acc + f.durationSeconds, 0)
  const weekFocusMinutes = Math.round(weekFocusSeconds / 60)

  const upcomingDeadlines = state.tasks
    .filter((t) => t.status !== 'done' && t.status !== 'skipped' && (t.dueDate || t.scheduledDate))
    .map((t) => {
      const target = t.dueDate || t.scheduledDate || ''
      return { title: t.title, target, days: diffDays(target, today) }
    })
    .filter((x) => x.days >= -3 && x.days <= 14)
    .sort((a, b) => a.days - b.days)
    .slice(0, 10)
    .map((x) => `- ${x.title}：${x.target}（${x.days < 0 ? `已逾期 ${-x.days} 天` : x.days === 0 ? '今天截止' : `剩 ${x.days} 天`}）`)

  return [
    `[Mind 工作台实时上下文 · 日期：${today}]`,
    `本周累计专注：${weekFocusMinutes} 分钟`,
    `今日任务：\n${todayLines.join('\n')}`,
    `项目与子项目进展：\n${projectLines.length ? projectLines.join('\n') : '- 暂无项目'}`,
    upcomingDeadlines.length ? `近期临近截止/排期任务（14天内）：\n${upcomingDeadlines.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function isAIConfigured(config: AIConfig): boolean {
  if (config.provider === 'antigravity' || config.provider === 'gemini-cli') {
    return isDesktopHost() && Boolean(window.mindDesktop?.ai)
  }
  return Boolean(config.geminiApiKey.trim())
}

/** 测试 Gemini API 连通性 */
export async function testGeminiConnection(config: AIConfig): Promise<{ ok: boolean; message: string }> {
  const apiKey = config.geminiApiKey.trim()
  if (!apiKey) {
    return { ok: false, message: '请先填写 Gemini API Key' }
  }
  const baseUrl = (config.geminiBaseUrl.trim() || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '')
  const model = config.geminiModel.trim() || 'gemini-2.5-flash'
  try {
    const res = await fetch(`${baseUrl}/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(apiKey)}`)
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      return { ok: false, message: `连接失败（HTTP ${res.status}）：${text.slice(0, 160)}` }
    }
    const data = (await res.json()) as { displayName?: string; name?: string }
    return { ok: true, message: `Gemini 连接成功：${data.displayName || data.name || model}` }
  } catch (err) {
    return {
      ok: false,
      message: `网络请求失败：${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

export interface StreamCallbacks {
  onDelta: (text: string) => void
  onStatus?: (status: string) => void
  onConversationId?: (conversationId: string) => void
  onDone?: () => void
  onError: (message: string) => void
}

/** 通过 Gemini REST API 流式对话（桌面端 & 手机网页版通用） */
export async function streamGeminiChat(
  config: AIConfig,
  history: AIMessage[],
  userText: string,
  callbacks: StreamCallbacks,
  signal: AbortSignal,
): Promise<void> {
  const apiKey = config.geminiApiKey.trim()
  if (!apiKey) {
    callbacks.onError('未配置 Gemini API Key，请先在「数据设置 → AI 助手配置」中填写。')
    return
  }

  const baseUrl = (config.geminiBaseUrl.trim() || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '')
  const model = config.geminiModel.trim() || 'gemini-2.5-flash'
  const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`

  const systemParts: string[] = []
  if (config.systemPrompt.trim()) systemParts.push(config.systemPrompt.trim())
  if (config.includeMindContext) systemParts.push(buildMindContextSnapshot())

  const contents = [
    ...history
      .filter((m) => m.content.trim().length > 0)
      .slice(-20)
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
    { role: 'user', parts: [{ text: userText }] },
  ]

  const body: Record<string, unknown> = { contents }
  if (systemParts.length > 0) {
    body.systemInstruction = { parts: [{ text: systemParts.join('\n\n') }] }
  }

  try {
    callbacks.onStatus?.('正在连接 Gemini…')
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      callbacks.onError(`Gemini API 错误（HTTP ${res.status}）：${errText.slice(0, 260)}`)
      return
    }

    if (!res.body) {
      callbacks.onError('Gemini 未返回流式响应体')
      return
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const jsonStr = trimmed.slice(5).trim()
        if (!jsonStr || jsonStr === '[DONE]') continue
        try {
          const parsed = JSON.parse(jsonStr) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
          }
          const parts = parsed.candidates?.[0]?.content?.parts ?? []
          for (const part of parts) {
            if (part.text) {
              callbacks.onDelta(part.text)
            }
          }
        } catch {
          // ignore partial SSE JSON
        }
      }
    }

    callbacks.onDone?.()
  } catch (err) {
    if (signal.aborted) {
      callbacks.onDone?.()
      return
    }
    callbacks.onError(`Gemini 请求失败：${err instanceof Error ? err.message : String(err)}`)
  }
}

/** 通过本地 Antigravity CLI (agy.exe) 流式对话（类似 Obsidian 的 Claudian） */
export async function streamAntigravityChat(
  config: AIConfig,
  userText: string,
  existingConversationId: string | undefined,
  callbacks: StreamCallbacks,
): Promise<{ requestId: string; abort: () => void } | null> {
  const bridge = window.mindDesktop?.ai
  if (!bridge) {
    callbacks.onError('当前环境不是桌面端 Mind.exe，无法直接调用本地 Antigravity CLI。请在「数据设置」中切换到 Gemini API 模式。')
    return null
  }

  const requestId = uid('agyreq')
  let receivedDelta = false
  let finished = false

  // 仅在首轮对话时注入系统提示与 Mind 上下文，后续轮次由 --conversation 保持上下文记忆
  let finalPrompt = userText
  if (!existingConversationId) {
    const prefixParts: string[] = []
    if (config.systemPrompt.trim()) {
      prefixParts.push(config.systemPrompt.trim())
    }
    if (config.includeMindContext) {
      prefixParts.push(buildMindContextSnapshot())
    }
    if (prefixParts.length > 0) {
      finalPrompt = `${prefixParts.join('\n\n')}\n\n---\n用户消息：\n${userText}`
    }
  }

  callbacks.onStatus?.('正在连接本地 Antigravity…')

  const cleanupRef = { fn: () => {} }
  const unsubscribe = bridge.onAgyEvent((ev: AgyStreamEvent) => {
    if (ev.requestId !== requestId || finished) return
    if (ev.conversationId) {
      callbacks.onConversationId?.(ev.conversationId)
    }
    if (ev.type === 'init') {
      callbacks.onStatus?.('Antigravity 已连接，正在思考…')
      return
    }
    if (ev.type === 'status' && ev.text) {
      callbacks.onStatus?.(ev.text)
      return
    }
    if (ev.type === 'delta' && ev.text) {
      receivedDelta = true
      callbacks.onDelta(ev.text)
      return
    }
    if (ev.type === 'result') {
      if (!receivedDelta && ev.response) {
        receivedDelta = true
        callbacks.onDelta(ev.response)
      }
      if (ev.error) {
        callbacks.onError(ev.error)
      }
      return
    }
    if (ev.type === 'error' && ev.error) {
      callbacks.onError(ev.error)
      return
    }
    if (ev.type === 'done') {
      finished = true
      cleanupRef.fn()
      callbacks.onDone?.()
    }
  })
  cleanupRef.fn = unsubscribe

  const startRes = await bridge.startAgy({
    requestId,
    agyPath: config.agyPath,
    prompt: finalPrompt,
    model: config.agyModel,
    cwd: config.agyCwd,
    conversationId: existingConversationId,
    permissionMode: config.agyPermissionMode,
  })

  if (!startRes.ok) {
    finished = true
    unsubscribe()
    callbacks.onError(startRes.error || '无法启动本地 Antigravity CLI')
    return null
  }

  return {
    requestId,
    abort: () => {
      if (!finished) {
        finished = true
        unsubscribe()
        void bridge.abortAgy(requestId)
        callbacks.onDone?.()
      }
    },
  }
}

/** 通过本地 Google 官方 Gemini CLI 流式对话（Google 账号 OAuth 登录，免 API Key） */
export async function streamGeminiCliChat(
  config: AIConfig,
  userText: string,
  existingSessionId: string | undefined,
  callbacks: StreamCallbacks,
): Promise<{ requestId: string; abort: () => void } | null> {
  const bridge = window.mindDesktop?.ai
  if (!bridge) {
    callbacks.onError('当前环境不是桌面端 Mind.exe，无法直接调用本地 Gemini CLI。手机端请使用 Gemini API 模式。')
    return null
  }

  const requestId = uid('gclireq')
  let finished = false

  let finalPrompt = userText
  if (!existingSessionId) {
    const prefixParts: string[] = []
    if (config.systemPrompt.trim()) {
      prefixParts.push(config.systemPrompt.trim())
    }
    if (config.includeMindContext) {
      prefixParts.push(buildMindContextSnapshot())
    }
    if (prefixParts.length > 0) {
      finalPrompt = `${prefixParts.join('\n\n')}\n\n---\n用户消息：\n${userText}`
    }
  }

  callbacks.onStatus?.('正在连接本地 Gemini CLI…')

  const cleanupRef = { fn: () => {} }
  const unsubscribe = bridge.onGeminiCliEvent((ev: AgyStreamEvent) => {
    if (ev.requestId !== requestId || finished) return
    if (ev.conversationId) {
      callbacks.onConversationId?.(ev.conversationId)
    }
    if (ev.type === 'init') {
      callbacks.onStatus?.('Gemini CLI 已连接，正在生成…')
      return
    }
    if (ev.type === 'status' && ev.text) {
      callbacks.onStatus?.(ev.text)
      return
    }
    if (ev.type === 'delta' && ev.text) {
      callbacks.onDelta(ev.text)
      return
    }
    if (ev.type === 'error' && ev.error) {
      callbacks.onError(ev.error)
      return
    }
    if (ev.type === 'done') {
      finished = true
      cleanupRef.fn()
      callbacks.onDone?.()
    }
  })
  cleanupRef.fn = unsubscribe

  const startRes = await bridge.startGeminiCli({
    requestId,
    geminiCliPath: config.geminiCliPath,
    prompt: finalPrompt,
    model: config.geminiCliModel,
    cwd: config.geminiCliCwd || config.agyCwd,
    sessionId: existingSessionId,
    approvalMode: config.geminiCliApprovalMode,
  })

  if (!startRes.ok) {
    finished = true
    unsubscribe()
    callbacks.onError(startRes.error || '无法启动本地 Gemini CLI')
    return null
  }

  return {
    requestId,
    abort: () => {
      if (!finished) {
        finished = true
        unsubscribe()
        void bridge.abortGeminiCli(requestId)
        callbacks.onDone?.()
      }
    },
  }
}
