import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Gauge,
  Globe,
  Library,
  MessageCircle,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { isDesktopHost } from '../../lib/desktopBridge'
import { MIND_PLUGINS, usePluginsStore, type MindPluginId } from '../../lib/plugins'
import { cn } from '../../lib/utils'
import { toast } from '../../store/ui'
import { Badge, Button } from '../ui'
import { Field, Select, TextInput } from '../ui/form'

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
  const browser = usePluginsStore((s) => s.browser)
  const social = usePluginsStore((s) => s.social)
  const office = usePluginsStore((s) => s.office)
  const computer = usePluginsStore((s) => s.computer)
  const togglePlugin = usePluginsStore((s) => s.togglePlugin)
  const setObsidianConfig = usePluginsStore((s) => s.setObsidianConfig)
  const setZoteroConfig = usePluginsStore((s) => s.setZoteroConfig)
  const setNeoReadConfig = usePluginsStore((s) => s.setNeoReadConfig)
  const setBrowserConfig = usePluginsStore((s) => s.setBrowserConfig)
  const setSocialConfig = usePluginsStore((s) => s.setSocialConfig)
  const setOfficeConfig = usePluginsStore((s) => s.setOfficeConfig)
  const setComputerConfig = usePluginsStore((s) => s.setComputerConfig)
  const autoDetectObsidian = usePluginsStore((s) => s.autoDetectObsidian)
  const autoDetectZotero = usePluginsStore((s) => s.autoDetectZotero)
  const autoDetectNeoRead = usePluginsStore((s) => s.autoDetectNeoRead)
  const autoDetectBrowser = usePluginsStore((s) => s.autoDetectBrowser)
  const autoDetectSocial = usePluginsStore((s) => s.autoDetectSocial)
  const autoDetectOffice = usePluginsStore((s) => s.autoDetectOffice)
  const autoDetectComputerUse = usePluginsStore((s) => s.autoDetectComputerUse)

  // 默认全部折叠，仅在用户点击时展开详细介绍与配置
  const [selectedId, setSelectedId] = useState<MindPluginId | null>(null)
  const [detectingId, setDetectingId] = useState<MindPluginId | null>(null)
  const desktop = isDesktopHost()

  // 桌面端首次打开插件面板时若尚未探测，自动探测本地 Obsidian / Zotero / NeoRead
  useEffect(() => {
    if (!desktop) return
    if (!obsidian.vaultPath) void autoDetectObsidian()
    if (!zotero.dataDir || !zotero.mcpRegistered) void autoDetectZotero()
    if (!neoread.libraryDir || !neoread.cliPath) void autoDetectNeoRead()
    if (!browser.mcpRegistered) void autoDetectBrowser()
    if (!social.cliPath) void autoDetectSocial()
    if (!office.cliPath) void autoDetectOffice()
    if (!computer.cliPath) void autoDetectComputerUse()
  }, [
    desktop,
    obsidian.vaultPath,
    zotero.dataDir,
    zotero.mcpRegistered,
    neoread.libraryDir,
    neoread.cliPath,
    browser.mcpRegistered,
    social.cliPath,
    office.cliPath,
    computer.cliPath,
    autoDetectObsidian,
    autoDetectZotero,
    autoDetectNeoRead,
    autoDetectBrowser,
    autoDetectSocial,
    autoDetectOffice,
    autoDetectComputerUse,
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

  const handleDetectBrowser = async () => {
    setDetectingId('browser-bridge')
    const res = await autoDetectBrowser()
    setDetectingId(null)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const handleLaunchBrowserDebug = async () => {
    if (!window.mindDesktop?.browser) return
    const res = await window.mindDesktop.browser.launchDebug({
      browserId: browser.preferredBrowser,
      cdpPort: browser.cdpPort,
    })
    if (res.ok) {
      toast(`已启动 ${res.browserName} 调试窗口（端口 ${res.port}）`, 'success')
      window.setTimeout(() => void autoDetectBrowser(), 1200)
    } else {
      toast(res.error || '启动调试浏览器失败', 'danger')
    }
  }

  const handleDetectSocial = async () => {
    setDetectingId('social-bridge')
    const res = await autoDetectSocial()
    setDetectingId(null)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const handleOpenSocial = async (app: 'wechat' | 'qq') => {
    if (!window.mindDesktop?.social) return
    const res = await window.mindDesktop.social.open({
      app,
      wechatExe: social.wechatExe,
      qqExe: social.qqExe,
    })
    if (!res.ok) toast(res.error || `无法打开${app === 'qq' ? 'QQ' : '微信'}`, 'danger')
  }

  const handleDetectOffice = async () => {
    setDetectingId('office-bridge')
    const res = await autoDetectOffice()
    setDetectingId(null)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const handleDetectComputerUse = async () => {
    setDetectingId('computer-use')
    const res = await autoDetectComputerUse()
    setDetectingId(null)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const getIcon = (id: MindPluginId) => {
    if (id === 'quota-monitor') return Gauge
    if (id === 'obsidian-bridge') return BookOpen
    if (id === 'zotero-bridge') return Library
    if (id === 'neoread-bridge') return FileText
    if (id === 'browser-bridge') return Globe
    if (id === 'social-bridge') return MessageCircle
    if (id === 'office-bridge') return FileSpreadsheet
    return Monitor
  }

  const getStatusBadge = (id: MindPluginId) => {
    if (id === 'obsidian-bridge' && obsidian.vaultName) return obsidian.vaultName
    if (id === 'zotero-bridge' && (zotero.mcpRegistered || zotero.dataDir)) {
      return zotero.mcpRegistered ? (zotero.localApiOnline ? 'MCP · API 在线' : 'MCP 已注册') : 'MCP 待同步'
    }
    if (id === 'neoread-bridge' && neoread.libraryDir) return '已连接'
    if (id === 'browser-bridge' && (browser.mcpRegistered || browser.mcpInstalled)) {
      return browser.mcpRegistered
        ? browser.connectionMode === 'cdp'
          ? browser.cdpOnline
            ? 'MCP · CDP 在线'
            : 'MCP · CDP 模式'
          : 'MCP 已注册'
        : 'MCP 待同步'
    }
    if (id === 'social-bridge' && (social.wechatExe || social.qqExe)) {
      return [social.wechatExe ? '微信' : null, social.qqExe ? 'QQ' : null].filter(Boolean).join(' / ')
    }
    if (id === 'office-bridge' && office.cliPath) {
      return office.engines.length > 0 ? 'Word / Excel / PPT' : '已就绪'
    }
    if (id === 'computer-use' && computer.cliPath) {
      return computer.screenWidth && computer.screenHeight
        ? `${computer.screenWidth}×${computer.screenHeight}`
        : '已就绪'
    }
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

                {/* Zotero 文献库连接插件专属配置区（MCP） */}
                {plugin.id === 'zotero-bridge' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可自动管理本地 Zotero MCP 配置与访问文献库。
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

                      <Field label="Zotero MCP 启动命令（zotero-mcp）">
                        <div className="flex gap-2">
                          <TextInput
                            value={zotero.mcpCommand}
                            onChange={(e) => setZoteroConfig({ mcpCommand: e.target.value })}
                            placeholder="自动定位 zotero-mcp.exe"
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
                            检测并同步
                          </Button>
                        </div>
                      </Field>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-[11px] text-navy-400 dark:text-ink-400">
                        <Terminal size={12} />
                        {zotero.mcpRegistered
                          ? `已自动注册到 Antigravity MCP（zotero · ZOTERO_LOCAL=true）`
                          : '开启后自动注册 zotero MCP 到 ~/.gemini/config/mcp_config.json。'}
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

                {/* Chrome 浏览器连接插件专属配置区（Google 官方 chrome-devtools-mcp） */}
                {plugin.id === 'browser-bridge' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可连接本机 Chrome 并运行 Chrome DevTools MCP。
                      </p>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <Field label="Chrome MCP 连接模式">
                        <Select
                          value={browser.connectionMode || 'auto'}
                          onChange={(e) => {
                            const nextMode = e.target.value as 'auto' | 'cdp'
                            setBrowserConfig({ connectionMode: nextMode })
                            if (desktop && enabled['browser-bridge'] && window.mindDesktop?.browser?.syncMcp) {
                              void window.mindDesktop.browser
                                .syncMcp({
                                  enabled: true,
                                  mcpCommand: browser.mcpCommand,
                                  connectionMode: nextMode,
                                  cdpPort: browser.cdpPort,
                                })
                                .then((res) => {
                                  if (res?.ok) {
                                    setBrowserConfig({ mcpRegistered: res.registered })
                                    toast(
                                      `Chrome MCP 已切换为${nextMode === 'cdp' ? `调试端口 (CDP ${browser.cdpPort})` : '自动托管 Chrome'}`,
                                      'success',
                                    )
                                  }
                                })
                            }
                          }}
                        >
                          <option value="auto">自动托管 Chrome（推荐，开箱即用）</option>
                          <option value="cdp">连接已开启的调试 Chrome（CDP {browser.cdpPort}）</option>
                        </Select>
                      </Field>

                      <Field label="Chrome DevTools MCP 启动命令">
                        <div className="flex gap-2">
                          <TextInput
                            value={browser.mcpCommand}
                            onChange={(e) => setBrowserConfig({ mcpCommand: e.target.value })}
                            placeholder="自动定位 chrome-devtools-mcp.cmd"
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            onClick={handleDetectBrowser}
                            disabled={detectingId === 'browser-bridge' || !desktop}
                          >
                            {detectingId === 'browser-bridge' ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
                            检测并同步
                          </Button>
                        </div>
                      </Field>
                    </div>

                    {browser.installedNames.length > 0 ? (
                      <p className="text-[11.5px] text-navy-500 dark:text-ink-300">
                        已检测到本机浏览器：{browser.installedNames.join('、')} ·{' '}
                        {browser.mcpRegistered ? '已注册到 Antigravity MCP（chrome-devtools）' : '待同步 MCP 配置'}
                        {browser.cdpOnline ? ` · CDP ${browser.cdpPort} 在线` : ''}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-[11px] text-navy-400 dark:text-ink-400">
                        <Terminal size={12} />
                        默认「自动托管」无需手动开端口；若切换为 CDP 模式，可点右侧一键启动调试 Chrome。
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                        onClick={handleLaunchBrowserDebug}
                        disabled={!desktop}
                      >
                        <ExternalLink size={13} />
                        启动调试 Chrome
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* 微信与 QQ 社交软件联动插件专属配置区 */}
                {plugin.id === 'social-bridge' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可直接联动本机微信与 QQ 客户端。
                      </p>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <Field label="微信客户端路径（Weixin.exe / WeChat.exe）">
                        <TextInput
                          value={social.wechatExe}
                          onChange={(e) => setSocialConfig({ wechatExe: e.target.value })}
                          placeholder="例如：E:\software\微信\Weixin\Weixin.exe"
                        />
                      </Field>

                      <Field label="QQ 客户端路径（QQ.exe）">
                        <TextInput
                          value={social.qqExe}
                          onChange={(e) => setSocialConfig({ qqExe: e.target.value })}
                          placeholder="例如：E:\software\QQ\QQ.exe"
                        />
                      </Field>
                    </div>

                    <Field label="Social CLI 路径（Mind 内置）">
                      <div className="flex gap-2">
                        <TextInput
                          value={social.cliPath}
                          onChange={(e) => setSocialConfig({ cliPath: e.target.value })}
                          placeholder="自动定位 social-cli.cmd"
                          className="min-w-0 flex-1"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="shrink-0 whitespace-nowrap"
                          onClick={handleDetectSocial}
                          disabled={detectingId === 'social-bridge' || !desktop}
                        >
                          {detectingId === 'social-bridge' ? (
                            <RefreshCw size={13} className="animate-spin" />
                          ) : (
                            <CheckCircle2 size={13} />
                          )}
                          自动检测
                        </Button>
                      </div>
                    </Field>

                    {/* 安全审核开关：默认开启 */}
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-navy-100/80 bg-navy-50/50 px-3 py-2.5 dark:border-ink-800 dark:bg-ink-900/60">
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={16} style={{ color: 'var(--accent-strong)' }} className="shrink-0" />
                        <div>
                          <p className="text-[12.5px] font-semibold text-navy-800 dark:text-ink-100">
                            发送前必须经我审核确认（推荐）
                          </p>
                          <p className="text-[11px] text-navy-400 dark:text-ink-400">
                            开启后，Agent 必须先列出接收人、正文与附件草稿等你批准，绝不擅自发出消息或文件。
                          </p>
                        </div>
                      </div>
                      <PluginSwitch
                        checked={social.requireReviewBeforeSend}
                        label="发送前必须经我审核确认"
                        onChange={() =>
                          setSocialConfig({ requireReviewBeforeSend: !social.requireReviewBeforeSend })
                        }
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-[11px] text-navy-400 dark:text-ink-400">
                        <Terminal size={12} />
                        支持让 Agent 整理今日日程/文件并先生成草稿，审核通过后自动发送。
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          className="shrink-0 whitespace-nowrap"
                          onClick={() => handleOpenSocial('wechat')}
                          disabled={!desktop}
                        >
                          <ExternalLink size={13} />
                          打开微信
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="shrink-0 whitespace-nowrap"
                          onClick={() => handleOpenSocial('qq')}
                          disabled={!desktop}
                        >
                          <ExternalLink size={13} />
                          打开 QQ
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Office 与全格式文档操控插件专属配置区 */}
                {plugin.id === 'office-bridge' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可直接调用本地 Office CLI 读写文档。
                      </p>
                    ) : null}

                    <Field label="Office CLI 路径（Mind 内置）">
                      <div className="flex gap-2">
                        <TextInput
                          value={office.cliPath}
                          onChange={(e) => setOfficeConfig({ cliPath: e.target.value })}
                          placeholder="自动定位 office-cli.cmd"
                          className="min-w-0 flex-1"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="shrink-0 whitespace-nowrap"
                          onClick={handleDetectOffice}
                          disabled={detectingId === 'office-bridge' || !desktop}
                        >
                          {detectingId === 'office-bridge' ? (
                            <RefreshCw size={13} className="animate-spin" />
                          ) : (
                            <CheckCircle2 size={13} />
                          )}
                          自动检测
                        </Button>
                      </div>
                    </Field>

                    {office.engines.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-navy-400 dark:text-ink-400">
                          已就绪引擎（Python {office.pythonVersion || ''}）：
                        </span>
                        {office.engines.map((eng) => (
                          <span
                            key={eng}
                            className="rounded-md border border-navy-100 bg-navy-50/70 px-1.5 py-0.5 font-mono text-[11px] text-navy-600 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300"
                          >
                            {eng}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <p className="flex items-center gap-1.5 text-[11px] text-navy-400 dark:text-ink-400">
                      <Terminal size={12} />
                      开启后，Agent 可直接新建、读取与编辑 Word / Excel / PPT / PDF / TXT 等各类本地文件。
                    </p>
                  </div>
                ) : null}

                {/* Computer Use 桌面操控插件专属配置区 */}
                {plugin.id === 'computer-use' ? (
                  <div className="mt-3.5 space-y-3 rounded-xl border border-navy-100 bg-white/70 p-3.5 dark:border-ink-800 dark:bg-ink-900/50">
                    {!desktop ? (
                      <p className="text-[12px] text-amber-600 dark:text-amber-300">
                        当前为浏览器/手机端，仅桌面端 Mind.exe 可操控本机屏幕、鼠标与键盘。
                      </p>
                    ) : null}

                    <Field label="Computer Use CLI 路径（Mind 内置）">
                      <div className="flex gap-2">
                        <TextInput
                          value={computer.cliPath}
                          onChange={(e) => setComputerConfig({ cliPath: e.target.value })}
                          placeholder="自动定位 computer-cli.cmd"
                          className="min-w-0 flex-1"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="shrink-0 whitespace-nowrap"
                          onClick={handleDetectComputerUse}
                          disabled={detectingId === 'computer-use' || !desktop}
                        >
                          {detectingId === 'computer-use' ? (
                            <RefreshCw size={13} className="animate-spin" />
                          ) : (
                            <CheckCircle2 size={13} />
                          )}
                          自动检测
                        </Button>
                      </div>
                    </Field>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="全局语音唤起快捷键（类 Skydive）">
                        <Select
                          value={computer.quickHotkey}
                          onChange={(e) => setComputerConfig({ quickHotkey: e.target.value })}
                        >
                          <option value="Alt+Shift+Space">Alt + Shift + Space（推荐）</option>
                          <option value="Ctrl+Alt+Space">Ctrl + Alt + Space</option>
                          <option value="Alt+Shift+M">Alt + Shift + M</option>
                          <option value="">关闭全局快捷键</option>
                        </Select>
                      </Field>

                      <div className="flex items-center justify-between gap-3 rounded-xl border border-navy-100/80 bg-navy-50/50 px-3 py-2 dark:border-ink-800 dark:bg-ink-900/60">
                        <div>
                          <p className="text-[12px] font-semibold text-navy-800 dark:text-ink-100">
                            唤起时自动开启语音
                          </p>
                          <p className="text-[11px] text-navy-400 dark:text-ink-400">
                            按下快捷键直接弹出 Win+H 语音听写
                          </p>
                        </div>
                        <PluginSwitch
                          checked={computer.autoVoiceOnSummon}
                          label="唤起时自动开启语音"
                          onChange={() =>
                            setComputerConfig({ autoVoiceOnSummon: !computer.autoVoiceOnSummon })
                          }
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl border border-navy-100/80 bg-navy-50/50 px-3 py-2 text-[11.5px] text-navy-500 dark:border-ink-800 dark:bg-ink-900/60 dark:text-ink-300">
                      <ShieldCheck size={15} style={{ color: 'var(--accent-strong)' }} className="shrink-0" />
                      <span>
                        紧急急停保护已开启：Agent 操控键鼠过程中，随时将鼠标猛移到屏幕左上角 (0, 0) 即可立即中止。
                      </span>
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
