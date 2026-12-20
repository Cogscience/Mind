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
  AGENT_VENDORS,
  API_VENDORS,
  fetchAPIVendorModels,
  getAPIVendorMeta,
  getAPIVendorModelOptions,
  getActiveAPIProfile,
  getActiveAgentProfile,
  getAgentVendorMeta,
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
  const setAgentProfile = useAIStore((s) => s.setAgentProfile)
  const setAPIProfile = useAIStore((s) => s.setAPIProfile)
  const resetConfig = useAIStore((s) => s.resetConfig)

  const [showKey, setShowKey] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [loadingAPIModels, setLoadingAPIModels] = useState(false)
  const [testingAPI, setTestingAPI] = useState(false)
  const [agentStatus, setAgentStatus] = useState<{ vendor: string; ok: boolean; message: string } | null>(null)

  const desktop = isDesktopHost()
  const configured = isAIConfigured(config)
  const activeAgentMeta = getAgentVendorMeta(config.agentVendor)
  const activeAgentProfile = getActiveAgentProfile(config)
  const activeVendor = getAPIVendorMeta(config.apiVendor)
  const activeProfile = getActiveAPIProfile(config)

  const agentModelOptions =
    config.agentVendor === 'antigravity' ? config.agyCachedModels : activeAgentMeta.models
  const apiModelOptions = getAPIVendorModelOptions(config, activeVendor.id)

  const handleDetectAgent = async () => {
    if (!window.mindDesktop?.ai) {
      toast('仅桌面端 Mind.exe 支持检测本地 Agent CLI', 'warning')
      return
    }
    setDetecting(true)
    const res = await window.mindDesktop.ai.detectAgent(config.agentVendor, activeAgentProfile.cliPath)
    setDetecting(false)
    setAgentStatus({ vendor: config.agentVendor, ok: res.ok, message: res.message })
    if (res.ok && !activeAgentProfile.cliPath.trim() && res.path) {
      setAgentProfile(config.agentVendor, { cliPath: res.path })
    }
    toast(res.message, res.ok ? 'success' : 'danger')
  }

  const handleFetchAgyModels = async () => {
    if (!window.mindDesktop?.ai) {
      toast('仅桌面端 Mind.exe 支持拉取 Antigravity 模型列表', 'warning')
      return
    }
    setLoadingModels(true)
    const res = await window.mindDesktop.ai.listAgyModels(activeAgentProfile.cliPath)
    setLoadingModels(false)
    if (!res.ok || res.models.length === 0) {
      toast(res.error || '未能获取到可用模型，请确认已登录 Antigravity', 'danger')
      return
    }
    setConfig({ agyCachedModels: res.models })
    if (!res.models.some((m) => m.id === activeAgentProfile.model)) {
      setAgentProfile('antigravity', { model: res.models[0].id })
    }
    toast(`已同步 ${res.models.length} 个 Antigravity 可用模型`, 'success')
  }

  const handlePickCwd = async () => {
    if (!window.mindDesktop?.ai) return
    const selected = await window.mindDesktop.ai.pickDirectory(activeAgentProfile.cwd)
    if (selected) {
      setAgentProfile(config.agentVendor, { cwd: selected })
      toast(`工作目录已设为：${selected}`, 'success')
    }
  }

  const handleFetchAPIModels = async () => {
    setLoadingAPIModels(true)
    const res = await fetchAPIVendorModels(config)
    setLoadingAPIModels(false)
    if (!res.ok) {
      toast(res.message, 'danger')
      return
    }
    setAPIProfile(activeVendor.id, { cachedModels: res.models })
    toast(res.message, 'success')
  }

  const handleTestAPI = async () => {
    setTestingAPI(true)
    const res = await testAPIConnection(config)
    if (res.ok) {
      const mRes = await fetchAPIVendorModels(config)
      if (mRes.ok && mRes.models.length > 0) {
        setAPIProfile(activeVendor.id, { cachedModels: mRes.models })
      }
    }
    setTestingAPI(false)
    toast(res.message, res.ok ? 'success' : 'danger')
  }

  const providers: Array<{ id: AIProvider; title: string; desc: string; icon: typeof Terminal }> = [
    {
      id: 'agent',
      title: 'Agent（本地多厂商 CLI）',
      desc: '类似 Obsidian Claudian：支持 Antigravity、Claude Code、Codex 及自定义本地 Agent',
      icon: Terminal,
    },
    {
      id: 'api',
      title: 'AI对话（多厂商 API）',
      desc: '支持 DeepSeek、ChatGPT、Google Gemini 及任意 OpenAI 兼容接口，电脑与手机端通用',
      icon: Sparkles,
    },
  ]

  const currentAgentStatus = agentStatus?.vendor === config.agentVendor ? agentStatus : null

  const content = (
    <>
      {!embedded ? (
        <CardHeader
          title="内置 AI（Agent / AI对话）"
          subtitle="桌面端可直连本机 Antigravity / Claude Code / Codex 作为 Agent；同时支持通过 API 接入 DeepSeek、ChatGPT、Gemini 等主流模型。"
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
                  ? `Agent · ${activeAgentMeta.shortLabel}`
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
              style={
                active
                  ? {
                      borderColor: 'var(--accent-strong)',
                      backgroundColor: 'var(--accent-soft)',
                    }
                  : undefined
              }
              className={cn(
                'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                !active &&
                  'border-navy-100 bg-white/60 hover:border-navy-200 dark:border-ink-800 dark:bg-ink-900/40 dark:hover:border-ink-700',
              )}
            >
              <div
                style={active ? { backgroundColor: 'var(--accent-fill)', color: '#fff' } : undefined}
                className={cn(
                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                  !active && 'bg-navy-100 text-navy-500 dark:bg-ink-800 dark:text-ink-300',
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

      {/* Agent（多厂商本地 CLI）配置 */}
      {config.provider === 'agent' ? (
        <div className="mt-4 space-y-3 rounded-xl border border-navy-100 bg-navy-50/40 p-3.5 dark:border-ink-800 dark:bg-ink-900/40">
          {!desktop ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[12px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-200">
              当前处于浏览器/手机端，无法调用本机 Agent CLI。如需在手机端使用，请切换到上方的「AI对话（多厂商 API）」模式。
            </div>
          ) : null}

          {/* Agent 厂商切换胶囊 */}
          <div className="flex flex-wrap gap-2">
            {AGENT_VENDORS.map((vendor) => {
              const selected = config.agentVendor === vendor.id
              return (
                <button
                  key={vendor.id}
                  type="button"
                  onClick={() => setConfig({ agentVendor: vendor.id })}
                  style={
                    selected
                      ? { borderColor: 'var(--accent-fill)', backgroundColor: 'var(--accent-fill)', color: '#fff' }
                      : undefined
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold transition-all',
                    selected
                      ? 'shadow-sm'
                      : 'border-navy-100 bg-white/80 text-navy-600 hover:border-navy-200 dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-300 dark:hover:border-ink-700',
                  )}
                >
                  <Terminal size={12} />
                  {vendor.label}
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label={`${activeAgentMeta.shortLabel} CLI 路径`}>
              <div className="flex gap-2">
                <TextInput
                  value={activeAgentProfile.cliPath}
                  onChange={(e) => setAgentProfile(config.agentVendor, { cliPath: e.target.value })}
                  placeholder={activeAgentMeta.pathPlaceholder}
                  className="min-w-0 flex-1"
                />
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  onClick={handleDetectAgent}
                  disabled={detecting || !desktop}
                >
                  {detecting ? <RefreshCw size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  检测
                </Button>
              </div>
            </Field>

            <Field label="默认工作目录（Agent 读写文件与知识的目录）">
              <div className="flex gap-2">
                <TextInput
                  value={activeAgentProfile.cwd}
                  onChange={(e) => setAgentProfile(config.agentVendor, { cwd: e.target.value })}
                  placeholder="留空默认当前目录，可选择你的科研/笔记目录"
                  className="min-w-0 flex-1"
                />
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  onClick={handlePickCwd}
                  disabled={!desktop}
                >
                  <FolderOpen size={13} />
                  选择
                </Button>
              </div>
            </Field>
          </div>

          {config.agentVendor === 'custom' ? (
            <Field label="自定义启动参数模板（使用 {prompt} 作为消息占位符，不写则通过 stdin 传入）">
              <TextInput
                value={activeAgentProfile.customArgs}
                onChange={(e) => setAgentProfile('custom', { customArgs: e.target.value })}
                placeholder="例如：run --message {prompt}"
              />
            </Field>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <Field label={`${activeAgentMeta.shortLabel} 模型`}>
                <div className="flex gap-2">
                  <Select
                    value={activeAgentProfile.model}
                    onChange={(e) => setAgentProfile(config.agentVendor, { model: e.target.value })}
                    className="min-w-0 flex-1"
                  >
                    {agentModelOptions.map((m) => (
                      <option key={m.id || '__default__'} value={m.id}>
                        {m.id ? `${m.label} (${m.id})` : m.label}
                      </option>
                    ))}
                    {activeAgentProfile.model && !agentModelOptions.some((m) => m.id === activeAgentProfile.model) ? (
                      <option value={activeAgentProfile.model}>{activeAgentProfile.model}</option>
                    ) : null}
                  </Select>
                  {activeAgentMeta.supportsModelSync ? (
                    <Button
                      type="button"
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      onClick={handleFetchAgyModels}
                      disabled={loadingModels || !desktop}
                      title="从本机 Antigravity 实时拉取你的可用模型列表"
                    >
                      <RefreshCw size={13} className={loadingModels ? 'animate-spin' : ''} />
                      同步模型
                    </Button>
                  ) : null}
                </div>
              </Field>

              <Field label="工具执行权限模式">
                <Select
                  value={activeAgentProfile.permissionMode}
                  onChange={(e) =>
                    setAgentProfile(config.agentVendor, { permissionMode: e.target.value as AgyPermissionMode })
                  }
                >
                  <option value="bypass">完全授权（允许操作全电脑与全部插件 · 推荐）</option>
                  <option value="auto">auto（常规沙盒模式）</option>
                  <option value="accept-edits">accept-edits（自动允许文件编辑）</option>
                  <option value="plan">plan（仅规划与只读分析）</option>
                </Select>
              </Field>
            </div>
          )}

          {currentAgentStatus ? (
            <p
              className={cn(
                'text-[11.5px]',
                currentAgentStatus.ok ? 'text-mint-600 dark:text-mint-300' : 'text-danger-600 dark:text-danger-300',
              )}
            >
              {currentAgentStatus.message}
            </p>
          ) : (
            <p className="text-[11.5px] text-navy-400 dark:text-ink-400">{activeAgentMeta.hint}</p>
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
                  style={
                    selected
                      ? { borderColor: 'var(--accent-fill)', backgroundColor: 'var(--accent-fill)', color: '#fff' }
                      : undefined
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold transition-all',
                    selected
                      ? 'shadow-sm'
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
                  className="min-w-0 flex-1"
                />
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0"
                  onClick={() => setShowKey((v) => !v)}
                  title={showKey ? '隐藏' : '显示'}
                >
                  {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </Button>
              </div>
            </Field>

            <Field label={`可选模型（共 ${apiModelOptions.length} 个）`}>
              <div className="flex gap-2">
                <Select
                  value={apiModelOptions.some((m) => m.id === activeProfile.model) ? activeProfile.model : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      setAPIProfile(activeVendor.id, { model: e.target.value })
                    }
                  }}
                  className="min-w-0 flex-1"
                >
                  {apiModelOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  <option value="__custom__">自定义模型 ID…</option>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  onClick={handleFetchAPIModels}
                  disabled={loadingAPIModels || !activeProfile.apiKey.trim()}
                  title={`从 ${activeVendor.label} 实时拉取全部可用最新模型`}
                >
                  <RefreshCw size={13} className={loadingAPIModels ? 'animate-spin' : ''} />
                  拉取模型
                </Button>
              </div>
            </Field>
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
            <Button
              type="button"
              size="sm"
              variant="primary"
              className="shrink-0 whitespace-nowrap"
              onClick={handleTestAPI}
              disabled={testingAPI}
            >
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
            style={{ accentColor: 'var(--accent-fill)' }}
            className="h-4 w-4"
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
