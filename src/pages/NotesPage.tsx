import {
  ArrowLeft,
  BookOpen,
  Code2,
  Database,
  ExternalLink,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Palette,
  Presentation,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspaceStore } from '../store/workspace'
import { toast } from '../store/ui'
import {
  isDesktopHost,
  type LocalResourceFileItem,
  type ObsidianBrowseFolderItem,
} from '../lib/desktopBridge'
import { useNotebookLMStore } from '../lib/notebookLM'
import { uid } from '../lib/utils'
import { PageHeader } from '../components/layout/PageHeader'
import { Badge, Button, EmptyState, IconButton } from '../components/ui'
import { TextInput } from '../components/ui/form'
import { ResourcesPage } from './ResourcesPage'

const WEBSITES_VIEW_KEY = '__websites__'
const FOLDER_COLORS_STORAGE_KEY = 'mind:folder-colors:v1'

const FOLDER_COLOR_PRESETS = [
  { name: '天蓝', hex: '#38bdf8' },
  { name: '紫罗兰', hex: '#a78bfa' },
  { name: '翡翠绿', hex: '#34d399' },
  { name: '琥珀金', hex: '#fbbf24' },
  { name: '珊瑚橙', hex: '#fb923c' },
  { name: '玫瑰粉', hex: '#f472b6' },
  { name: '绯红', hex: '#fb7185' },
  { name: '青碧', hex: '#2dd4bf' },
  { name: '靛蓝', hex: '#818cf8' },
  { name: '银灰', hex: '#94a3b8' },
]

// Obsidian 原生可直接打开的文件格式
const OBSIDIAN_NATIVE_EXTS = new Set(['.md', '.canvas', '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'])

function loadFolderColors(): Record<string, string> {
  try {
    const raw = localStorage.getItem(FOLDER_COLORS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function getFolderIconStyle(hex: string | undefined): React.CSSProperties {
  if (!hex) {
    return { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }
  }
  return {
    backgroundColor: `${hex}26`,
    color: hex,
    border: `1px solid ${hex}44`,
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getFileVisual(ext: string): {
  label: string
  colorClass: string
  icon: typeof FileText
} {
  const e = ext.toLowerCase()
  if (e === '.canvas') {
    return { label: 'CANVAS', colorClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30', icon: BookOpen }
  }
  if (e === '.md') {
    return { label: 'MD', colorClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30', icon: FileText }
  }
  if (e === '.doc' || e === '.docx') {
    return { label: 'WORD', colorClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30', icon: FileText }
  }
  if (e === '.xls' || e === '.xlsx' || e === '.csv' || e === '.tsv') {
    return { label: 'EXCEL', colorClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', icon: FileSpreadsheet }
  }
  if (e === '.ppt' || e === '.pptx') {
    return { label: 'PPT', colorClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30', icon: Presentation }
  }
  if (e === '.pdf') {
    return { label: 'PDF', colorClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30', icon: FileText }
  }
  if (e === '.png' || e === '.jpg' || e === '.jpeg' || e === '.webp' || e === '.gif' || e === '.bmp') {
    return { label: '图片', colorClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30', icon: ImageIcon }
  }
  if (e === '.py' || e === '.ipynb') {
    return {
      label: e === '.ipynb' ? 'IPYNB' : 'PYTHON',
      colorClass: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
      icon: Code2,
    }
  }
  if (e === '.m') {
    return { label: 'MATLAB', colorClass: 'bg-orange-500/15 text-orange-400 border-orange-500/30', icon: Code2 }
  }
  if (e === '.mat') {
    return { label: 'MAT', colorClass: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30', icon: Database }
  }
  if (e === '.edf' || e === '.fif' || e === '.set' || e === '.fdt' || e === '.nii' || e === '.gz') {
    return {
      label: e.replace(/^\./, '').toUpperCase(),
      colorClass: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
      icon: Database,
    }
  }
  if (e === '.zip' || e === '.rar' || e === '.7z') {
    return {
      label: e.replace(/^\./, '').toUpperCase(),
      colorClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
      icon: FileArchive,
    }
  }
  if (e === '.txt') {
    return { label: 'TXT', colorClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30', icon: FileText }
  }
  return {
    label: (e.replace(/^\./, '') || 'FILE').toUpperCase(),
    colorClass: 'bg-white/10 text-ink-300 border-white/15',
    icon: File,
  }
}

/**
 * 「资料」页：完全直连 Obsidian 超级知识库（F:\Obsidian\liushuo）的实时文件目录 + 常用网站入口。
 * - 所有笔记、画布与文件存储统一交由 Obsidian 管理（Mind 不再内置新建/编辑画布）
 * - 点击文件夹逐级浏览 Obsidian 目录，点击文件直接在 Obsidian（或系统默认程序）中打开
 * - 任意文件可一键 ✨ 送入 Mind AI 资料库进行有据问答，也可直接由 Mind Agent 调用
 */
export function NotesPage({ initialFolder }: { initialFolder?: 'websites' } = {}) {
  const resources = useWorkspaceStore((s) => s.resources)
  const navigate = useNavigate()

  const [inWebsites, setInWebsites] = useState(initialFolder === 'websites')
  const [relPath, setRelPath] = useState('')
  const [folders, setFolders] = useState<ObsidianBrowseFolderItem[]>([])
  const [files, setFiles] = useState<LocalResourceFileItem[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [folderColors, setFolderColors] = useState<Record<string, string>>(() => loadFolderColors())
  const [colorPickerKey, setColorPickerKey] = useState<string | null>(null)

  const desktop = isDesktopHost()

  const loadDir = useCallback(
    async (targetRel: string) => {
      if (!desktop || !window.mindDesktop?.obsidian?.browseDir) return
      setLoading(true)
      try {
        const res = await window.mindDesktop.obsidian.browseDir(targetRel)
        if (res.ok) {
          setRelPath(res.currentRel)
          setFolders(res.folders)
          setFiles(res.files)
        } else if (res.error) {
          toast(res.error, 'warning')
        }
      } finally {
        setLoading(false)
      }
    },
    [desktop],
  )

  useEffect(() => {
    if (inWebsites) return
    void loadDir(relPath)
  }, [inWebsites, relPath, loadDir])

  const setFolderColor = (key: string, hex: string | null) => {
    setFolderColors((prev) => {
      const next = { ...prev }
      if (hex) next[key] = hex
      else delete next[key]
      try {
        localStorage.setItem(FOLDER_COLORS_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const openFileItem = (file: LocalResourceFileItem, forceObsidian = false) => {
    if (!desktop) return
    const ext = file.ext.toLowerCase()
    const fileRel = relPath ? `${relPath}/${file.name}` : file.name
    if (forceObsidian || OBSIDIAN_NATIVE_EXTS.has(ext)) {
      if (window.mindDesktop?.obsidian?.open) {
        void window.mindDesktop.obsidian.open({ vaultName: 'liushuo', file: fileRel })
        return
      }
    }
    void window.mindDesktop?.canvas?.openFile(file.path)
  }

  const sendFileToAINotebook = async (file: LocalResourceFileItem) => {
    if (!desktop || !window.mindDesktop?.notebook?.parseFilePaths) return
    const res = await window.mindDesktop.notebook.parseFilePaths([file.path])
    if (!res.ok || res.files.length === 0 || (res.files[0].pages.length === 0 && !res.files[0].imageDataUrl)) {
      toast(`暂无法将「${file.name}」解析为资料库文本或图片`, 'warning')
      return
    }
    const parsed = res.files[0]
    const nbStore = useNotebookLMStore.getState()
    await nbStore.init()
    const targetNbId = nbStore.activeNotebookId ?? nbStore.createNotebook('Obsidian 资料库')
    nbStore.addSources(targetNbId, [
      {
        id: uid('src'),
        name: parsed.name,
        kind: parsed.kind,
        filePath: parsed.path,
        imageDataUrl: parsed.imageDataUrl,
        checked: true,
        addedAt: new Date().toISOString(),
        charCount: parsed.totalChars,
        pages: parsed.pages,
      },
    ])
    toast(`已将「${file.name}」送入 AI 资料库`, 'success')
    window.dispatchEvent(new CustomEvent('mind:open-ai-notebook'))
    navigate('/ai')
  }

  // 内置「网站」页面（保留原有全部网站收藏）
  if (inWebsites) {
    return (
      <ResourcesPage
        onBack={() => {
          setInWebsites(false)
          setQuery('')
        }}
      />
    )
  }

  const trimmedQuery = query.trim().toLowerCase()
  const crumbs = relPath ? relPath.split('/').filter(Boolean) : []
  const isRoot = crumbs.length === 0

  const showWebsitesCard = useMemo(() => {
    if (!isRoot) return false
    if (!trimmedQuery) return true
    if ('网站'.includes(trimmedQuery) || '资源'.includes(trimmedQuery)) return true
    return resources.some((r) => `${r.name} ${r.note} ${r.url}`.toLowerCase().includes(trimmedQuery))
  }, [isRoot, trimmedQuery, resources])

  const filteredFolders = useMemo(() => {
    if (!trimmedQuery) return folders
    return folders.filter((f) => f.name.toLowerCase().includes(trimmedQuery))
  }, [folders, trimmedQuery])

  const filteredFiles = useMemo(() => {
    if (!trimmedQuery) return files
    return files.filter((f) => f.name.toLowerCase().includes(trimmedQuery))
  }, [files, trimmedQuery])

  const renderColorPicker = (colorKey: string, defaultHex: string) => {
    if (colorPickerKey !== colorKey) return null
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-0 top-8 z-30 w-48 rounded-2xl border border-navy-200/90 bg-white/95 p-2.5 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#1e2028]/95"
      >
        <div className="grid grid-cols-5 gap-2">
          {FOLDER_COLOR_PRESETS.map((c) => (
            <button
              key={c.hex}
              type="button"
              title={c.name}
              onClick={() => {
                setFolderColor(colorKey, c.hex)
                setColorPickerKey(null)
              }}
              style={{ backgroundColor: c.hex }}
              className="h-6 w-6 rounded-full border-2 border-white/20 transition-transform hover:scale-110"
            />
          ))}
        </div>
        <div className="mt-2.5 flex items-center justify-between border-t border-navy-100 pt-2 text-[11px] dark:border-white/10">
          <label className="flex cursor-pointer items-center gap-1.5 text-navy-500 dark:text-ink-300">
            <span>自定义</span>
            <input
              type="color"
              value={folderColors[colorKey] || defaultHex}
              onChange={(e) => setFolderColor(colorKey, e.target.value)}
              className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setFolderColor(colorKey, null)
              setColorPickerKey(null)
            }}
            className="text-navy-400 hover:text-navy-700 dark:text-ink-400 dark:hover:text-ink-100"
          >
            恢复默认
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={isRoot ? '资料' : crumbs[crumbs.length - 1]}
        description={
          desktop
            ? `Obsidian 知识库目录：F:\\Obsidian\\liushuo${relPath ? `\\${relPath.replace(/\//g, '\\')}` : ''} · 点击文件在 Obsidian 中打开，或点 ✨ 交由 AI 调用`
            : '当前为网页/手机端：可管理「网站」收藏，本地 Obsidian 目录请在桌面端 Mind 中浏览与调用。'
        }
        actions={
          <>
            {!isRoot ? (
              <Button
                onClick={() => {
                  setColorPickerKey(null)
                  setRelPath(crumbs.slice(0, -1).join('/'))
                  setQuery('')
                }}
              >
                <ArrowLeft size={14} />
                上一级
              </Button>
            ) : null}
            {desktop ? (
              <>
                <Button
                  onClick={() => void loadDir(relPath)}
                  title="刷新 Obsidian 文件目录"
                >
                  <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                  刷新
                </Button>
                <Button
                  onClick={() => void window.mindDesktop?.canvas?.openDir(relPath)}
                  title="在文件资源管理器中打开当前目录"
                >
                  <FolderOpen size={14} />
                  打开本地目录
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void window.mindDesktop?.obsidian?.open({ vaultName: 'liushuo' })}
                >
                  <BookOpen size={14} />
                  打开 Obsidian
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <TextInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isRoot ? '搜索 Obsidian 文件夹、文件或网站...' : '搜索当前目录中的文件夹或文件...'}
            className="pl-8"
          />
        </div>

        {!isRoot ? (
          <div className="flex flex-wrap items-center gap-1 text-[12px] text-navy-400 dark:text-ink-400">
            <button
              type="button"
              onClick={() => {
                setRelPath('')
                setQuery('')
              }}
              className="hover:text-accent-400 hover:underline"
            >
              Obsidian 根目录
            </button>
            {crumbs.map((c, idx) => (
              <span key={idx} className="inline-flex items-center gap-1">
                <span>/</span>
                <button
                  type="button"
                  onClick={() => {
                    setRelPath(crumbs.slice(0, idx + 1).join('/'))
                    setQuery('')
                  }}
                  className="hover:text-accent-400 hover:underline"
                >
                  {c}
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {!showWebsitesCard && filteredFolders.length === 0 && filteredFiles.length === 0 ? (
        <div className="card p-10">
          <EmptyState
            icon={<BookOpen size={28} />}
            title={desktop ? '当前目录为空' : 'Obsidian 目录仅在桌面端可见'}
            description={
              desktop
                ? '直接在 Obsidian（F:\\Obsidian\\liushuo）中整理你的笔记与各类资料，这里会实时同步显示。'
                : '在桌面端打开 Mind 可直接浏览 F:\\Obsidian\\liushuo 下的全部文件并交由 AI 调用。'
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {/* 内置「网站」文件夹卡片（仅根目录展示，保留原网站资源页） */}
          {showWebsitesCard ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setColorPickerKey(null)
                setInWebsites(true)
                setQuery('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setInWebsites(true)
                  setQuery('')
                }
              }}
              className="card group relative flex min-h-[168px] cursor-pointer flex-col justify-between border border-navy-200/80 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div
                    style={getFolderIconStyle(folderColors[WEBSITES_VIEW_KEY])}
                    className="flex h-11 w-11 items-center justify-center rounded-2xl transition-colors"
                  >
                    <Globe size={22} />
                  </div>
                  <div className="relative flex items-center gap-1">
                    <Badge className="border-navy-100 bg-white/80 text-navy-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-300">
                      {resources.length} 个
                    </Badge>
                    <IconButton
                      title="自定义文件夹颜色"
                      className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation()
                        setColorPickerKey((cur) => (cur === WEBSITES_VIEW_KEY ? null : WEBSITES_VIEW_KEY))
                      }}
                    >
                      <Palette size={13} />
                    </IconButton>
                    {renderColorPicker(WEBSITES_VIEW_KEY, '#38bdf8')}
                  </div>
                </div>

                <div className="mt-4">
                  <h3 className="truncate text-[16px] font-bold text-navy-900 dark:text-ink-50">网站</h3>
                  <div className="mt-1.5 space-y-1">
                    {resources.slice(0, 2).map((item) => (
                      <p key={item.id} className="truncate text-[12px] text-navy-400 dark:text-ink-400">
                        · {item.name}
                      </p>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-navy-100/80 pt-2.5 text-[11px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                <span>常用科研与工具网站</span>
                <span className="font-medium group-hover:text-accent-500">点击进入 →</span>
              </div>
            </div>
          ) : null}

          {/* Obsidian 真实文件夹 */}
          {filteredFolders.map((dir) => {
            const colorKey = `obs:${dir.relPath}`
            return (
              <div
                key={dir.relPath}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setColorPickerKey(null)
                  setRelPath(dir.relPath)
                  setQuery('')
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setRelPath(dir.relPath)
                    setQuery('')
                  }
                }}
                className="card group relative flex min-h-[168px] cursor-pointer flex-col justify-between border border-navy-200/80 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div
                      style={getFolderIconStyle(folderColors[colorKey])}
                      className="flex h-11 w-11 items-center justify-center rounded-2xl transition-colors"
                    >
                      <Folder size={22} />
                    </div>
                    <div className="relative flex items-center gap-1">
                      <Badge className="border-navy-100 bg-white/80 text-navy-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-300">
                        {dir.itemCount} 项
                      </Badge>
                      <IconButton
                        title="自定义文件夹颜色"
                        className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={(e) => {
                          e.stopPropagation()
                          setColorPickerKey((cur) => (cur === colorKey ? null : colorKey))
                        }}
                      >
                        <Palette size={13} />
                      </IconButton>
                      {renderColorPicker(colorKey, '#a78bfa')}
                    </div>
                  </div>

                  <div className="mt-4">
                    <h3 className="truncate text-[16px] font-bold text-navy-900 dark:text-ink-50">{dir.name}</h3>
                    <p className="mt-1.5 truncate text-[12px] text-navy-400 dark:text-ink-400">
                      Obsidian 目录 · {dir.itemCount} 个项目
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-navy-100/80 pt-2.5 text-[11px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                  <span className="truncate">F:\Obsidian\liushuo\{dir.relPath.replace(/\//g, '\\')}</span>
                  <span className="shrink-0 font-medium group-hover:text-accent-500">进入 →</span>
                </div>
              </div>
            )
          })}

          {/* Obsidian 真实文件 */}
          {filteredFiles.map((file) => {
            const vis = getFileVisual(file.ext)
            const FileIcon = vis.icon
            const opensInObsidian = OBSIDIAN_NATIVE_EXTS.has(file.ext.toLowerCase())
            return (
              <div
                key={file.path}
                role="button"
                tabIndex={0}
                onClick={() => openFileItem(file)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    openFileItem(file)
                  }
                }}
                className="card group flex min-h-[168px] cursor-pointer flex-col justify-between border border-navy-200/80 p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${vis.colorClass}`}
                    >
                      <FileIcon size={11} />
                      {vis.label}
                    </span>
                    <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      <IconButton
                        title="送入 Mind AI 资料库进行有据问答"
                        className="h-6 w-6 text-accent-400 hover:bg-accent-500/15"
                        onClick={(e) => {
                          e.stopPropagation()
                          void sendFileToAINotebook(file)
                        }}
                      >
                        <Sparkles size={12} />
                      </IconButton>
                      <IconButton
                        title="在 Obsidian 中打开"
                        className="h-6 w-6"
                        onClick={(e) => {
                          e.stopPropagation()
                          openFileItem(file, true)
                        }}
                      >
                        <BookOpen size={12} />
                      </IconButton>
                      <IconButton
                        title="在文件夹中定位"
                        className="h-6 w-6"
                        onClick={(e) => {
                          e.stopPropagation()
                          void window.mindDesktop?.canvas?.revealFile(file.path)
                        }}
                      >
                        <FolderOpen size={12} />
                      </IconButton>
                    </div>
                  </div>

                  {file.thumbnailDataUrl ? (
                    <div className="mt-2.5 overflow-hidden rounded-xl border border-white/10 bg-black/20">
                      <img src={file.thumbnailDataUrl} alt={file.name} className="h-20 w-full object-cover" />
                    </div>
                  ) : null}

                  <h3
                    title={file.name}
                    className="mt-2.5 line-clamp-2 break-all text-[14px] font-bold text-navy-900 dark:text-ink-50"
                  >
                    {file.name}
                  </h3>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-navy-100/80 pt-2.5 text-[11px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                  <span>{formatFileSize(file.size)}</span>
                  <span className="inline-flex items-center gap-1 group-hover:text-accent-500">
                    <ExternalLink size={11} />
                    {opensInObsidian ? 'Obsidian 打开' : '默认程序打开'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
