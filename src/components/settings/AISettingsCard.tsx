import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react'
import { useState } from 'react'
import {
  GEMINI_MODEL_PRESETS,
  isAIConfigured,
  testGeminiConnection,
  useAIStore,
  type AIProvider,
  type AgyPermissionMode,
} from '../../lib/ai'
import { isDesktopHost } from '../../lib/desktopBridge'
import { cn } from '../../lib/utils'
import { toast } from '../../store/ui'
import { Badge, Button, Card, CardHeader } from '../ui'
import { Field, Select, TextArea, TextInput } from '../ui/form'

export function AISettingsCard() {
  const config = useAIStore((s) => s.config)
  const setConfig = useAIStore((s) => s.setConfig)
  const resetConfig = useAIStore((s) => s.resetConfig)

  const [showKey, setShowKey] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [testingGemini, setTestingGemini] = useState(false)
  const [agyStatus, setAgyStatus] = useState<{ ok: boolean; message: string } | null>(null)

  const desktop = isDesktopHost()
  const configured = isAIConfigured(config)

  const handleDetectAgy = async () => {
    if (!window.mindDesktop?.ai) {
      toast('仅桌面端 Mind.exe 支持检测本地 Antigravity CLI', 'warning')
      return
    }
    setDetecting(true)
    const res = await window.mindDesktop.ai.detectAgy(config.agyPath)
    setDetecting(false)
    setAgyStatus({ ok: res.ok, message: res.message })
    if (res.ok && !config.agyPath.trim() && res.path) {
      setConfig({ agyPath: res.path })
    }
    toast(res.message, res.ok ? 'success' : 'danger')
  }

  const handleFetchAgyModels = async () => {
    if (!window.mindDesktop?.ai) {
      toast('仅桌面端 Mind.exe 支持拉取 Antigravity 模型列表', 'warning')
      return
    }
    setLoadingModels(true)
    const res = await window.mindDesktop.ai.listAgyModels(config.agyPath)
    setLoadingModels(false)
    if (!res.ok || res.models.length === 0) {
      toast(res.error || '未能获取到可用模型，请确认已登录 agy', 'danger')
      return
    }
    const patch: Partial<typeof config> = { agyCachedModels: res.models }
    if (!res.models.some((m) => m.id === config.agyModel)) {
      patch.agyModel = res.models[0].id
    }
    setConfig(patch)
    toast(`已同步 ${res.models.length} 个 Antigravity 可用模型`, 'success')
  }

  const handlePickCwd = async () => {
    if (!window.mindDesktop?.ai) return
    const selected = await window.mindDesktop.ai.pickDirectory(config.agyCwd)
    if (selected) {
      setConfig({ agyCwd: selected })
      toast(`工作目录已设为：${selected}`, 'success')
    }
  }

  const handleTestGemini = async () => {
    setTestingGemini(true)
    const res = await testGeminiConnection(config)
    setTestingGemini(false)
    toast(res.message, res.ok ? 'success' : 'danger')
  }

  const providers: Array<{ id: AIProvider; title: string; desc: string; icon: typeof Terminal }> = [
    {
      id: 'antigravity',
      title: 'Antigravity（本地 CLI · 类似 Claudian）',
      desc: '直连本机已登录的 agy，自动继承全部 Skill、MCP 插件与账号额度',
      icon: Terminal,
    },
    {
      id: 'gemini',
      title: 'Gemini（API Key · 电脑/手机通用）',
      desc: '直连 Google Gemini API，电脑端与手机网页版均可随时使用',
      icon: Sparkles,
    },
  ]

  return (
    <Card className="xl:col-span-12">
      <CardHeader
        title="内置 AI 助手（Antigravity / Gemini）"
        subtitle="类似 Obsidian 的 Claudian：在 Mind 中直连本地 Antigravity CLI 或 Gemini API，并在「AI」页面进行流式对话。"
        action={
          <Badge
            className={
              configured
                ? 'border-mint-200 bg-mint-50 text-mint-700 dark:border-mint-800 dark:bg-mint-900/30 dark:text-mint-200'
                : 'border-navy-100 bg-white text-navy-400 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-400'
            }
          >
            <Bot size={11} />
            {configured
              ? config.provider === 'antigravity'
                ? 'Antigravity 本地引擎'
                : 'Gemini API 已配置'
              : '待配置'}
          </Badge>
        }
      />

      {/* 引擎切换 */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {providers.map(({ id, title, desc, icon: Icon }) => {
          const active = config.provider === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setConfig({ provider: id })}
              className={cn(
                'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                active
                  ? 'border-accent-500 bg-accent-50/70 dark:border-accent-500/80 dark:bg-accent-900/20'
                  : 'border-navy-100 bg-white/60 hover:border-navy-200 dark:border-ink-800 dark:bg-ink-900/40 dark:hover:border-ink-700',
              )}
            >
              <div
                className={cn(
                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                  active
                    ? 'bg-accent-600 text-white'
                    : 'bg-navy-100 text-navy-500 dark:bg-ink-800 dark:text-ink-300',
                )}
              >
                <Icon size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-navy-900 dark:text-ink-50">{title}</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-navy-400 dark:text-ink-400">{desc}</p>
              </div>
            </button>
          )
        })}
      </div>

      {/* Antigravity CLI 配置 */}
      {config.provider === 'antigravity' ? (
        <div className="mt-4 space-y-3 rounded-xl border border-navy-100 bg-navy-50/40 p-3.5 dark:border-ink-800 dark:bg-ink-900/40">
          {!desktop ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[12px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-200">
              当前处于浏览器/手机端，无法直接调用本机 <code>agy.exe</code>。如需在手机端使用 AI，请切换到上方的「Gemini（API Key）」模式。
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Antigravity CLI 路径（留空自动检测）">
              <div className="flex gap-2">
                <TextInput
                  value={config.agyPath}
                  onChange={(e) => setConfig({ agyPath: e.target.value })}
                  placeholder="例如：C:\Users\...\AppData\Local\agy\bin\agy.exe"
                />
                <Button type="button" size="sm" onClick={handleDetectAgy} disabled={detecting || !desktop}>
                  {detecting ? <RefreshCw size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  检测
                </Button>
              </div>
            </Field>

            <Field label="默认工作目录（Antigravity 读写文件与知识的目录）">
              <div className="flex gap-2">
                <TextInput
                  value={config.agyCwd}
                  onChange={(e) => setConfig({ agyCwd: e.target.value })}
                  placeholder="留空默认当前目录，可选择你的科研/笔记目录"
                />
                <Button type="button" size="sm" onClick={handlePickCwd} disabled={!desktop}>
                  <FolderOpen size={13} />
                  选择
                </Button>
              </div>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Antigravity 模型">
              <div className="flex gap-2">
                <Select
                  value={config.agyModel}
                  onChange={(e) => setConfig({ agyModel: e.target.value })}
                >
                  {config.agyCachedModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleFetchAgyModels}
                  disabled={loadingModels || !desktop}
                  title="从本机 agy 实时拉取你的可用模型列表"
                >
                  <RefreshCw size={13} className={loadingModels ? 'animate-spin' : ''} />
                  同步模型
                </Button>
              </div>
            </Field>

            <Field label="工具执行权限模式">
              <Select
                value={config.agyPermissionMode}
                onChange={(e) => setConfig({ agyPermissionMode: e.target.value as AgyPermissionMode })}
              >
                <option value="auto">auto（智能自动 · 推荐）</option>
                <option value="accept-edits">accept-edits（自动允许文件编辑）</option>
                <option value="plan">plan（仅规划与只读分析）</option>
                <option value="bypass">跳过权限提示（--dangerously-skip-permissions）</option>
              </Select>
            </Field>
          </div>

          {agyStatus ? (
            <p
              className={cn(
                'text-[11.5px]',
                agyStatus.ok ? 'text-mint-600 dark:text-mint-300' : 'text-danger-600 dark:text-danger-300',
              )}
            >
              {agyStatus.message}
            </p>
          ) : (
            <p className="text-[11.5px] text-navy-400 dark:text-ink-400">
              提示：使用你本机已登录的 Antigravity CLI（<code>agy.exe</code>），无需额外填 API Key，自动支持你已安装的 Skill、MCP 与多轮会话记忆。
            </p>
          )}
        </div>
      ) : (
        /* Gemini API 配置 */
        <div className="mt-4 space-y-3 rounded-xl border border-navy-100 bg-navy-50/40 p-3.5 dark:border-ink-800 dark:bg-ink-900/40">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Gemini API Key（仅保存在本机浏览器/桌面端）">
              <div className="flex gap-2">
                <TextInput
                  type={showKey ? 'text' : 'password'}
                  value={config.geminiApiKey}
                  onChange={(e) => setConfig({ geminiApiKey: e.target.value })}
                  placeholder="AIzaSy..."
                />
                <Button type="button" size="sm" onClick={() => setShowKey((v) => !v)} title={showKey ? '隐藏' : '显示'}>
                  {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </Button>
              </div>
            </Field>

            <Field label="Gemini 模型">
              <Select
                value={GEMINI_MODEL_PRESETS.some((m) => m.id === config.geminiModel) ? config.geminiModel : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    setConfig({ geminiModel: e.target.value })
                  }
                }}
              >
                {GEMINI_MODEL_PRESETS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
                <option value="__custom__">自定义模型 ID…</option>
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="自定义模型 ID（可直接输入任意 Gemini 模型名）">
              <TextInput
                value={config.geminiModel}
                onChange={(e) => setConfig({ geminiModel: e.target.value })}
                placeholder="gemini-2.5-flash"
              />
            </Field>

            <Field label="API Base URL（可选，默认官方地址）">
              <TextInput
                value={config.geminiBaseUrl}
                onChange={(e) => setConfig({ geminiBaseUrl: e.target.value })}
                placeholder="https://generativelanguage.googleapis.com"
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="flex items-center gap-1.5 text-[11.5px] text-navy-400 dark:text-ink-400">
              <KeyRound size={12} />
              可在 Google AI Studio（aistudio.google.com）免费获取 API Key。
            </p>
            <Button type="button" size="sm" variant="primary" onClick={handleTestGemini} disabled={testingGemini}>
              {testingGemini ? <RefreshCw size={13} className="animate-spin" /> : <Zap size={13} />}
              测试 Gemini 连接
            </Button>
          </div>
        </div>
      )}

      {/* 通用偏好：上下文注入与系统提示词 */}
      <div className="mt-4 space-y-3 border-t border-navy-100 pt-3.5 dark:border-ink-800">
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-navy-100 px-3.5 py-2.5 dark:border-ink-800">
          <div>
            <p className="text-[12.5px] font-semibold text-navy-900 dark:text-ink-100">
              自动注入 Mind 实时上下文
            </p>
            <p className="text-[11px] text-navy-400 dark:text-ink-400">
              对话时自动把今日任务、项目/子项目进度、临近截止日期与本周专注时长作为背景提供给 AI
            </p>
          </div>
          <input
            type="checkbox"
            checked={config.includeMindContext}
            onChange={(e) => setConfig({ includeMindContext: e.target.checked })}
            className="h-4 w-4 accent-accent-600"
          />
        </label>

        <Field label="默认系统提示词（System Prompt）">
          <TextArea
            rows={2}
            value={config.systemPrompt}
            onChange={(e) => setConfig({ systemPrompt: e.target.value })}
            placeholder="定义 AI 在 Mind 中的角色与回答风格…"
          />
        </Field>

        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              resetConfig()
              toast('AI 配置已恢复默认', 'success')
            }}
          >
            <RotateCcw size={13} />
            恢复默认配置
          </Button>
        </div>
      </div>
    </Card>
  )
}
