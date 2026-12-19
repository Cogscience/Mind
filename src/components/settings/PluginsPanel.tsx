import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Gauge,
  RefreshCw,
  Terminal,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { isDesktopHost } from '../../lib/desktopBridge'
import { MIND_PLUGINS, usePluginsStore, type MindPluginId } from '../../lib/plugins'
import { cn } from '../../lib/utils'
import { toast } from '../../store/ui'
import { Badge, Button } from '../ui'
import { Field, TextInput } from '../ui/form'

function PluginSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: () => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        onChange()
      }}
      style={checked ? { backgroundColor: 'var(--accent-fill)' } : undefined}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-200',
        !checked && 'bg-navy-200 dark:bg-ink-700',
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-200',
          checked ? 'translate-x-5' : 'translate-x-0.5',
        )}
        style={{ height: 18, width: 18 }}
      />
    </button>
  )
}

export function PluginsPanel() {
  const enabled = usePluginsStore((s) => s.enabled)
  const obsidian = usePluginsStore((s) => s.obsidian)
  const togglePlugin = usePluginsStore((s) => s.togglePlugin)
  const setObsidianConfig = usePluginsStore((s) => s.setObsidianConfig)
  const autoDetectObsidian = usePluginsStore((s) => s.autoDetectObsidian)

  const [selectedId, setSelectedId] = useState<MindPluginId | null>(null)
  const [detecting, setDetecting] = useState(false)
  const desktop = isDesktopHost()

  // 桌面端首次打开插件面板时若未填 Obsidian 仓库，自动探测一次
  useEffect(() => {
    if (desktop && !obsidian.vaultPath) {
      void autoDetectObsidian()
    }
  }, [desktop, obsidian.vaultPath, autoDetectObsidian])

  const handleDetectObsidian = async () => {
    setDetecting(true)
    const res = await autoDetectObsidian()
    setDetecting(false)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const handlePickVault = async () => {
    if (!window.mindDesktop?.ai) return
    const selected = await window.mindDesktop.ai.pickDirectory(obsidian.vaultPath)
    if (!selected) return
    const vaultName = selected.split(/[\\/]/).filter(Boolean).pop() || 'Obsidian'
    const folderRes = await window.mindDesktop.obsidian?.listFolders(selected)
    setObsidianConfig({
      vaultPath: selected,
      vaultName,
      topFolders: folderRes?.ok ? folderRes.folders : [],
    })
    toast(`Obsidian 仓库已设为：${vaultName}`, 'success')
  }

  const handleOpenObsidian = async () => {
    if (!window.mindDesktop?.obsidian) return
    const res = await window.mindDesktop.obsidian.open({ vaultName: obsidian.vaultName })
    if (!res.ok) {
      toast(res.error || '无法打开 Obsidian', 'danger')
    }
  }

  return (
    <div className="space-y-3">
      {MIND_PLUGINS.map((plugin) => {
        const isEnabled = Boolean(enabled[plugin.id])
        const isExpanded = selectedId === plugin.id
        const Icon = plugin.id === 'quota-monitor' ? Gauge : BookOpen

        return (
          <div
            key={plugin.id}
            style={isExpanded ? { borderColor: 'var(--accent-strong)' } : undefined}
            className={cn(
              'overflow-hidden rounded-2xl border transition-all',
              isExpanded
                ? 'bg-navy-50/40 dark:bg-white/[0.04]'
                : 'border-navy-100 bg-white/70 hover:border-navy-200 dark:border-ink-800 dark:bg-ink-900/40 dark:hover:border-ink-700',
            )}
          >
            {/* 插件头部行：点击展开功能介绍，右侧独立拨动开关 */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId((prev) => (prev === plugin.id ? null : plugin.id))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSelectedId((prev) => (prev === plugin.id ? null : plugin.id))
                }
              }}
              className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  style={
                    isEnabled
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }
                      : undefined
                  }
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    !isEnabled && 'bg-navy-100 text-navy-400 dark:bg-ink-800 dark:text-ink-500',
                  )}
                >
                  <Icon size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14px] font-bold text-navy-900 dark:text-ink-50">{plugin.name}</p>
                    <Badge className="border-navy-100 bg-white text-[10.5px] text-navy-400 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-400">
                      v{plugin.version}
                    </Badge>
                    {plugin.id === 'obsidian-bridge' && obsidian.vaultName ? (
                      <Badge className="border-mint-200 bg-mint-50 text-[10.5px] text-mint-700 dark:border-mint-800 dark:bg-mint-900/30 dark:text-mint-200">
                        {obsidian.vaultName}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-navy-400 dark:text-ink-400">{plugin.tagline}</p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <PluginSwitch
                  checked={isEnabled}
                  label={`开关插件：${plugin.name}`}
                  onChange={() => {
                    togglePlugin(plugin.id)
                    toast(`${plugin.name}已${isEnabled ? '关闭' : '开启'}`, 'info')
                  }}
                />
                {isExpanded ? (
                  <ChevronDown size={16} className="text-navy-400 dark:text-ink-400" />
                ) : (
                  <ChevronRight size={16} className="text-navy-400 dark:text-ink-400" />
                )}
              </div>
            </div>

            {/* 展开后的插件功能详细介绍 + 专属配置 */}
            {isExpanded ? (
              <div className="border-t border-navy-100/80 px-4 py-3.5 dark:border-ink-800">
                <p className="text-[12.5px] leading-relaxed text-navy-600 dark:text-ink-200">
                  {plugin.description}
                </p>

                <div className="mt-3 space-y-1.5">
                  <p className="text-[11.5px] font-semibold text-navy-500 dark:text-ink-300">核心能力：</p>
                  {plugin.features.map((feat) => (
                    <div key={feat} className="flex items-start gap-2 text-[12px] text-navy-500 dark:text-ink-300">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: 'var(--accent-strong)' }}
                      />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>

                <p className="mt-2.5 text-[11px] text-navy-400 dark:text-ink-500">生效位置：{plugin.where}</p>

                {/* Obsidian 知识库连接插件专属配置区 */}
                {plugin.id === 'obsidian-bridge' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可直接挂载本地 Obsidian 仓库与调用官方 CLI。
                      </p>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <Field label="Obsidian 知识库目录（Vault Path）">
                        <div className="flex gap-2">
                          <TextInput
                            value={obsidian.vaultPath}
                            onChange={(e) => {
                              const val = e.target.value
                              const name = val.split(/[\\/]/).filter(Boolean).pop() || ''
                              setObsidianConfig({ vaultPath: val, vaultName: name })
                            }}
                            placeholder="例如：F:\Obsidian\liushuo"
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            onClick={handlePickVault}
                            disabled={!desktop}
                          >
                            <FolderOpen size={13} />
                            选择仓库
                          </Button>
                        </div>
                      </Field>

                      <Field label="Obsidian 官方 CLI 路径（Obsidian.com）">
                        <div className="flex gap-2">
                          <TextInput
                            value={obsidian.cliPath}
                            onChange={(e) => setObsidianConfig({ cliPath: e.target.value })}
                            placeholder="自动检测 Obsidian.com"
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            onClick={handleDetectObsidian}
                            disabled={detecting || !desktop}
                          >
                            {detecting ? <RefreshCw size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                            自动检测
                          </Button>
                        </div>
                      </Field>
                    </div>

                    {obsidian.topFolders.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-navy-400 dark:text-ink-400">已识别目录：</span>
                        {obsidian.topFolders.slice(0, 10).map((f) => (
                          <span
                            key={f}
                            className="rounded-md border border-navy-100 bg-navy-50/70 px-1.5 py-0.5 text-[11px] text-navy-600 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-[11px] text-navy-400 dark:text-ink-400">
                        <Terminal size={12} />
                        开启后，Agent 会自动挂载该仓库目录，可直接搜索、读取、新建或更新 Obsidian 笔记。
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                        onClick={handleOpenObsidian}
                        disabled={!desktop}
                      >
                        <ExternalLink size={13} />
                        打开 Obsidian
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
