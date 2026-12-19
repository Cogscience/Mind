import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  FolderOpen,
  Gauge,
  Library,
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
  const zotero = usePluginsStore((s) => s.zotero)
  const neoread = usePluginsStore((s) => s.neoread)
  const togglePlugin = usePluginsStore((s) => s.togglePlugin)
  const setObsidianConfig = usePluginsStore((s) => s.setObsidianConfig)
  const setZoteroConfig = usePluginsStore((s) => s.setZoteroConfig)
  const setNeoReadConfig = usePluginsStore((s) => s.setNeoReadConfig)
  const autoDetectObsidian = usePluginsStore((s) => s.autoDetectObsidian)
  const autoDetectZotero = usePluginsStore((s) => s.autoDetectZotero)
  const autoDetectNeoRead = usePluginsStore((s) => s.autoDetectNeoRead)

  // 默认全部折叠，仅在用户点击时展开详细介绍与配置
  const [selectedId, setSelectedId] = useState<MindPluginId | null>(null)
  const [detectingId, setDetectingId] = useState<MindPluginId | null>(null)
  const desktop = isDesktopHost()

  // 桌面端首次打开插件面板时若尚未探测，自动探测本地 Obsidian / Zotero / NeoRead
  useEffect(() => {
    if (!desktop) return
    if (!obsidian.vaultPath) void autoDetectObsidian()
    if (!zotero.dataDir || !zotero.cliPath) void autoDetectZotero()
    if (!neoread.libraryDir || !neoread.cliPath) void autoDetectNeoRead()
  }, [
    desktop,
    obsidian.vaultPath,
    zotero.dataDir,
    zotero.cliPath,
    neoread.libraryDir,
    neoread.cliPath,
    autoDetectObsidian,
    autoDetectZotero,
    autoDetectNeoRead,
  ])

  const handleDetectObsidian = async () => {
    setDetectingId('obsidian-bridge')
    const res = await autoDetectObsidian()
    setDetectingId(null)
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
    if (!res.ok) toast(res.error || '无法打开 Obsidian', 'danger')
  }

  const handleDetectZotero = async () => {
    setDetectingId('zotero-bridge')
    const res = await autoDetectZotero()
    setDetectingId(null)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const handlePickZoteroDir = async () => {
    if (!window.mindDesktop?.ai) return
    const selected = await window.mindDesktop.ai.pickDirectory(zotero.dataDir)
    if (!selected) return
    setZoteroConfig({ dataDir: selected })
    toast(`Zotero 数据目录已设为：${selected}`, 'success')
  }

  const handleOpenZotero = async () => {
    if (!window.mindDesktop?.zotero) return
    const res = await window.mindDesktop.zotero.open()
    if (!res.ok) toast(res.error || '无法打开 Zotero', 'danger')
  }

  const handleDetectNeoRead = async () => {
    setDetectingId('neoread-bridge')
    const res = await autoDetectNeoRead()
    setDetectingId(null)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const handlePickNeoReadDir = async () => {
    if (!window.mindDesktop?.ai) return
    const selected = await window.mindDesktop.ai.pickDirectory(neoread.libraryDir)
    if (!selected) return
    setNeoReadConfig({ libraryDir: selected })
    toast(`NeoRead 库目录已设为：${selected}`, 'success')
  }

  const handleOpenNeoRead = async () => {
    if (!window.mindDesktop?.neoread) return
    const res = await window.mindDesktop.neoread.open()
    if (!res.ok) toast(res.error || '无法打开 NeoRead', 'danger')
  }

  const getIcon = (id: MindPluginId) => {
    if (id === 'quota-monitor') return Gauge
    if (id === 'obsidian-bridge') return BookOpen
    if (id === 'zotero-bridge') return Library
    return FileText
  }

  const getStatusBadge = (id: MindPluginId) => {
    if (id === 'obsidian-bridge' && obsidian.vaultName) return obsidian.vaultName
    if (id === 'zotero-bridge' && zotero.dataDir) return zotero.localApiOnline ? 'API 在线' : '已连接'
    if (id === 'neoread-bridge' && neoread.libraryDir) return '已连接'
    return ''
  }

  return (
    <div className="space-y-3">
      {MIND_PLUGINS.map((plugin) => {
        const isEnabled = Boolean(enabled[plugin.id])
        const isExpanded = selectedId === plugin.id
        const Icon = getIcon(plugin.id)
        const statusBadge = getStatusBadge(plugin.id)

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
                    {statusBadge ? (
                      <Badge className="border-mint-200 bg-mint-50 text-[10.5px] text-mint-700 dark:border-mint-800 dark:bg-mint-900/30 dark:text-mint-200">
                        {statusBadge}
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
                            disabled={detectingId === 'obsidian-bridge' || !desktop}
                          >
                            {detectingId === 'obsidian-bridge' ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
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

                {/* Zotero 文献库连接插件专属配置区 */}
                {plugin.id === 'zotero-bridge' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可调用本地 Zotero CLI 与访问 Zotero 文献库。
                      </p>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <Field label="Zotero 数据目录（含 zotero.sqlite）">
                        <div className="flex gap-2">
                          <TextInput
                            value={zotero.dataDir}
                            onChange={(e) => setZoteroConfig({ dataDir: e.target.value })}
                            placeholder="例如：F:\SCI_software\zotero\Zotero"
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            onClick={handlePickZoteroDir}
                            disabled={!desktop}
                          >
                            <FolderOpen size={13} />
                            选择目录
                          </Button>
                        </div>
                      </Field>

                      <Field label="Zotero CLI 路径（Mind 内置）">
                        <div className="flex gap-2">
                          <TextInput
                            value={zotero.cliPath}
                            onChange={(e) => setZoteroConfig({ cliPath: e.target.value })}
                            placeholder="自动定位 zotero-cli.cmd"
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            onClick={handleDetectZotero}
                            disabled={detectingId === 'zotero-bridge' || !desktop}
                          >
                            {detectingId === 'zotero-bridge' ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
                            自动检测
                          </Button>
                        </div>
                      </Field>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-[11px] text-navy-400 dark:text-ink-400">
                        <Terminal size={12} />
                        开启后，Agent 可直接用 Zotero CLI 检索论文、合集、笔记、PDF 标注并导出 BibTeX。
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                        onClick={handleOpenZotero}
                        disabled={!desktop}
                      >
                        <ExternalLink size={13} />
                        打开 Zotero
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* NeoRead 阅读库连接插件专属配置区 */}
                {plugin.id === 'neoread-bridge' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可调用本地 NeoRead CLI 与访问阅读库。
                      </p>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <Field label="NeoRead 阅读库目录（含 neoread.sqlite）">
                        <div className="flex gap-2">
                          <TextInput
                            value={neoread.libraryDir}
                            onChange={(e) => setNeoReadConfig({ libraryDir: e.target.value })}
                            placeholder="例如：F:\NeoRead\library\NeoRead Library"
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            onClick={handlePickNeoReadDir}
                            disabled={!desktop}
                          >
                            <FolderOpen size={13} />
                            选择目录
                          </Button>
                        </div>
                      </Field>

                      <Field label="NeoRead CLI 路径（Mind 内置）">
                        <div className="flex gap-2">
                          <TextInput
                            value={neoread.cliPath}
                            onChange={(e) => setNeoReadConfig({ cliPath: e.target.value })}
                            placeholder="自动定位 neoread-cli.cmd"
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            onClick={handleDetectNeoRead}
                            disabled={detectingId === 'neoread-bridge' || !desktop}
                          >
                            {detectingId === 'neoread-bridge' ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
                            自动检测
                          </Button>
                        </div>
                      </Field>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-[11px] text-navy-400 dark:text-ink-400">
                        <Terminal size={12} />
                        开启后，Agent 可直接检索 NeoRead 精读论文、全文段落、中文译文与 AI 问答记录。
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                        onClick={handleOpenNeoRead}
                        disabled={!desktop}
                      >
                        <ExternalLink size={13} />
                        打开 NeoRead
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
