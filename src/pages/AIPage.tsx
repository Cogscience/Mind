import {
  AlertCircle,
  BookOpen,
  Bot,
  CalendarClock,
  Check,
  Copy,
  Database,
  FolderKanban,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Settings2,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  TrendingUp,
  User,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  GEMINI_MODEL_PRESETS,
  isAIConfigured,
  streamAntigravityChat,
  streamGeminiChat,
  streamGeminiCliChat,
  useAIStore,
  type AIMessage,
  type AIProvider,
} from '../lib/ai'
import { isDesktopHost } from '../lib/desktopBridge'
import { cn, uid } from '../lib/utils'
import { toast } from '../store/ui'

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
          className="rounded bg-navy-100/80 px-1.5 py-0.5 font-mono text-[12px] text-accent-700 dark:bg-ink-800 dark:text-accent-300"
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
            className="text-accent-600 underline decoration-accent-400/60 underline-offset-2 hover:text-accent-500 dark:text-accent-300"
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
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500/80" />
                    <div className="min-w-0 flex-1">{renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''))}</div>
                  </div>
                )
              }
              const ordered = trimmed.match(/^(\d+)\.\s+(.*)$/)
              if (ordered) {
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span className="font-mono text-[12px] font-semibold text-accent-600 dark:text-accent-300">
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
                    className="border-l-2 border-accent-500/70 pl-3 text-navy-600 dark:text-ink-300"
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
  const activeSessionId = useAIStore((s) => s.activeSessionId)
  const setConfig = useAIStore((s) => s.setConfig)
  const createSession = useAIStore((s) => s.createSession)
  const selectSession = useAIStore((s) => s.selectSession)
  const deleteSession = useAIStore((s) => s.deleteSession)
  const updateSession = useAIStore((s) => s.updateSession)
  const appendMessage = useAIStore((s) => s.appendMessage)
  const updateMessage = useAIStore((s) => s.updateMessage)

  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null)
  const abortRef = useRef<(() => void) | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const desktop = isDesktopHost()
  const configured = isAIConfigured(config)
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [activeSession?.messages.length, activeSession?.messages[activeSession.messages.length - 1]?.content])

  useEffect(() => {
    return () => {
      abortRef.current?.()
    }
  }, [])

  const handleProviderSwitch = (provider: AIProvider) => {
    if ((provider === 'antigravity' || provider === 'gemini-cli') && !desktop) {
      toast('仅桌面端 Mind.exe 可调用本地 CLI，手机端请使用 Gemini API', 'warning')
      return
    }
    setConfig({ provider })
  }

  const handleStop = () => {
    abortRef.current?.()
    abortRef.current = null
    setStreaming(false)
  }

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim()
    if (!text || streaming) return

    if (!configured) {
      toast(
        config.provider === 'gemini'
          ? '请先在「数据设置」中填写 Gemini API Key'
          : '当前环境无法连接本地 Antigravity CLI，请在「数据设置」中检查配置',
        'warning',
      )
      return
    }

    const session = activeSession ?? createSession(config.provider)
    const historySnapshot = session.messages.slice()
    const now = new Date().toISOString()

    const userMsg: AIMessage = {
      id: uid('msg'),
      role: 'user',
      content: text,
      createdAt: now,
    }
    const assistantMsgId = uid('msg')
    const currentModel =
      config.provider === 'antigravity'
        ? config.agyModel
        : config.provider === 'gemini-cli'
          ? config.geminiCliModel
          : config.geminiModel
    const assistantMsg: AIMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now,
      provider: config.provider,
      model: currentModel,
      statusText:
        config.provider === 'antigravity'
          ? '正在启动 Antigravity…'
          : config.provider === 'gemini-cli'
            ? '正在启动 Gemini CLI…'
            : '正在连接 Gemini…',
    }

    appendMessage(session.id, userMsg)
    appendMessage(session.id, assistantMsg)
    if (!overrideText) setInput('')
    setStreaming(true)

    const finishStream = () => {
      abortRef.current = null
      setStreaming(false)
      updateMessage(session.id, assistantMsgId, (m) => ({
        ...m,
        statusText: undefined,
      }))
    }

    if (config.provider === 'antigravity') {
      const handle = await streamAntigravityChat(config, text, session.agyConversationId, {
        onConversationId: (convId) => {
          updateSession(session.id, (s) => (s.agyConversationId === convId ? s : { ...s, agyConversationId: convId }))
        },
        onStatus: (statusText) => {
          updateMessage(session.id, assistantMsgId, (m) => ({ ...m, statusText }))
        },
        onDelta: (delta) => {
          updateMessage(session.id, assistantMsgId, (m) => ({
            ...m,
            content: m.content + delta,
            statusText: undefined,
          }))
        },
        onError: (errMsg) => {
          updateMessage(session.id, assistantMsgId, (m) => ({
            ...m,
            error: errMsg,
            statusText: undefined,
          }))
        },
        onDone: finishStream,
      })

      if (handle) {
        abortRef.current = handle.abort
      } else {
        finishStream()
      }
    } else if (config.provider === 'gemini-cli') {
      const handle = await streamGeminiCliChat(config, text, session.geminiCliSessionId, {
        onConversationId: (sessId) => {
          updateSession(session.id, (s) =>
            s.geminiCliSessionId === sessId ? s : { ...s, geminiCliSessionId: sessId },
          )
        },
        onStatus: (statusText) => {
          updateMessage(session.id, assistantMsgId, (m) => ({ ...m, statusText }))
        },
        onDelta: (delta) => {
          updateMessage(session.id, assistantMsgId, (m) => ({
            ...m,
            content: m.content + delta,
            statusText: undefined,
          }))
        },
        onError: (errMsg) => {
          updateMessage(session.id, assistantMsgId, (m) => ({
            ...m,
            error: errMsg,
            statusText: undefined,
          }))
        },
        onDone: finishStream,
      })

      if (handle) {
        abortRef.current = handle.abort
      } else {
        finishStream()
      }
    } else {
      const controller = new AbortController()
      abortRef.current = () => controller.abort()

      await streamGeminiChat(
        config,
        historySnapshot,
        text,
        {
          onStatus: (statusText) => {
            updateMessage(session.id, assistantMsgId, (m) => ({ ...m, statusText }))
          },
          onDelta: (delta) => {
            updateMessage(session.id, assistantMsgId, (m) => ({
              ...m,
              content: m.content + delta,
              statusText: undefined,
            }))
          },
          onError: (errMsg) => {
            updateMessage(session.id, assistantMsgId, (m) => ({
              ...m,
              error: errMsg,
              statusText: undefined,
            }))
          },
          onDone: finishStream,
        },
        controller.signal,
      )
    }
  }

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col gap-3 lg:h-[calc(100vh-2.6rem)] lg:flex-row">
      {/* 左侧历史对话栏 */}
      <aside className="card-surface flex shrink-0 flex-col p-3 lg:w-[232px]">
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
          新建对话
        </button>

        <div className="mt-3 flex flex-1 gap-1.5 overflow-x-auto lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
          {sessions.length === 0 ? (
            <div className="hidden flex-1 flex-col items-center justify-center px-3 text-center text-[12px] text-navy-400 dark:text-ink-500 lg:flex">
              <MessageSquare size={20} className="mb-2 opacity-50" />
              暂无历史对话
            </div>
          ) : (
            sessions.map((s) => {
              const isActive = s.id === activeSession?.id
              return (
                <div
                  key={s.id}
                  onClick={() => {
                    if (streaming) return
                    selectSession(s.id)
                  }}
                  className={cn(
                    'group flex shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-[12.5px] transition-colors lg:w-full',
                    isActive
                      ? 'border-accent-400/60 bg-accent-50/80 font-semibold text-navy-900 dark:border-accent-500/50 dark:bg-accent-900/25 dark:text-ink-50'
                      : 'border-transparent text-navy-600 hover:bg-navy-50/80 dark:text-ink-300 dark:hover:bg-white/5',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{s.title}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[10.5px] font-normal text-navy-400 dark:text-ink-500">
                      <span>
                        {s.provider === 'antigravity'
                          ? 'Antigravity'
                          : s.provider === 'gemini-cli'
                            ? 'Gemini CLI'
                            : 'Gemini API'}
                      </span>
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
      <section className="card-surface flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* 顶部引擎与模型控制条 */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-4 py-2.5 dark:border-ink-800">
          <div className="flex flex-wrap items-center gap-2">
            {/* 引擎切换胶囊 */}
            <div className="inline-flex rounded-xl border border-navy-100 bg-navy-50/70 p-0.5 dark:border-ink-800 dark:bg-ink-900/60">
              <button
                type="button"
                onClick={() => handleProviderSwitch('antigravity')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-all',
                  config.provider === 'antigravity'
                    ? 'bg-white text-navy-900 shadow-sm dark:bg-accent-600 dark:text-white'
                    : 'text-navy-500 hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100',
                )}
              >
                <Terminal size={13} />
                Antigravity
              </button>
              <button
                type="button"
                onClick={() => handleProviderSwitch('gemini-cli')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-all',
                  config.provider === 'gemini-cli'
                    ? 'bg-white text-navy-900 shadow-sm dark:bg-accent-600 dark:text-white'
                    : 'text-navy-500 hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100',
                )}
              >
                <Sparkles size={13} />
                Gemini CLI
              </button>
              <button
                type="button"
                onClick={() => handleProviderSwitch('gemini')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-all',
                  config.provider === 'gemini'
                    ? 'bg-white text-navy-900 shadow-sm dark:bg-accent-600 dark:text-white'
                    : 'text-navy-500 hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100',
                )}
              >
                Gemini API
              </button>
            </div>

            {/* 模型下拉 */}
            {config.provider === 'antigravity' ? (
              <select
                value={config.agyModel}
                onChange={(e) => setConfig({ agyModel: e.target.value })}
                className="h-8 rounded-xl border border-navy-100 bg-white/80 px-2.5 text-[12px] font-medium text-navy-700 outline-none focus:border-accent-500 dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-200"
              >
                {config.agyCachedModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            ) : config.provider === 'gemini-cli' ? (
              <select
                value={config.geminiCliModel}
                onChange={(e) => setConfig({ geminiCliModel: e.target.value })}
                className="h-8 rounded-xl border border-navy-100 bg-white/80 px-2.5 text-[12px] font-medium text-navy-700 outline-none focus:border-accent-500 dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-200"
              >
                {config.geminiCliCachedModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={
                  GEMINI_MODEL_PRESETS.some((m) => m.id === config.geminiModel) ? config.geminiModel : config.geminiModel
                }
                onChange={(e) => setConfig({ geminiModel: e.target.value })}
                className="h-8 rounded-xl border border-navy-100 bg-white/80 px-2.5 text-[12px] font-medium text-navy-700 outline-none focus:border-accent-500 dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-200"
              >
                {GEMINI_MODEL_PRESETS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
                {!GEMINI_MODEL_PRESETS.some((m) => m.id === config.geminiModel) ? (
                  <option value={config.geminiModel}>{config.geminiModel}</option>
                ) : null}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfig({ includeMindContext: !config.includeMindContext })}
              title="开启后将自动把今日任务、项目进度与专注数据提供给 AI"
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[11.5px] font-medium transition-colors',
                config.includeMindContext
                  ? 'border-accent-400/60 bg-accent-50/70 text-accent-700 dark:border-accent-500/50 dark:bg-accent-900/25 dark:text-accent-200'
                  : 'border-navy-100 text-navy-400 hover:text-navy-700 dark:border-ink-800 dark:text-ink-400',
              )}
            >
              <Database size={12} />
              Mind 上下文：{config.includeMindContext ? '开' : '关'}
            </button>

            <Link
              to="/settings"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-navy-100 px-2.5 text-[11.5px] font-medium text-navy-600 transition-colors hover:border-navy-200 hover:text-navy-900 dark:border-ink-800 dark:text-ink-300 dark:hover:text-ink-50"
            >
              <Settings2 size={13} />
              配置
            </Link>
          </div>
        </header>

        {/* 消息流区域 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 lg:px-6">
          {!activeSession || activeSession.messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-6">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-500/15 text-accent-600 dark:bg-accent-500/20 dark:text-accent-300">
                <Bot size={26} />
              </div>
              <h2 className="text-[20px] font-bold text-navy-900 dark:text-ink-50">
                Mind AI 助手
              </h2>
              <p className="mt-1.5 text-center text-[13px] text-navy-400 dark:text-ink-400">
                {config.provider === 'antigravity'
                  ? '当前已接入本地 Antigravity CLI（支持你的全部 Skill、MCP 插件与多轮会话）'
                  : config.provider === 'gemini-cli'
                    ? '当前已接入 Google 官方 Gemini CLI（直接用 Google 账号登录，免 API Key）'
                    : configured
                      ? `当前已接入 Gemini API（${config.geminiModel}）`
                      : '尚未配置 Gemini API Key，点击右上角「配置」即可连接'}
              </p>

              {!configured ? (
                <Link to="/settings" className="btn btn-primary btn-sm mt-4">
                  <Settings2 size={14} />
                  前往数据设置配置 AI
                </Link>
              ) : null}

              <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                {QUICK_PROMPTS.map(({ title, desc, icon: Icon, prompt }) => (
                  <button
                    key={title}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    className="group flex items-start gap-3 rounded-xl border border-navy-100 bg-white/60 p-3.5 text-left transition-all hover:border-accent-400/60 hover:bg-accent-50/40 dark:border-ink-800 dark:bg-white/[0.03] dark:hover:border-accent-500/50 dark:hover:bg-white/[0.06]"
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-100/80 text-navy-600 group-hover:bg-accent-500/15 group-hover:text-accent-600 dark:bg-ink-800 dark:text-ink-300 dark:group-hover:text-accent-300">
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
                return (
                  <div key={msg.id} className={cn('flex gap-3', isUser ? 'justify-end' : 'justify-start')}>
                    {!isUser ? (
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-500/15 text-accent-600 dark:bg-accent-500/20 dark:text-accent-300">
                        {msg.provider === 'antigravity' ? <Terminal size={14} /> : <Sparkles size={14} />}
                      </div>
                    ) : null}

                    <div
                      className={cn(
                        'group relative max-w-[85%] rounded-2xl px-4 py-3',
                        isUser
                          ? 'bg-accent-600 text-white'
                          : 'border border-navy-100 bg-white/80 dark:border-ink-800 dark:bg-white/[0.04]',
                      )}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{msg.content}</p>
                      ) : (
                        <>
                          {msg.content ? <SimpleMarkdown content={msg.content} /> : null}

                          {msg.statusText ? (
                            <div className="mt-1.5 flex items-center gap-2 text-[12px] text-navy-400 dark:text-ink-400">
                              <Loader2 size={13} className="animate-spin text-accent-500" />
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
                                {msg.provider === 'antigravity'
                                  ? 'Antigravity'
                                  : msg.provider === 'gemini-cli'
                                    ? 'Gemini CLI'
                                    : 'Gemini API'}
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

        {/* 底部输入框 */}
        <footer className="border-t border-navy-100 px-4 py-3 dark:border-ink-800">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-2xl border border-navy-200/80 bg-white/90 p-2 shadow-sm focus-within:border-accent-500 dark:border-ink-700 dark:bg-ink-900/70">
              <textarea
                ref={textareaRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void handleSend()
                  }
                }}
                placeholder={
                  config.provider === 'antigravity'
                    ? '向 Antigravity 提问，或输入 /技能 指令…（Enter 发送，Shift+Enter 换行）'
                    : config.provider === 'gemini-cli'
                      ? '向 Google Gemini CLI 提问…（Enter 发送，Shift+Enter 换行）'
                      : '向 Gemini API 提问…（Enter 发送，Shift+Enter 换行）'
                }
                className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13.5px] leading-relaxed text-navy-900 outline-none placeholder:text-navy-400 dark:text-ink-50 dark:placeholder:text-ink-500"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  title="停止生成"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-danger-600 px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-danger-700"
                >
                  <Square size={12} fill="currentColor" />
                  停止
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!input.trim()}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-accent-600 px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-accent-700 disabled:opacity-40"
                >
                  <Send size={13} />
                  发送
                </button>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-navy-400 dark:text-ink-500">
              <span>
                引擎：
                {config.provider === 'antigravity'
                  ? `Antigravity (${config.agyModel})`
                  : config.provider === 'gemini-cli'
                    ? `Gemini CLI (${config.geminiCliModel})`
                    : `Gemini API (${config.geminiModel})`}
                {config.provider === 'antigravity' && config.agyCwd ? ` · 目录：${config.agyCwd}` : ''}
                {config.provider === 'gemini-cli' && (config.geminiCliCwd || config.agyCwd)
                  ? ` · 目录：${config.geminiCliCwd || config.agyCwd}`
                  : ''}
              </span>
              {activeSession?.agyConversationId || activeSession?.geminiCliSessionId ? (
                <span className="font-mono opacity-80">会话已连接（多轮记忆中）</span>
              ) : null}
            </div>
          </div>
        </footer>
      </section>
    </div>
  )
}
