import { create } from 'zustand'
import { diffDays, todayISO, weekDays } from './date'
import {
  isDesktopHost,
  sendSystemNotification,
  type AgyModelOption,
  type AgyStreamEvent,
  type DesktopAgentVendor,
} from './desktopBridge'
import {
  buildBrowserAgentContext,
  buildComputerUseAgentContext,
  buildNeoReadAgentContext,
  buildObsidianAgentContext,
  buildOfficeAgentContext,
  buildPluginSynergyContext,
  buildSocialAgentContext,
  buildZoteroAgentContext,
  usePluginsStore,
} from './plugins'
import { uid } from './utils'
import { toast } from '../store/ui'
import { useWorkspaceStore } from '../store/workspace'

/**
 * agent = 本地 Antigravity（类似 Obsidian Claudian，直连本机 agy）
 * api   = AI对话（支持 Gemini / ChatGPT / DeepSeek / 自定义 OpenAI 兼容 API）
 */
export type AIProvider = 'agent' | 'api'
export type AgyPermissionMode = 'auto' | 'accept-edits' | 'plan' | 'bypass'
export type AgentVendorId = DesktopAgentVendor
export type APIVendorId = 'gemini' | 'openai' | 'deepseek' | 'custom'

export interface AgentVendorProfile {
  cliPath: string
  cwd: string
  model: string
  permissionMode: AgyPermissionMode
  customArgs: string
}

export interface AgentVendorMeta {
  id: AgentVendorId
  label: string
  shortLabel: string
  pathPlaceholder: string
  hint: string
  supportsModelSync?: boolean
  models: Array<{ id: string; label: string }>
}

export const AGENT_VENDORS: AgentVendorMeta[] = [
  {
    id: 'antigravity',
    label: 'Antigravity (Google)',
    shortLabel: 'Antigravity',
    pathPlaceholder: '留空自动检测 agy.exe',
    hint: '直连本机 Antigravity CLI（agy.exe），复用你的 Google AI Pro 额度、全部 Skill 与 MCP 插件。',
    supportsModelSync: true,
    models: [
      { id: 'gemini-4-neon-medium', label: 'Gemini Neon (Medium)' },
      { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)' },
      { id: 'gemini-4-carbon-medium', label: 'Gemini Carbon (Medium)' },
      { id: 'gemini-4-hydrogen-medium', label: 'Gemini Hydrogen (Medium)' },
      { id: 'gemini-pro-orchestrator-neon', label: 'Orchestrator (Neon)' },
      { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)' },
      { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' },
    ],
  },
  {
    id: 'claude',
    label: 'Claude Code (Anthropic)',
    shortLabel: 'Claude Code',
    pathPlaceholder: '留空自动检测 claude / claude.cmd',
    hint: '与 Obsidian Claudian 同款引擎：直连本机 Claude Code CLI，支持多轮会话、本地文件读写与 MCP。',
    models: [
      { id: '', label: '默认（跟随 Claude Code 设置）' },
      { id: 'sonnet', label: 'Claude Sonnet（推荐）' },
      { id: 'opus', label: 'Claude Opus（深度推理）' },
      { id: 'haiku', label: 'Claude Haiku（极速轻量）' },
    ],
  },
  {
    id: 'codex',
    label: 'Codex (OpenAI)',
    shortLabel: 'Codex',
    pathPlaceholder: '留空自动检测 codex / codex.cmd',
    hint: '直连本机 OpenAI Codex CLI（codex exec --json），复用你的 ChatGPT Plus/Pro 或 OpenAI 登录态。',
    models: [
      { id: '', label: '默认（跟随 Codex 设置）' },
      { id: 'o4-mini', label: 'o4-mini' },
      { id: 'o3', label: 'o3' },
      { id: 'gpt-4.1', label: 'gpt-4.1' },
    ],
  },
  {
    id: 'custom',
    label: '自定义 Agent CLI',
    shortLabel: '自定义 Agent',
    pathPlaceholder: '例如：opencode / aider / 其他本地 CLI 路径',
    hint: '支持任意本地 CLI Agent：可填写启动参数模板，使用 {prompt} 作为提示词占位符（不写则通过 stdin 传入）。',
    models: [],
  },
]

export function getAgentVendorMeta(id: AgentVendorId): AgentVendorMeta {
  return AGENT_VENDORS.find((v) => v.id === id) ?? AGENT_VENDORS[0]
}

export interface APIVendorProfile {
  apiKey: string
  model: string
  baseUrl: string
  cachedModels?: Array<{ id: string; label: string }>
}

export interface APIVendorMeta {
  id: APIVendorId
  label: string
  shortLabel: string
  protocol: 'gemini' | 'openai'
  defaultBaseUrl: string
  defaultModel: string
  keyPlaceholder: string
  keyHint: string
  models: Array<{ id: string; label: string }>
}

export const API_VENDORS: APIVendorMeta[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    protocol: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-3.8-flash',
    keyPlaceholder: 'AIzaSy...',
    keyHint: '可在 Google AI Studio（aistudio.google.com）获取 API Key，点击「拉取模型」可同步全部可用模型',
    models: [
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon（最新旗舰推理）' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon（最新均衡旗舰）' },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen（最新极速）' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash（主力推荐）' },
      { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite（轻量极速）' },
      { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
    ],
  },
  {
    id: 'openai',
    label: 'ChatGPT / OpenAI',
    shortLabel: 'ChatGPT',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5',
    keyPlaceholder: 'sk-...',
    keyHint: '可在 platform.openai.com 获取 API Key，或填写兼容中转 Base URL；点击「拉取模型」可同步全部模型',
    models: [
      { id: 'gpt-5', label: 'GPT-5（最新旗舰主力）' },
      { id: 'gpt-5-pro', label: 'GPT-5 Pro（深度高算力）' },
      { id: 'gpt-5-mini', label: 'GPT-5 mini（快速高性价比）' },
      { id: 'gpt-5-nano', label: 'GPT-5 nano（极速轻量）' },
      { id: 'o3', label: 'o3（深度推理旗舰）' },
      { id: 'o3-pro', label: 'o3-pro（高算力推理）' },
      { id: 'o4-mini', label: 'o4-mini（多模态快速推理）' },
      { id: 'o3-mini', label: 'o3-mini（轻量推理）' },
      { id: 'gpt-4.1', label: 'GPT-4.1（长上下文）' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
    ],
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    shortLabel: 'DeepSeek',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-v4-pro',
    keyPlaceholder: 'sk-...',
    keyHint: '可在 platform.deepseek.com 获取 API Key，国内直连无需代理；点击「拉取模型」可实时同步官方最新模型',
    models: [
      { id: 'deepseek-v4-pro', label: 'DeepSeek-V4-Pro（最新旗舰深度推理）' },
      { id: 'deepseek-flash', label: 'DeepSeek-V4.1-Flash（最新极速高性价比）' },
      { id: 'deepseek-v4-flash', label: 'DeepSeek-V4-Flash（V4 快速版）' },
      { id: 'deepseek-reasoner', label: 'DeepSeek-Reasoner（R1 / 推理模式）' },
      { id: 'deepseek-chat', label: 'DeepSeek-Chat（V3 / 对话模式）' },
    ],
  },
  {
    id: 'custom',
    label: '自定义（OpenAI 兼容）',
    shortLabel: '自定义 API',
    protocol: 'openai',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'anthropic/claude-sonnet-4.5',
    keyPlaceholder: 'sk-...',
    keyHint: '支持 OpenRouter、硅基流动、Kimi、通义千问、Claude 中转站等任意 OpenAI 兼容接口；点击「拉取模型」自动列出全部模型',
    models: [
      { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5 (OpenRouter)' },
      { id: 'anthropic/claude-opus-4.5', label: 'Claude Opus 4.5 (OpenRouter)' },
      { id: 'deepseek/deepseek-v4-pro', label: 'DeepSeek V4 Pro (OpenRouter)' },
      { id: 'qwen/qwen3-235b-a22b', label: 'Qwen3 235B (OpenRouter)' },
      { id: 'moonshot-v1-128k', label: 'Kimi moonshot-v1-128k' },
    ],
  },
]

export function getAPIVendorMeta(id: APIVendorId): APIVendorMeta {
  return API_VENDORS.find((v) => v.id === id) ?? API_VENDORS[0]
}

export interface AIConfig {
  provider: AIProvider
  // Agent (Multi-vendor local CLI: Antigravity / Claude Code / Codex / Custom)
  agentVendor: AgentVendorId
  agentProfiles: Record<AgentVendorId, AgentVendorProfile>
  agyCachedModels: AgyModelOption[]
  // AI对话 (Multi-vendor API)
  apiVendor: APIVendorId
  apiProfiles: Record<APIVendorId, APIVendorProfile>
  // Shared preferences
  includeMindContext: boolean
  systemPrompt: string
}

export interface AIMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  provider?: AIProvider
  agentVendor?: AgentVendorId
  vendor?: APIVendorId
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
  agentVendor?: AgentVendorId
  agyConversationId?: string
  injectedPluginSignature?: string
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

export const DEFAULT_SYSTEM_PROMPT =
  '你是内置在 Mind 个人规划与科研自律工作台中的智能助手。请用清晰、简洁、可执行的中文回答；当提供用户的 Mind 上下文时，请结合其项目进度、截止日期、学习计划与专注数据给出具体建议。'

function createDefaultAPIProfiles(): Record<APIVendorId, APIVendorProfile> {
  return {
    gemini: {
      apiKey: '',
      model: 'gemini-3.8-flash',
      baseUrl: 'https://generativelanguage.googleapis.com',
    },
    openai: {
      apiKey: '',
      model: 'gpt-5',
      baseUrl: 'https://api.openai.com/v1',
    },
    deepseek: {
      apiKey: '',
      model: 'deepseek-v4-pro',
      baseUrl: 'https://api.deepseek.com/v1',
    },
    custom: {
      apiKey: '',
      model: 'anthropic/claude-sonnet-4.5',
      baseUrl: 'https://openrouter.ai/api/v1',
    },
  }
}

function createDefaultAgentProfiles(): Record<AgentVendorId, AgentVendorProfile> {
  return {
    antigravity: {
      cliPath: '',
      cwd: '',
      model: 'gemini-4-neon-medium',
      permissionMode: 'bypass',
      customArgs: '',
    },
    claude: {
      cliPath: '',
      cwd: '',
      model: '',
      permissionMode: 'bypass',
      customArgs: '',
    },
    codex: {
      cliPath: '',
      cwd: '',
      model: '',
      permissionMode: 'bypass',
      customArgs: '',
    },
    custom: {
      cliPath: '',
      cwd: '',
      model: '',
      permissionMode: 'bypass',
      customArgs: '{prompt}',
    },
  }
}

export function createDefaultAIConfig(): AIConfig {
  return {
    provider: isDesktopHost() ? 'agent' : 'api',
    agentVendor: 'antigravity',
    agentProfiles: createDefaultAgentProfiles(),
    agyCachedModels: DEFAULT_AGY_MODELS,
    apiVendor: 'deepseek',
    apiProfiles: createDefaultAPIProfiles(),
    includeMindContext: true,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
  }
}

function normalizeProvider(raw: unknown, fallback: AIProvider): AIProvider {
  if (raw === 'agent' || raw === 'antigravity') return 'agent'
  if (raw === 'api' || raw === 'gemini' || raw === 'gemini-cli') return 'api'
  return fallback
}

function loadAIConfig(): AIConfig {
  const defaults = createDefaultAIConfig()
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const defaultProfiles = createDefaultAPIProfiles()
    const rawProfiles = (parsed.apiProfiles as Partial<Record<APIVendorId, Partial<APIVendorProfile>>>) ?? {}

    const apiProfiles: Record<APIVendorId, APIVendorProfile> = {
      gemini: {
        ...defaultProfiles.gemini,
        ...(rawProfiles.gemini ?? {}),
        // 兼容旧版单 gemini 字段
        apiKey:
          rawProfiles.gemini?.apiKey ??
          (typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : defaultProfiles.gemini.apiKey),
        model:
          rawProfiles.gemini?.model ??
          (typeof parsed.geminiModel === 'string' ? parsed.geminiModel : defaultProfiles.gemini.model),
        baseUrl:
          rawProfiles.gemini?.baseUrl ??
          (typeof parsed.geminiBaseUrl === 'string' ? parsed.geminiBaseUrl : defaultProfiles.gemini.baseUrl),
      },
      openai: { ...defaultProfiles.openai, ...(rawProfiles.openai ?? {}) },
      deepseek: { ...defaultProfiles.deepseek, ...(rawProfiles.deepseek ?? {}) },
      custom: { ...defaultProfiles.custom, ...(rawProfiles.custom ?? {}) },
    }

    const rawVendor = parsed.apiVendor
    const apiVendor: APIVendorId =
      rawVendor === 'gemini' || rawVendor === 'openai' || rawVendor === 'deepseek' || rawVendor === 'custom'
        ? rawVendor
        : apiProfiles.gemini.apiKey
          ? 'gemini'
          : defaults.apiVendor

    const rawAgentProfiles = (parsed.agentProfiles as Partial<Record<AgentVendorId, Partial<AgentVendorProfile>>>) ?? {}
    const defaultAgents = createDefaultAgentProfiles()
    const legacyPerm =
      parsed.agyPermissionMode === 'auto' ||
      parsed.agyPermissionMode === 'accept-edits' ||
      parsed.agyPermissionMode === 'plan' ||
      parsed.agyPermissionMode === 'bypass'
        ? parsed.agyPermissionMode
        : defaultAgents.antigravity.permissionMode

    const agentProfiles: Record<AgentVendorId, AgentVendorProfile> = {
      antigravity: {
        ...defaultAgents.antigravity,
        ...(rawAgentProfiles.antigravity ?? {}),
        cliPath:
          rawAgentProfiles.antigravity?.cliPath ??
          (typeof parsed.agyPath === 'string' ? parsed.agyPath : defaultAgents.antigravity.cliPath),
        cwd:
          rawAgentProfiles.antigravity?.cwd ??
          (typeof parsed.agyCwd === 'string' ? parsed.agyCwd : defaultAgents.antigravity.cwd),
        model:
          rawAgentProfiles.antigravity?.model ??
          (typeof parsed.agyModel === 'string' ? parsed.agyModel : defaultAgents.antigravity.model),
        permissionMode: rawAgentProfiles.antigravity?.permissionMode ?? legacyPerm,
      },
      claude: { ...defaultAgents.claude, ...(rawAgentProfiles.claude ?? {}) },
      codex: { ...defaultAgents.codex, ...(rawAgentProfiles.codex ?? {}) },
      custom: { ...defaultAgents.custom, ...(rawAgentProfiles.custom ?? {}) },
    }

    const rawAgentVendor = parsed.agentVendor
    const agentVendor: AgentVendorId =
      rawAgentVendor === 'antigravity' ||
      rawAgentVendor === 'claude' ||
      rawAgentVendor === 'codex' ||
      rawAgentVendor === 'custom'
        ? rawAgentVendor
        : defaults.agentVendor

    const finalConfig: AIConfig = {
      ...defaults,
      provider: normalizeProvider(parsed.provider, defaults.provider),
      agentVendor,
      agentProfiles,
      agyCachedModels:
        Array.isArray(parsed.agyCachedModels) && parsed.agyCachedModels.length > 0
          ? (parsed.agyCachedModels as AgyModelOption[])
          : defaults.agyCachedModels,
      apiVendor,
      apiProfiles,
      includeMindContext:
        typeof parsed.includeMindContext === 'boolean' ? parsed.includeMindContext : defaults.includeMindContext,
      systemPrompt: typeof parsed.systemPrompt === 'string' ? parsed.systemPrompt : defaults.systemPrompt,
    }

    // 永久把旧版非 plan 权限升级并持久化保存为完全授权（bypass），防止重启后回退到 auto 导致沙盒拦截
    if (!localStorage.getItem('mind:ai-perm-upgraded:v2')) {
      for (const k of ['antigravity', 'claude', 'codex', 'custom'] as AgentVendorId[]) {
        if (finalConfig.agentProfiles[k].permissionMode !== 'plan') {
          finalConfig.agentProfiles[k].permissionMode = 'bypass'
        }
      }
      saveAIConfig(finalConfig)
      localStorage.setItem('mind:ai-perm-upgraded:v2', '1')
    }

    return finalConfig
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
    return (parsed as Array<Record<string, unknown>>).map((s) => ({
      ...(s as unknown as AISession),
      provider: normalizeProvider(s.provider, 'agent'),
    }))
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
  activeSessionIds: Record<AIProvider, string | null>
  runningSessionIds: Record<string, boolean>
  setConfig: (patch: Partial<AIConfig>) => void
  setAgentProfile: (vendor: AgentVendorId, patch: Partial<AgentVendorProfile>) => void
  setAPIProfile: (vendor: APIVendorId, patch: Partial<APIVendorProfile>) => void
  resetConfig: () => void
  createSession: (provider?: AIProvider) => AISession
  selectSession: (provider: AIProvider, id: string) => void
  deleteSession: (id: string) => void
  updateSession: (id: string, updater: (session: AISession) => AISession) => void
  appendMessage: (sessionId: string, msg: AIMessage) => void
  updateMessage: (sessionId: string, messageId: string, updater: (msg: AIMessage) => AIMessage) => void
  setSessionRunning: (sessionId: string, running: boolean) => void
}

const initialConfig = loadAIConfig()
const initialSessions = loadAISessions()

export const useAIStore = create<AIStoreState>((set, get) => ({
  config: initialConfig,
  sessions: initialSessions,
  activeSessionIds: {
    agent: initialSessions.find((s) => s.provider === 'agent')?.id ?? null,
    api: initialSessions.find((s) => s.provider === 'api')?.id ?? null,
  },
  runningSessionIds: {},

  setConfig: (patch) => {
    const next = { ...get().config, ...patch }
    saveAIConfig(next)
    set({ config: next })
  },

  setAgentProfile: (vendor, patch) => {
    const cur = get().config
    const next: AIConfig = {
      ...cur,
      agentProfiles: {
        ...cur.agentProfiles,
        [vendor]: {
          ...cur.agentProfiles[vendor],
          ...patch,
        },
      },
    }
    saveAIConfig(next)
    set({ config: next })
  },

  setAPIProfile: (vendor, patch) => {
    const cur = get().config
    const next: AIConfig = {
      ...cur,
      apiProfiles: {
        ...cur.apiProfiles,
        [vendor]: {
          ...cur.apiProfiles[vendor],
          ...patch,
        },
      },
    }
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
    const targetProvider = provider ?? get().config.provider
    const session: AISession = {
      id: uid('ai'),
      title: '新对话',
      createdAt: now,
      updatedAt: now,
      provider: targetProvider,
      messages: [],
    }
    const next = [session, ...get().sessions]
    saveAISessions(next)
    set({
      sessions: next,
      activeSessionIds: {
        ...get().activeSessionIds,
        [targetProvider]: session.id,
      },
    })
    return session
  },

  selectSession: (provider, id) =>
    set({
      activeSessionIds: {
        ...get().activeSessionIds,
        [provider]: id,
      },
    }),

  deleteSession: (id) => {
    const target = get().sessions.find((s) => s.id === id)
    const next = get().sessions.filter((s) => s.id !== id)
    saveAISessions(next)
    const curIds = { ...get().activeSessionIds }
    if (target) {
      if (curIds[target.provider] === id) {
        curIds[target.provider] = next.find((s) => s.provider === target.provider)?.id ?? null
      }
    }
    set({ sessions: next, activeSessionIds: curIds })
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

  setSessionRunning: (sessionId, running) => {
    const cur = get().runningSessionIds
    if (running) {
      set({ runningSessionIds: { ...cur, [sessionId]: true } })
    } else {
      const next = { ...cur }
      delete next[sessionId]
      set({ runningSessionIds: next })
    }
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

export function getActiveAgentProfile(config: AIConfig): AgentVendorProfile {
  return config.agentProfiles[config.agentVendor] ?? config.agentProfiles.antigravity
}

export function getActiveAPIProfile(config: AIConfig): APIVendorProfile {
  return config.apiProfiles[config.apiVendor] ?? config.apiProfiles.deepseek
}

/** 合并该厂商实时拉取到的模型与内置预设模型（去重，实时接口返回的排在前面） */
export function getAPIVendorModelOptions(
  config: AIConfig,
  vendorId: APIVendorId = config.apiVendor,
): Array<{ id: string; label: string }> {
  const vendor = getAPIVendorMeta(vendorId)
  const profile = config.apiProfiles[vendorId]
  const presetMap = new Map(vendor.models.map((m) => [m.id, m.label]))
  const merged: Array<{ id: string; label: string }> = []
  const seen = new Set<string>()

  const cached = Array.isArray(profile?.cachedModels) ? profile.cachedModels : []
  for (const m of cached) {
    if (!m.id || seen.has(m.id)) continue
    seen.add(m.id)
    merged.push({ id: m.id, label: presetMap.get(m.id) || m.label || m.id })
  }
  for (const m of vendor.models) {
    if (seen.has(m.id)) continue
    seen.add(m.id)
    merged.push(m)
  }
  return merged
}

export function isAIConfigured(config: AIConfig): boolean {
  if (config.provider === 'agent') {
    if (!isDesktopHost() || !window.mindDesktop?.ai) return false
    if (config.agentVendor === 'custom') {
      return Boolean(getActiveAgentProfile(config).cliPath.trim())
    }
    return true
  }
  return Boolean(getActiveAPIProfile(config).apiKey.trim())
}

export interface APIBalanceResult {
  ok: boolean
  supported: boolean
  balanceText: string
  detail?: string
  billingUrl?: string
}

/** 查询当前所选 API 厂商的账号余额（支持 DeepSeek / OpenRouter / 硅基流动 / Kimi 等） */
export async function fetchAPIBalance(config: AIConfig): Promise<APIBalanceResult> {
  const vendor = getAPIVendorMeta(config.apiVendor)
  const profile = getActiveAPIProfile(config)
  const apiKey = profile.apiKey.trim()
  const baseUrl = (profile.baseUrl.trim() || vendor.defaultBaseUrl).replace(/\/+$/, '')

  if (!apiKey) {
    return { ok: false, supported: true, balanceText: '未配置 Key', detail: `请先填写 ${vendor.label} API Key` }
  }

  try {
    // DeepSeek 官方余额接口
    if (config.apiVendor === 'deepseek' || /deepseek\.com/i.test(baseUrl)) {
      const origin = baseUrl.replace(/\/v1$/i, '')
      const res = await fetch(`${origin}/user/balance`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      })
      if (!res.ok) {
        return { ok: false, supported: true, balanceText: '查询失败', detail: `HTTP ${res.status}` }
      }
      const data = (await res.json()) as {
        is_available?: boolean
        balance_infos?: Array<{ currency?: string; total_balance?: string; granted_balance?: string; topped_up_balance?: string }>
      }
      const info = data.balance_infos?.[0]
      if (info && info.total_balance !== undefined) {
        const sym = info.currency === 'CNY' ? '¥' : info.currency === 'USD' ? '$' : `${info.currency ?? ''} `
        return {
          ok: true,
          supported: true,
          balanceText: `${sym}${info.total_balance}`,
          detail: `DeepSeek 余额（赠金 ${sym}${info.granted_balance ?? '0'} / 充值 ${sym}${info.topped_up_balance ?? '0'}）`,
          billingUrl: 'https://platform.deepseek.com/usage',
        }
      }
      return { ok: true, supported: true, balanceText: data.is_available ? '可用' : '余额不足' }
    }

    // OpenRouter 余额接口
    if (/openrouter\.ai/i.test(baseUrl)) {
      const res = await fetch('https://openrouter.ai/api/v1/credits', {
        headers: { Authorization: `Bearer ${apiKey}` },
      })
      if (res.ok) {
        const data = (await res.json()) as { data?: { total_credits?: number; total_usage?: number } }
        if (data.data && typeof data.data.total_credits === 'number') {
          const remain = Math.max(0, data.data.total_credits - (data.data.total_usage ?? 0))
          return {
            ok: true,
            supported: true,
            balanceText: `$${remain.toFixed(2)}`,
            detail: `OpenRouter 剩余额度（总额 $${data.data.total_credits.toFixed(2)}）`,
            billingUrl: 'https://openrouter.ai/credits',
          }
        }
      }
    }

    // 硅基流动 SiliconFlow 余额接口
    if (/siliconflow/i.test(baseUrl)) {
      const res = await fetch(`${baseUrl}/user/info`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      })
      if (res.ok) {
        const data = (await res.json()) as { data?: { totalBalance?: string; balance?: string } }
        const bal = data.data?.totalBalance ?? data.data?.balance
        if (bal !== undefined) {
          return {
            ok: true,
            supported: true,
            balanceText: `¥${bal}`,
            detail: `硅基流动账号余额：¥${bal}`,
            billingUrl: 'https://cloud.siliconflow.cn/expensebill',
          }
        }
      }
    }

    // Kimi / Moonshot 余额接口
    if (/moonshot\.cn/i.test(baseUrl)) {
      const res = await fetch(`${baseUrl}/users/me/balance`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      })
      if (res.ok) {
        const data = (await res.json()) as { data?: { available_balance?: number } }
        if (typeof data.data?.available_balance === 'number') {
          return {
            ok: true,
            supported: true,
            balanceText: `¥${data.data.available_balance.toFixed(2)}`,
            detail: `Moonshot 可用余额`,
            billingUrl: 'https://platform.moonshot.cn/console/account',
          }
        }
      }
    }

    // Gemini / OpenAI 等未开放前端 API Key 余额直查的官方接口
    if (config.apiVendor === 'gemini') {
      return {
        ok: true,
        supported: false,
        balanceText: '官网查看',
        detail: 'Google Gemini API 暂不支持通过 API Key 直接查询余额，点击可前往 AI Studio 查看',
        billingUrl: 'https://aistudio.google.com/apikey',
      }
    }
    if (config.apiVendor === 'openai') {
      return {
        ok: true,
        supported: false,
        balanceText: '官网查看',
        detail: 'OpenAI 已限制通过 API Key 查询账单余额，点击可前往 OpenAI Billing 查看',
        billingUrl: 'https://platform.openai.com/settings/organization/billing/overview',
      }
    }

    return {
      ok: true,
      supported: false,
      balanceText: '不支持直查',
      detail: '该自定义接口暂未匹配余额查询地址',
    }
  } catch (err) {
    return {
      ok: false,
      supported: true,
      balanceText: '查询失败',
      detail: err instanceof Error ? err.message : String(err),
    }
  }
}

/** 从当前所选 API 厂商实时拉取全部可用模型列表（支持 DeepSeek / OpenAI / Gemini / 任意 OpenAI 兼容接口） */
export async function fetchAPIVendorModels(
  config: AIConfig,
): Promise<{ ok: boolean; models: Array<{ id: string; label: string }>; message: string }> {
  const vendor = getAPIVendorMeta(config.apiVendor)
  const profile = getActiveAPIProfile(config)
  const apiKey = profile.apiKey.trim()
  if (!apiKey) {
    return { ok: false, models: [], message: `请先填写 ${vendor.label} 的 API Key 再拉取模型` }
  }
  const baseUrl = (profile.baseUrl.trim() || vendor.defaultBaseUrl).replace(/\/+$/, '')
  const presetMap = new Map(vendor.models.map((m) => [m.id, m.label]))

  try {
    if (vendor.protocol === 'gemini') {
      const res = await fetch(`${baseUrl}/v1beta/models?pageSize=200&key=${encodeURIComponent(apiKey)}`)
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        return { ok: false, models: [], message: `拉取失败（HTTP ${res.status}）：${text.slice(0, 140)}` }
      }
      const data = (await res.json()) as {
        models?: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>
      }
      const list = (data.models ?? [])
        .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => {
          const id = (m.name || '').replace(/^models\//, '')
          const label = presetMap.get(id) || (m.displayName && m.displayName !== id ? `${m.displayName} (${id})` : id)
          return { id, label }
        })
        .filter((m) => m.id)
      return { ok: true, models: list, message: `已从 ${vendor.shortLabel} 同步 ${list.length} 个可用模型` }
    }

    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      return { ok: false, models: [], message: `拉取失败（HTTP ${res.status}）：${text.slice(0, 140)}` }
    }
    const data = (await res.json()) as { data?: Array<{ id?: string; name?: string }> }
    const rawIds = (data.data ?? []).map((m) => ({
      id: (m.id || '').trim(),
      name: (m.name || '').trim(),
    }))
    const filtered = rawIds
      .filter((m) => {
        if (!m.id) return false
        // 过滤 OpenAI 非对话类模型（embedding / whisper / tts / dall-e / moderation）
        if (vendor.id === 'openai') {
          return !/^(text-embedding|whisper|tts-|dall-e|omni-moderation|babbage|davinci)/i.test(m.id)
        }
        return true
      })
      .map((m) => ({
        id: m.id,
        label: presetMap.get(m.id) || (m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id),
      }))
    return { ok: true, models: filtered, message: `已从 ${vendor.shortLabel} 同步 ${filtered.length} 个可用模型` }
  } catch (err) {
    return {
      ok: false,
      models: [],
      message: `拉取模型失败：${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

/** 测试当前所选厂商 API 的连通性（兼容 Gemini 原生与 OpenAI/DeepSeek 协议） */
export async function testAPIConnection(config: AIConfig): Promise<{ ok: boolean; message: string }> {
  const vendor = getAPIVendorMeta(config.apiVendor)
  const profile = getActiveAPIProfile(config)
  const apiKey = profile.apiKey.trim()
  if (!apiKey) {
    return { ok: false, message: `请先填写 ${vendor.label} 的 API Key` }
  }
  const baseUrl = (profile.baseUrl.trim() || vendor.defaultBaseUrl).replace(/\/+$/, '')
  const model = profile.model.trim() || vendor.defaultModel

  try {
    if (vendor.protocol === 'gemini') {
      const res = await fetch(`${baseUrl}/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(apiKey)}`)
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        return { ok: false, message: `连接失败（HTTP ${res.status}）：${text.slice(0, 160)}` }
      }
      const data = (await res.json()) as { displayName?: string; name?: string }
      return { ok: true, message: `${vendor.label} 连接成功：${data.displayName || data.name || model}` }
    }

    // OpenAI / DeepSeek / 自定义兼容协议：先尝试 GET /models，不支持则发一条极简 ping
    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    if (res.ok) {
      return { ok: true, message: `${vendor.label} 连接成功（当前模型：${model}）` }
    }
    const ping = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 4,
      }),
    })
    if (!ping.ok) {
      const errText = await ping.text().catch(() => '')
      return { ok: false, message: `连接失败（HTTP ${ping.status}）：${errText.slice(0, 180)}` }
    }
    return { ok: true, message: `${vendor.label} 连接成功（模型：${model}）` }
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

export interface StreamImageInput {
  mimeType: string
  base64: string
  dataUrl: string
}

/** 统一 API 流式对话（支持 Google Gemini / ChatGPT / DeepSeek / 自定义 OpenAI 兼容接口） */
export async function streamAPIChat(
  config: AIConfig,
  history: AIMessage[],
  userText: string,
  callbacks: StreamCallbacks,
  signal: AbortSignal,
  images?: StreamImageInput[],
): Promise<void> {
  const vendor = getAPIVendorMeta(config.apiVendor)
  const profile = getActiveAPIProfile(config)
  const apiKey = profile.apiKey.trim()
  if (!apiKey) {
    callbacks.onError(`未配置 ${vendor.label} 的 API Key，请先在「数据设置 → 内置 AI → AI对话」中填写。`)
    return
  }

  const baseUrl = (profile.baseUrl.trim() || vendor.defaultBaseUrl).replace(/\/+$/, '')
  const model = profile.model.trim() || vendor.defaultModel

  const systemParts: string[] = []
  if (config.systemPrompt.trim()) systemParts.push(config.systemPrompt.trim())
  if (config.includeMindContext) systemParts.push(buildMindContextSnapshot())
  const systemText = systemParts.join('\n\n')

  if (vendor.protocol === 'gemini') {
    const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`
    const userParts: Array<Record<string, unknown>> = [{ text: userText }]
    if (images && images.length > 0) {
      for (const img of images) {
        userParts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } })
      }
    }
    const contents = [
      ...history
        .filter((m) => m.content.trim().length > 0)
        .slice(-20)
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      { role: 'user', parts: userParts },
    ]

    const body: Record<string, unknown> = { contents }
    if (systemText) {
      body.systemInstruction = { parts: [{ text: systemText }] }
    }

    try {
      callbacks.onStatus?.(`正在连接 ${vendor.shortLabel}…`)
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })
      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        callbacks.onError(`${vendor.label} API 错误（HTTP ${res.status}）：${errText.slice(0, 260)}`)
        return
      }
      if (!res.body) {
        callbacks.onError('未返回流式响应体')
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
              if (part.text) callbacks.onDelta(part.text)
            }
          } catch {
            // ignore partial JSON
          }
        }
      }
      callbacks.onDone?.()
    } catch (err) {
      if (signal.aborted) {
        callbacks.onDone?.()
        return
      }
      callbacks.onError(`${vendor.label} 请求失败：${err instanceof Error ? err.message : String(err)}`)
    }
    return
  }

  // OpenAI / DeepSeek / 自定义兼容协议 (/chat/completions SSE)
  const url = `${baseUrl}/chat/completions`
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: unknown }> = []
  if (systemText) {
    messages.push({ role: 'system', content: systemText })
  }
  for (const m of history.filter((x) => x.content.trim().length > 0).slice(-20)) {
    messages.push({ role: m.role, content: m.content })
  }
  if (images && images.length > 0 && vendor.id !== 'deepseek') {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: userText },
        ...images.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } })),
      ],
    })
  } else {
    messages.push({ role: 'user', content: userText })
  }

  try {
    callbacks.onStatus?.(`正在连接 ${vendor.shortLabel}…`)
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
      }),
      signal,
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      callbacks.onError(`${vendor.label} API 错误（HTTP ${res.status}）：${errText.slice(0, 260)}`)
      return
    }
    if (!res.body) {
      callbacks.onError('未返回流式响应体')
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
            choices?: Array<{
              delta?: { content?: string | null; reasoning_content?: string | null }
            }>
          }
          const delta = parsed.choices?.[0]?.delta
          if (delta?.reasoning_content) {
            callbacks.onStatus?.('正在深度思考…')
          }
          if (delta?.content) {
            callbacks.onDelta(delta.content)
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
    callbacks.onError(`${vendor.label} 请求失败：${err instanceof Error ? err.message : String(err)}`)
  }
}

/** 通过本地多厂商 CLI Agent 流式对话（Antigravity / Claude Code / Codex / 自定义） */
export async function streamAgentChat(
  config: AIConfig,
  userText: string,
  existingConversationId: string | undefined,
  callbacks: StreamCallbacks & { onPluginSignature?: (sig: string) => void },
  lastInjectedPluginSignature?: string,
): Promise<{ requestId: string; abort: () => void } | null> {
  const bridge = window.mindDesktop?.ai
  if (!bridge) {
    callbacks.onError('当前环境不是桌面端 Mind.exe，无法调用本地 Agent。请切换到「AI对话」模式使用。')
    return null
  }

  const vendor = config.agentVendor
  const vendorMeta = getAgentVendorMeta(vendor)
  const profile = getActiveAgentProfile(config)
  const requestId = uid('agentreq')
  let receivedDelta = false
  let finished = false

  // 发送前确保已启用的桌面插件都已完成路径自动探测，避免首次对话未注入 CLI 路径
  const initialPluginState = usePluginsStore.getState()
  const detectTasks: Array<Promise<unknown>> = []
  if (initialPluginState.enabled['obsidian-bridge'] && !initialPluginState.obsidian.vaultPath.trim()) {
    detectTasks.push(initialPluginState.autoDetectObsidian())
  }
  if (
    initialPluginState.enabled['zotero-bridge'] &&
    (!initialPluginState.zotero.dataDir.trim() || !initialPluginState.zotero.mcpRegistered)
  ) {
    detectTasks.push(initialPluginState.autoDetectZotero())
  }
  if (
    initialPluginState.enabled['neoread-bridge'] &&
    (!initialPluginState.neoread.libraryDir.trim() || !initialPluginState.neoread.cliPath.trim())
  ) {
    detectTasks.push(initialPluginState.autoDetectNeoRead())
  }
  if (initialPluginState.enabled['browser-bridge'] && !initialPluginState.browser.mcpRegistered) {
    detectTasks.push(initialPluginState.autoDetectBrowser())
  }
  if (initialPluginState.enabled['social-bridge'] && !initialPluginState.social.cliPath.trim()) {
    detectTasks.push(initialPluginState.autoDetectSocial())
  }
  if (initialPluginState.enabled['office-bridge'] && !initialPluginState.office.cliPath.trim()) {
    detectTasks.push(initialPluginState.autoDetectOffice())
  }
  if (initialPluginState.enabled['computer-use'] && !initialPluginState.computer.cliPath.trim()) {
    detectTasks.push(initialPluginState.autoDetectComputerUse())
  }
  if (detectTasks.length > 0) {
    await Promise.allSettled(detectTasks)
  }

  const pluginState = usePluginsStore.getState()
  const obsidianEnabled = Boolean(pluginState.enabled['obsidian-bridge'] && pluginState.obsidian.vaultPath.trim())
  const zoteroEnabled = Boolean(
    pluginState.enabled['zotero-bridge'] &&
      (pluginState.zotero.dataDir.trim() || pluginState.zotero.mcpRegistered || pluginState.zotero.mcpInstalled),
  )
  const neoreadEnabled = Boolean(
    pluginState.enabled['neoread-bridge'] &&
      (pluginState.neoread.libraryDir.trim() || pluginState.neoread.cliPath.trim()),
  )
  const browserEnabled = Boolean(
    pluginState.enabled['browser-bridge'] && (pluginState.browser.mcpRegistered || pluginState.browser.mcpInstalled),
  )
  const socialEnabled = Boolean(pluginState.enabled['social-bridge'] && pluginState.social.cliPath.trim())
  const officeEnabled = Boolean(pluginState.enabled['office-bridge'] && pluginState.office.cliPath.trim())
  const computerEnabled = Boolean(pluginState.enabled['computer-use'] && pluginState.computer.cliPath.trim())
  const extraDirs = [
    obsidianEnabled ? pluginState.obsidian.vaultPath.trim() : '',
    zoteroEnabled ? pluginState.zotero.dataDir.trim() : '',
    neoreadEnabled ? pluginState.neoread.libraryDir.trim() : '',
  ].filter(Boolean)

  const pluginContextBlocks = [
    obsidianEnabled ? buildObsidianAgentContext() : '',
    zoteroEnabled ? buildZoteroAgentContext() : '',
    neoreadEnabled ? buildNeoReadAgentContext() : '',
    browserEnabled ? buildBrowserAgentContext() : '',
    socialEnabled ? buildSocialAgentContext() : '',
    officeEnabled ? buildOfficeAgentContext() : '',
    computerEnabled ? buildComputerUseAgentContext() : '',
    buildPluginSynergyContext(),
  ].filter(Boolean)
  const pluginSignature = pluginContextBlocks.join('\n---\n')

  let finalPrompt = userText
  if (!existingConversationId) {
    const prefixParts: string[] = []
    if (config.systemPrompt.trim()) {
      prefixParts.push(config.systemPrompt.trim())
    }
    if (config.includeMindContext) {
      prefixParts.push(buildMindContextSnapshot())
    }
    if (pluginContextBlocks.length > 0) {
      prefixParts.push(...pluginContextBlocks)
    }
    if (prefixParts.length > 0) {
      finalPrompt = `${prefixParts.join('\n\n')}\n\n---\n用户消息：\n${userText}`
    }
  } else if (pluginSignature !== (lastInjectedPluginSignature ?? '')) {
    // 已有历史会话中：当用户新安装或开关了插件时，自动向 Agent 同步最新插件 CLI 能力
    const updateBlock =
      pluginContextBlocks.length > 0
        ? `[Mind 插件已更新 — 以下为当前已启用并可直接调用的本地插件工具]\n\n${pluginContextBlocks.join('\n\n')}`
        : `[Mind 插件已更新 — 当前暂无已启用的外部 CLI 插件]`
    finalPrompt = `${updateBlock}\n\n---\n用户消息：\n${userText}`
  }
  callbacks.onPluginSignature?.(pluginSignature)

  callbacks.onStatus?.(`正在连接本地 ${vendorMeta.shortLabel}…`)

  const cleanupRef = { fn: () => {} }
  const unsubscribe = bridge.onAgentEvent((ev: AgyStreamEvent) => {
    if (ev.requestId !== requestId || finished) return
    if (ev.conversationId) {
      callbacks.onConversationId?.(ev.conversationId)
    }
    if (ev.type === 'init') {
      callbacks.onStatus?.(`${vendorMeta.shortLabel} 已连接，正在思考…`)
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

  const startRes = await bridge.startAgent({
    requestId,
    vendor,
    cliPath: profile.cliPath,
    prompt: finalPrompt,
    model: profile.model,
    cwd: profile.cwd,
    extraDirs,
    conversationId: existingConversationId,
    permissionMode: profile.permissionMode,
    customArgs: profile.customArgs,
  })

  if (!startRes.ok) {
    finished = true
    unsubscribe()
    callbacks.onError(startRes.error || `无法启动本地 ${vendorMeta.shortLabel}`)
    return null
  }

  return {
    requestId,
    abort: () => {
      if (!finished) {
        finished = true
        unsubscribe()
        void bridge.abortAgent(requestId)
        callbacks.onDone?.()
      }
    },
  }
}

// ---------------- 全局后台 AI 任务执行管理器（切换页面不中断 + 完成桌面通知） ----------------
const activeSessionAborts = new Map<string, () => void>()

export function stopBackgroundAIMessage(sessionId: string): void {
  const abortFn = activeSessionAborts.get(sessionId)
  if (abortFn) {
    activeSessionAborts.delete(sessionId)
    abortFn()
  }
  useAIStore.getState().setSessionRunning(sessionId, false)
}

export async function runBackgroundAIMessage(params: {
  sessionId: string
  displayContent: string
  promptForModel: string
  historySnapshot: AIMessage[]
}): Promise<void> {
  const { sessionId, displayContent, promptForModel, historySnapshot } = params
  const store = useAIStore.getState()
  if (store.runningSessionIds[sessionId]) return

  const config = store.config
  const session = store.sessions.find((s) => s.id === sessionId)
  if (!session) return

  const activeAgentMeta = getAgentVendorMeta(config.agentVendor)
  const activeAgentProfile = getActiveAgentProfile(config)
  const activeVendor = getAPIVendorMeta(config.apiVendor)
  const activeProfile = getActiveAPIProfile(config)

  const now = new Date().toISOString()
  const userMsg: AIMessage = {
    id: uid('msg'),
    role: 'user',
    content: displayContent,
    createdAt: now,
  }
  const assistantMsgId = uid('msg')
  const currentModel = config.provider === 'agent' ? activeAgentProfile.model : activeProfile.model
  const assistantMsg: AIMessage = {
    id: assistantMsgId,
    role: 'assistant',
    content: '',
    createdAt: now,
    provider: config.provider,
    agentVendor: config.provider === 'agent' ? config.agentVendor : undefined,
    vendor: config.provider === 'api' ? config.apiVendor : undefined,
    model: currentModel,
    statusText:
      config.provider === 'agent' ? `正在连接 ${activeAgentMeta.shortLabel}…` : `正在连接 ${activeVendor.shortLabel}…`,
  }

  store.appendMessage(sessionId, userMsg)
  store.appendMessage(sessionId, assistantMsg)
  store.setSessionRunning(sessionId, true)

  let latestReply = ''
  let latestError = ''
  let abortedByUser = false
  let finishedOnce = false

  const finishTask = () => {
    if (finishedOnce) return
    finishedOnce = true
    activeSessionAborts.delete(sessionId)
    const st = useAIStore.getState()
    st.setSessionRunning(sessionId, false)
    st.updateMessage(sessionId, assistantMsgId, (m) => ({
      ...m,
      statusText: undefined,
    }))

    // 触发额度刷新事件（AIPage 挂载时会自动监听）
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('mind:ai:task-finished'))
    }

    // 任务完成后自动发送系统级桌面通知（与每小时喝水提醒同款机制）
    if (!abortedByUser) {
      const label = config.provider === 'agent' ? 'Mind Agent 任务已完成' : 'Mind AI 回复已完成'
      if (latestError) {
        sendSystemNotification('Mind Agent 执行出错', latestError.slice(0, 100))
        toast('AI 任务执行出错，请回 AI 页面查看', 'danger')
      } else {
        const cleanSummary = latestReply.replace(/[#*`>\n\r]+/g, ' ').trim().slice(0, 90)
        sendSystemNotification(label, cleanSummary || '任务已处理完毕，点击 Mind 查看详情')
        // 如果用户当前不在 AI 页面，弹出应用内完成提醒
        if (typeof window !== 'undefined' && window.location.hash !== '#/ai' && window.location.pathname !== '/ai') {
          toast(label, 'success')
        }
      }
    }
  }

  if (config.provider === 'agent') {
    const resumeId = session.agentVendor === config.agentVendor ? session.agyConversationId : undefined
    const handle = await streamAgentChat(
      config,
      promptForModel,
      resumeId,
      {
        onConversationId: (convId) => {
          useAIStore.getState().updateSession(sessionId, (s) =>
            s.agyConversationId === convId && s.agentVendor === config.agentVendor
              ? s
              : { ...s, agyConversationId: convId, agentVendor: config.agentVendor },
          )
        },
        onPluginSignature: (sig) => {
          useAIStore.getState().updateSession(sessionId, (s) =>
            s.injectedPluginSignature === sig ? s : { ...s, injectedPluginSignature: sig },
          )
        },
        onStatus: (statusText) => {
          useAIStore.getState().updateMessage(sessionId, assistantMsgId, (m) => ({ ...m, statusText }))
        },
        onDelta: (delta) => {
          latestReply += delta
          useAIStore.getState().updateMessage(sessionId, assistantMsgId, (m) => ({
            ...m,
            content: m.content + delta,
            statusText: undefined,
          }))
        },
        onError: (errMsg) => {
          latestError = errMsg
          useAIStore.getState().updateMessage(sessionId, assistantMsgId, (m) => ({
            ...m,
            error: errMsg,
            statusText: undefined,
          }))
        },
        onDone: finishTask,
      },
      session.injectedPluginSignature,
    )

    if (handle) {
      activeSessionAborts.set(sessionId, () => {
        abortedByUser = true
        handle.abort()
      })
    } else {
      finishTask()
    }
  } else {
    const controller = new AbortController()
    activeSessionAborts.set(sessionId, () => {
      abortedByUser = true
      controller.abort()
    })

    await streamAPIChat(
      config,
      historySnapshot,
      promptForModel,
      {
        onStatus: (statusText) => {
          useAIStore.getState().updateMessage(sessionId, assistantMsgId, (m) => ({ ...m, statusText }))
        },
        onDelta: (delta) => {
          latestReply += delta
          useAIStore.getState().updateMessage(sessionId, assistantMsgId, (m) => ({
            ...m,
            content: m.content + delta,
            statusText: undefined,
          }))
        },
        onError: (errMsg) => {
          latestError = errMsg
          useAIStore.getState().updateMessage(sessionId, assistantMsgId, (m) => ({
            ...m,
            error: errMsg,
            statusText: undefined,
          }))
        },
        onDone: finishTask,
      },
      controller.signal,
    )
  }
}
