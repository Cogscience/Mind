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
  API_VENDORS,
  getAPIVendorMeta,
  getActiveAPIProfile,
  isAIConfigured,
  testAPIConnection,
  useAIStore,
  type AIProvider,
  type AgyPermissionMode,
} from '../../lib/ai'
import { isDesktopHost } from '../../lib/desktopBridge'
import { cn } from '../../lib/utils'
import { toast } from '../../store/ui'
import { Badge, Button, Card, CardHeader } from '../ui'
import { Field, Select, TextArea, TextInput } from '../ui/form'

export function AISettingsCard({ embedded = false }: { embedded?: boolean }) {
  const config = useAIStore((s) => s.config)
  const setConfig = useAIStore((s) => s.setConfig)
  const setAPIProfile = useAIStore((s) => s.setAPIProfile)
  const resetConfig = useAIStore((s) => s.resetConfig)

  const [showKey, setShowKey] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [testingAPI, setTestingAPI] = useState(false)
  const [agyStatus, setAgyStatus] = useState<{ ok: boolean; message: string } | null>(null)

  const desktop = isDesktopHost()
  const configured = isAIConfigured(config)
  const activeVendor = getAPIVendorMeta(config.apiVendor)
  const activeProfile = getActiveAPIProfile(config)

  const handleDetectAgy = async () => {
    if (!window.mindDesktop?.ai) {
      toast('仅桌面端 Mind.exe 支持检测本地 Agent（Antigravity）', 'warning')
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
      toast('仅桌面端 Mind.exe 支持拉取 Agent 模型列表', 'warning')
      return
    }
    setLoadingModels(true)
    const res = await window.mindDesktop.ai.listAgyModels(config.agyPath)
    setLoadingModels(false)
    if (!res.ok || res.models.length === 0) {
      toast(res.error || '未能获取到可用模型，请确认已登录 Antigravity', 'danger')
      return
    }
    const patch: Partial<typeof config> = { agyCachedModels: res.models }
    if (!res.models.some((m) => m.id === config.agyModel)) {
      patch.agyModel = res.models[0].id
    }
    setConfig(patch)
    toast(`已同步 ${res.models.length} 个 Agent 可用模型`, 'success')
  }

  const handlePickCwd = async () => {
    if (!window.mindDesktop?.ai) return
    const selected = await window.mindDesktop.ai.pickDirectory(config.agyCwd)
    if (selected) {
      setConfig({ agyCwd: selected })
      toast(`工作目录已设为：${selected}`, 'success')
    }
  }

  const handleTestAPI = async () => {
    setTestingAPI(true)
    const res = await testAPIConnection(config)
    setTestingAPI(false)
    toast(res.message, res.ok ? 'success' : 'danger')
  }

  const providers: Array<{ id: AIProvider; title: string; desc: string; icon: typeof Terminal }> = [
    {
      id: 'agent',
      title: 'Agent（本地 Antigravity）',
      desc: '类似 Obsidian Claudian：直连本机 Antigravity，复用你的 Pro 额度、全部 Skill 与 MCP 插件',
      icon: Terminal,
    },
    {
      id: 'api',
      title: 'AI对话（多厂商 API）',
      desc: '支持 DeepSeek、ChatGPT、Google Gemini 及任意 OpenAI 兼容接口，电脑与手机端通用',
      icon: Sparkles,
    },
  ]

  const content = (
    <>
      {!embedded ? (
        <CardHeader
          title="内置 AI（Agent / AI对话）"
          subtitle="桌面端可直连本机 Antigravity 作为 Agent；同时支持通过 API 接入 DeepSeek、ChatGPT、Gemini 等主流模型。"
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
                ? config.provider === 'agent'
                  ? 'Agent 已就绪'
                  : `AI对话 · ${activeVendor.shortLabel}`
                : '待配置'}
            </Badge>
          }
        />
      ) : null}

      {/* 两大模式切换：Agent / AI对话 */}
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

      {/* Agent（Antigravity 本地 CLI）配置 */}
      {config.provider === 'agent' ? (
        <div className="mt-4 space-y-3 rounded-xl border border-navy-100 bg-navy-50/40 p-3.5 dark:border-ink-800 dark:bg-ink-900/40">
          {!desktop ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[12px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-200">
              当前处于浏览器/手机端，无法调用本机 Antigravity。如需在手机端使用，请切换到上方的「AI对话（多厂商 API）」模式。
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

            <Field label="默认工作目录（Agent 读写文件与知识的目录）">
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
            <Field label="Agent 模型">
              <div className="flex gap-2">
                <Select value={config.agyModel} onChange={(e) => setConfig({ agyModel: e.target.value })}>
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
                  title="从本机 Antigravity 实时拉取你的可用模型列表"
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
              提示：使用本机已登录的 Antigravity（<code>agy.exe</code>），无需填 API Key，自动支持你的全部 Skill、MCP 插件与多轮记忆。
            </p>
          )}
        </div>
      ) : (
        /* AI对话（多厂商 API）配置 */
        <div className="mt-4 space-y-3 rounded-xl border border-navy-100 bg-navy-50/40 p-3.5 dark:border-ink-800 dark:bg-ink-900/40">
          {/* 厂商选择标签（独立保存各厂商 Key，切换不丢失） */}
          <div className="flex flex-wrap gap-2">
            {API_VENDORS.map((vendor) => {
              const selected = config.apiVendor === vendor.id
              const hasKey = Boolean(config.apiProfiles[vendor.id]?.apiKey?.trim())
              return (
                <button
                  key={vendor.id}
                  type="button"
                  onClick={() => setConfig({ apiVendor: vendor.id })}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold transition-all',
                    selected
                      ? 'border-accent-500 bg-accent-600 text-white shadow-sm'
                      : 'border-navy-100 bg-white/80 text-navy-600 hover:border-navy-200 dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-300 dark:hover:border-ink-700',
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      hasKey ? (selected ? 'bg-mint-300' : 'bg-mint-500') : selected ? 'bg-white/40' : 'bg-navy-200 dark:bg-ink-600',
                    )}
                  />
                  {vendor.label}
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label={`${activeVendor.label} API Key（仅保存在本机）`}>
              <div className="flex gap-2">
                <TextInput
                  type={showKey ? 'text' : 'password'}
                  value={activeProfile.apiKey}
                  onChange={(e) => setAPIProfile(activeVendor.id, { apiKey: e.target.value })}
                  placeholder={activeVendor.keyPlaceholder}
                />
                <Button type="button" size="sm" onClick={() => setShowKey((v) => !v)} title={showKey ? '隐藏' : '显示'}>
                  {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </Button>
              </div>
            </Field>

            {activeVendor.models.length > 0 ? (
              <Field label="预设模型">
                <Select
                  value={activeVendor.models.some((m) => m.id === activeProfile.model) ? activeProfile.model : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      setAPIProfile(activeVendor.id, { model: e.target.value })
                    }
                  }}
                >
                  {activeVendor.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  <option value="__custom__">自定义模型 ID…</option>
                </Select>
              </Field>
            ) : (
              <Field label="模型 ID（Model）">
                <TextInput
                  value={activeProfile.model}
                  onChange={(e) => setAPIProfile(activeVendor.id, { model: e.target.value })}
                  placeholder={activeVendor.defaultModel}
                />
              </Field>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {activeVendor.models.length > 0 ? (
              <Field label="自定义模型 ID（可直接输入该厂商任意新模型）">
                <TextInput
                  value={activeProfile.model}
                  onChange={(e) => setAPIProfile(activeVendor.id, { model: e.target.value })}
                  placeholder={activeVendor.defaultModel}
                />
              </Field>
            ) : null}

            <Field label="API Base URL（支持官方地址或兼容中转地址）">
              <TextInput
                value={activeProfile.baseUrl}
                onChange={(e) => setAPIProfile(activeVendor.id, { baseUrl: e.target.value })}
                placeholder={activeVendor.defaultBaseUrl}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="flex items-center gap-1.5 text-[11.5px] text-navy-400 dark:text-ink-400">
              <KeyRound size={12} />
              {activeVendor.keyHint}
            </p>
            <Button type="button" size="sm" variant="primary" onClick={handleTestAPI} disabled={testingAPI}>
              {testingAPI ? <RefreshCw size={13} className="animate-spin" /> : <Zap size={13} />}
              测试 {activeVendor.shortLabel} 连接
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
    </>
  )

  return embedded ? content : <Card className="xl:col-span-12">{content}</Card>
}
