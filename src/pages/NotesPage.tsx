import {
  ArrowLeft,
  BookOpen,
  Check,
  Code2,
  Database,
  ExternalLink,
  File,
  FileArchive,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  Palette,
  Paperclip,
  Pencil,
  Presentation,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Note, Notebook } from '../types'
import { useWorkspaceStore } from '../store/workspace'
import { toast } from '../store/ui'
import { relativeDayLabel, toLocalDate } from '../lib/date'
import { summarizeCanvasNote } from '../lib/canvasNote'
import { importFileAsCanvas } from '../lib/canvasFileSync'
import {
  isDesktopHost,
  type LocalResourceFileItem,
  type ObsidianBrowseFolderItem,
} from '../lib/desktopBridge'
import { useNotebookLMStore } from '../lib/notebookLM'
import { uid } from '../lib/utils'
import { PageHeader } from '../components/layout/PageHeader'
import { UniversalCanvasEditor } from '../components/notes/UniversalCanvasEditor'
import { ConfirmDialog } from '../components/ui/Modal'
import { Badge, Button, EmptyState, IconButton } from '../components/ui'
import { TextInput } from '../components/ui/form'
import { ResourcesPage } from './ResourcesPage'

const WEBSITES_FOLDER_ID = '__websites__'
const OBSIDIAN_FOLDER_ID = '__obsidian__'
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
  if (e === '.doc' || e === '.docx') {
    return { label: 'WORD', colorClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30', icon: FileText }
  }
  if (e === '.xls' || e === '.xlsx' || e === '.csv') {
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
  if (e === '.md' || e === '.txt') {
    return {
      label: e === '.md' ? 'MD' : 'TXT',
      colorClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
      icon: FileText,
    }
  }
  return {
    label: (e.replace(/^\./, '') || 'FILE').toUpperCase(),
    colorClass: 'bg-white/10 text-ink-300 border-white/15',
    icon: File,
  }
}

/**
 * 统一「资料」中心（整合原「画布」与「网站资源」+ 电脑文件资源管理器体验）：
 * 1. 文件夹总览：内置「网站」文件夹 + 全部自定义资料文件夹（同步至 E:\software\Mind\资源）
 * 2. 点击「网站」文件夹：直接进入完整的网站资源页
 * 3. 点击普通文件夹：同时管理无限画布与 Word/Excel/PPT/PDF/TXT/图片等各类文件，支持点击导入与直接拖入
 * 4. 点击任意画布：进入无限画布编辑器；点击本地文件：调用系统默认程序打开
 */
export function NotesPage({ initialFolder }: { initialFolder?: 'websites' } = {}) {
  const notebooks = useWorkspaceStore((s) => s.notebooks)
  const notes = useWorkspaceStore((s) => s.notes)
  const resources = useWorkspaceStore((s) => s.resources)
  const noteBodiesHydrated = useWorkspaceStore((s) => s.noteBodiesHydrated)
  const createNotebook = useWorkspaceStore((s) => s.createNotebook)
  const renameNotebook = useWorkspaceStore((s) => s.renameNotebook)
  const deleteNotebook = useWorkspaceStore((s) => s.deleteNotebook)
  const createNote = useWorkspaceStore((s) => s.createNote)
  const updateNote = useWorkspaceStore((s) => s.updateNote)
  const setNoteContent = useWorkspaceStore((s) => s.setNoteContent)
  const deleteNote = useWorkspaceStore((s) => s.deleteNote)

  const [activeFolderId, setActiveFolderId] = useState<string | null>(
    initialFolder === 'websites' ? WEBSITES_FOLDER_ID : null,
  )
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [savedAt, setSavedAt] = useState<string | null>(null)

  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [folderColors, setFolderColors] = useState<Record<string, string>>(() => loadFolderColors())
  const [colorPickerFolderId, setColorPickerFolderId] = useState<string | null>(null)
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<Notebook | null>(null)
  const [pendingDeleteNote, setPendingDeleteNote] = useState<Note | null>(null)
  const [pendingDeleteLocalFile, setPendingDeleteLocalFile] = useState<LocalResourceFileItem | null>(null)

  const [localFiles, setLocalFiles] = useState<LocalResourceFileItem[]>([])
  const [folderFileCounts, setFolderFileCounts] = useState<Record<string, number>>({})
  const [obsidianRelPath, setObsidianRelPath] = useState('')
  const [obsidianFolders, setObsidianFolders] = useState<ObsidianBrowseFolderItem[]>([])
  const [obsidianFiles, setObsidianFiles] = useState<LocalResourceFileItem[]>([])
  const [obsidianRootCount, setObsidianRootCount] = useState(0)
  const [dragOverFolder, setDragOverFolder] = useState(false)
  const dragDepthRef = useRef(0)
  const importInputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  const desktop = isDesktopHost()

  const activeFolder = useMemo(
    () =>
      activeFolderId && activeFolderId !== WEBSITES_FOLDER_ID && activeFolderId !== OBSIDIAN_FOLDER_ID
        ? notebooks.find((nb) => nb.id === activeFolderId) ?? null
        : null,
    [notebooks, activeFolderId],
  )
  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId],
  )

  const refreshActiveFolderFiles = useCallback(
    async (folderName: string) => {
      if (!desktop || !window.mindDesktop?.canvas?.listFiles) {
        setLocalFiles([])
        return
      }
      const res = await window.mindDesktop.canvas.listFiles(folderName)
      if (res.ok) {
        setLocalFiles(res.files)
        setFolderFileCounts((prev) => ({ ...prev, [folderName]: res.files.length }))
      }
    },
    [desktop],
  )

  // 进入普通文件夹时扫描 E:\software\Mind\资源\<文件夹名>\ 中的全部非画布文件
  useEffect(() => {
    if (!activeFolder) {
      setLocalFiles([])
      return
    }
    void refreshActiveFolderFiles(activeFolder.name)
  }, [activeFolder, refreshActiveFolderFiles])

  // 在文件夹总览页预统计各文件夹下的本地文件数量 & Obsidian 根目录项数
  useEffect(() => {
    if (activeFolderId !== null || !desktop || !window.mindDesktop?.canvas?.listFiles) return
    let cancelled = false
    void (async () => {
      const counts: Record<string, number> = {}
      for (const nb of notebooks) {
        const res = await window.mindDesktop!.canvas!.listFiles(nb.name)
        if (cancelled) return
        if (res.ok) counts[nb.name] = res.files.length
      }
      if (!cancelled) setFolderFileCounts(counts)
      if (window.mindDesktop?.obsidian?.browseDir) {
        const obsRes = await window.mindDesktop.obsidian.browseDir('')
        if (!cancelled && obsRes.ok) {
          setObsidianRootCount(obsRes.folders.length + obsRes.files.length)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeFolderId, notebooks, desktop])

  // 浏览 Obsidian 超级知识库目录
  const refreshObsidianDir = useCallback(
    async (rel: string) => {
      if (!desktop || !window.mindDesktop?.obsidian?.browseDir) return
      const res = await window.mindDesktop.obsidian.browseDir(rel)
      if (res.ok) {
        setObsidianRelPath(res.currentRel)
        setObsidianFolders(res.folders)
        setObsidianFiles(res.files)
      } else if (res.error) {
        toast(res.error, 'warning')
      }
    },
    [desktop],
  )

  useEffect(() => {
    if (activeFolderId !== OBSIDIAN_FOLDER_ID) return
    void refreshObsidianDir(obsidianRelPath)
  }, [activeFolderId, obsidianRelPath, refreshObsidianDir])

  const sendFileToAINotebook = async (file: LocalResourceFileItem) => {
    if (!desktop || !window.mindDesktop?.notebook?.parseFilePaths) return
    const res = await window.mindDesktop.notebook.parseFilePaths([file.path])
    if (!res.ok || res.files.length === 0 || (res.files[0].pages.length === 0 && !res.files[0].imageDataUrl)) {
      toast(`暂无法解析「${file.name}」为文本或图片资料`, 'warning')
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
    navigate('/ai')
  }

  const handleSaveCanvas = useCallback(
    (noteId: string, serialized: string) => {
      const ok = setNoteContent(noteId, serialized)
      if (ok) setSavedAt(new Date().toISOString())
    },
    [setNoteContent],
  )

  const handleCreateFolder = () => {
    const id = createNotebook(`新文件夹 ${notebooks.length + 1}`)
    setRenamingFolderId(id)
    setRenameDraft(`新文件夹 ${notebooks.length + 1}`)
  }

  const handleCreateCanvasNote = (folderId: string) => {
    const id = createNote(folderId, '未命名画布')
    setActiveFolderId(folderId)
    setActiveNoteId(id)
  }

  const setFolderColor = (folderId: string, hex: string | null) => {
    setFolderColors((prev) => {
      const next = { ...prev }
      if (hex) next[folderId] = hex
      else delete next[folderId]
      try {
        localStorage.setItem(FOLDER_COLORS_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const commitRenameFolder = () => {
    if (renamingFolderId && renameDraft.trim()) {
      renameNotebook(renamingFolderId, renameDraft.trim())
    }
    setRenamingFolderId(null)
  }

  // 桌面端统一导入（画布 .canvas 进无限画布，Word/Excel/PPT/PDF/TXT/图片/任意文件原样存入 E:\software\Mind\资源\<文件夹>\）
  const handleDesktopImport = async (folder: Notebook, droppedPaths?: string[]) => {
    if (!desktop || !window.mindDesktop?.canvas?.importFiles) {
      importInputRef.current?.click()
      return
    }
    const res = await window.mindDesktop.canvas.importFiles({
      folderName: folder.name,
      filePaths: droppedPaths,
    })
    if (res.canceled) return
    if (!res.ok) {
      toast(res.error || '导入文件失败', 'danger')
      return
    }
    let importedCanvases = 0
    for (const cf of res.canvasFiles) {
      try {
        const fakeFile = new window.File([cf.content], cf.name, { type: 'application/json' })
        const item = await importFileAsCanvas(fakeFile)
        createNote(folder.id, item.title, item.contentHtml)
        importedCanvases += 1
      } catch {
        toast(`导入画布「${cf.name}」失败`, 'danger')
      }
    }
    const copiedCount = res.copiedFiles.length
    if (copiedCount > 0) {
      await refreshActiveFolderFiles(folder.name)
    }
    const total = importedCanvases + copiedCount
    if (total > 0) {
      toast(
        `已导入 ${total} 个文件${copiedCount > 0 ? '（已存入 F:\\Obsidian\\liushuo\\资源）' : ''}`,
        'success',
      )
    }
  }

  // 网页/手机端降级导入（支持画布 / 文本 / 图片）
  const handleWebImportFiles = async (folderId: string, files: FileList | null) => {
    if (!files || files.length === 0) return
    const list = Array.from(files)
    let importedCount = 0
    let lastImportedId: string | null = null
    for (const file of list) {
      try {
        const item = await importFileAsCanvas(file)
        lastImportedId = createNote(folderId, item.title, item.contentHtml)
        importedCount += 1
      } catch {
        toast(`导入「${file.name}」失败`, 'danger')
      }
    }
    if (importedCount === 1 && lastImportedId) {
      toast('已导入 1 个画布', 'success')
      setActiveFolderId(folderId)
      setActiveNoteId(lastImportedId)
    } else if (importedCount > 1) {
      toast(`已成功导入 ${importedCount} 个画布`, 'success')
    }
  }

  const handleDropFilesIntoFolder = async (folder: Notebook, e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    setDragOverFolder(false)

    const droppedFiles = Array.from(e.dataTransfer.files || [])
    if (droppedFiles.length === 0) return

    if (desktop && window.mindDesktop?.notebook?.getPathForFile) {
      const paths = droppedFiles
        .map((f) => window.mindDesktop!.notebook!.getPathForFile(f))
        .filter((p) => Boolean(p))
      if (paths.length > 0) {
        await handleDesktopImport(folder, paths)
        return
      }
    }
    await handleWebImportFiles(folder.id, e.dataTransfer.files)
  }

  const trimmedQuery = query.trim().toLowerCase()

  const showWebsitesFolder = useMemo(() => {
    if (!trimmedQuery) return true
    if ('网站'.includes(trimmedQuery) || '资源'.includes(trimmedQuery)) return true
    return resources.some((r) => `${r.name} ${r.note} ${r.url}`.toLowerCase().includes(trimmedQuery))
  }, [trimmedQuery, resources])

  const filteredFolders = useMemo(() => {
    const sorted = [...notebooks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    if (!trimmedQuery) return sorted
    return sorted.filter((nb) => {
      if (nb.name.toLowerCase().includes(trimmedQuery)) return true
      return notes.some((n) => n.notebookId === nb.id && n.title.toLowerCase().includes(trimmedQuery))
    })
  }, [notebooks, notes, trimmedQuery])

  const folderNotes = useMemo(() => {
    if (!activeFolder) return []
    return notes
      .filter((n) => n.notebookId === activeFolder.id)
      .filter((n) => !trimmedQuery || n.title.toLowerCase().includes(trimmedQuery))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [notes, activeFolder, trimmedQuery])

  const filteredLocalFiles = useMemo(() => {
    if (!trimmedQuery) return localFiles
    return localFiles.filter((f) => f.name.toLowerCase().includes(trimmedQuery))
  }, [localFiles, trimmedQuery])

  // 第三层：无限画布编辑器
  if (activeNote && noteBodiesHydrated) {
    const folder = notebooks.find((nb) => nb.id === activeNote.notebookId)
    return (
      <>
        <UniversalCanvasEditor
          note={activeNote}
          folderName={folder?.name ?? '未分类'}
          savedAt={savedAt}
          onBack={() => setActiveNoteId(null)}
          onChangeTitle={(title) => updateNote(activeNote.id, { title })}
          onSave={handleSaveCanvas}
          onDeleteNote={() => setPendingDeleteNote(activeNote)}
        />

        <ConfirmDialog
          open={Boolean(pendingDeleteNote)}
          title="删除画布"
          description={`确认删除「${pendingDeleteNote?.title ?? ''}」？删除后可在侧边栏点「撤销」找回。`}
          confirmText="确认删除"
          danger
          onCancel={() => setPendingDeleteNote(null)}
          onConfirm={() => {
            if (pendingDeleteNote) {
              deleteNote(pendingDeleteNote.id)
              setActiveNoteId(null)
            }
            setPendingDeleteNote(null)
          }}
        />
      </>
    )
  }

  // 第二层 A：内置「网站」文件夹（完整保持原网站资源页面）
  if (activeFolderId === WEBSITES_FOLDER_ID) {
    return (
      <ResourcesPage
        onBack={() => {
          setActiveFolderId(null)
          setQuery('')
        }}
      />
    )
  }

  // 第二层 A2：直连 Obsidian 超级知识库浏览器（F:\Obsidian\liushuo）
  if (activeFolderId === OBSIDIAN_FOLDER_ID) {
    const crumbs = obsidianRelPath ? obsidianRelPath.split('/').filter(Boolean) : []
    const visibleObsFolders = trimmedQuery
      ? obsidianFolders.filter((f) => f.name.toLowerCase().includes(trimmedQuery))
      : obsidianFolders
    const visibleObsFiles = trimmedQuery
      ? obsidianFiles.filter((f) => f.name.toLowerCase().includes(trimmedQuery))
      : obsidianFiles

    return (
      <>
        <PageHeader
          title={crumbs.length > 0 ? crumbs[crumbs.length - 1] : 'Obsidian 知识库'}
          description={`F:\\Obsidian\\liushuo${obsidianRelPath ? `\\${obsidianRelPath.replace(/\//g, '\\')}` : ''} · 点击 Markdown 在 Obsidian 中打开，其他文件默认程序打开，或一键送入 AI 资料库`}
          actions={
            <>
              <Button
                onClick={() => {
                  if (crumbs.length > 0) {
                    setObsidianRelPath(crumbs.slice(0, -1).join('/'))
                  } else {
                    setActiveFolderId(null)
                    setQuery('')
                  }
                }}
              >
                <ArrowLeft size={14} />
                {crumbs.length > 0 ? '上一级' : '返回文件夹'}
              </Button>
              {desktop ? (
                <Button
                  variant="primary"
                  onClick={() => void window.mindDesktop?.obsidian?.open({ vaultName: 'liushuo' })}
                >
                  <BookOpen size={14} />
                  打开 Obsidian
                </Button>
              ) : null}
            </>
          }
        />

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索当前 Obsidian 目录..."
              className="pl-8"
            />
          </div>
          {crumbs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1 text-[12px] text-navy-400 dark:text-ink-400">
              <button
                type="button"
                onClick={() => setObsidianRelPath('')}
                className="hover:text-accent-400 hover:underline"
              >
                Obsidian 根目录
              </button>
              {crumbs.map((c, idx) => (
                <span key={idx} className="inline-flex items-center gap-1">
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => setObsidianRelPath(crumbs.slice(0, idx + 1).join('/'))}
                    className="hover:text-accent-400 hover:underline"
                  >
                    {c}
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {visibleObsFolders.length === 0 && visibleObsFiles.length === 0 ? (
          <div className="card p-10">
            <EmptyState
              icon={<BookOpen size={28} />}
              title="当前目录为空"
              description="你可以直接在 Obsidian（F:\Obsidian\liushuo）中存放任意笔记与数据文件，Mind 会自动实时读取。"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleObsFolders.map((dir) => (
              <div
                key={dir.relPath}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setObsidianRelPath(dir.relPath)
                  setQuery('')
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setObsidianRelPath(dir.relPath)
                    setQuery('')
                  }
                }}
                className="card group flex min-h-[144px] cursor-pointer flex-col justify-between border border-navy-200/80 p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 dark:border-white/15"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                    <Folder size={20} />
                  </div>
                  <Badge className="border-navy-100 bg-white/80 text-navy-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-300">
                    {dir.itemCount} 项
                  </Badge>
                </div>
                <div className="mt-3">
                  <h3 className="truncate text-[15px] font-bold text-navy-900 dark:text-ink-50">{dir.name}</h3>
                  <p className="mt-1 text-[11px] text-navy-400 dark:text-ink-500">点击进入目录 →</p>
                </div>
              </div>
            ))}

            {visibleObsFiles.map((file) => {
              const vis = getFileVisual(file.ext)
              const FileIcon = vis.icon
              const isMd = file.ext.toLowerCase() === '.md'
              const relForObs = obsidianRelPath ? `${obsidianRelPath}/${file.name}` : file.name
              return (
                <div
                  key={file.path}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (isMd && window.mindDesktop?.obsidian?.open) {
                      void window.mindDesktop.obsidian.open({ vaultName: 'liushuo', file: relForObs })
                    } else {
                      void window.mindDesktop?.canvas?.openFile(file.path)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (isMd && window.mindDesktop?.obsidian?.open) {
                        void window.mindDesktop.obsidian.open({ vaultName: 'liushuo', file: relForObs })
                      } else {
                        void window.mindDesktop?.canvas?.openFile(file.path)
                      }
                    }
                  }}
                  className="card group flex min-h-[144px] cursor-pointer flex-col justify-between border border-navy-200/80 p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 dark:border-white/15"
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
                          title="送入 AI 资料库进行有据问答"
                          className="h-6 w-6 text-accent-400 hover:bg-accent-500/15"
                          onClick={(e) => {
                            e.stopPropagation()
                            void sendFileToAINotebook(file)
                          }}
                        >
                          <Sparkles size={12} />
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
                    <h3
                      title={file.name}
                      className="mt-2.5 line-clamp-2 break-all text-[13.5px] font-bold text-navy-900 dark:text-ink-50"
                    >
                      {file.name}
                    </h3>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-navy-100/80 pt-2 text-[11px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                    <span>{formatFileSize(file.size)}</span>
                    <span className="inline-flex items-center gap-1 group-hover:text-accent-500">
                      <ExternalLink size={11} />
                      {isMd ? 'Obsidian 打开' : '打开'}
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

  // 第二层 B：普通资料文件夹（画布 + Word / Excel / PPT / PDF / TXT / 图片 / 任意文件）
  if (activeFolder) {
    const totalCount = folderNotes.length + filteredLocalFiles.length
    return (
      <div
        onDragEnter={(e) => {
          e.preventDefault()
          dragDepthRef.current += 1
          setDragOverFolder(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          if (!dragOverFolder) setDragOverFolder(true)
        }}
        onDragLeave={(e) => {
          e.preventDefault()
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
          if (dragDepthRef.current === 0) setDragOverFolder(false)
        }}
        onDrop={(e) => void handleDropFilesIntoFolder(activeFolder, e)}
        className="relative min-h-[calc(100vh-8rem)]"
      >
        {dragOverFolder ? (
          <div
            style={{
              borderColor: 'var(--accent-strong)',
              backgroundColor: 'var(--accent-soft)',
            }}
            className="pointer-events-none fixed inset-6 z-40 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed backdrop-blur-md"
          >
            <Upload size={34} style={{ color: 'var(--accent-strong)' }} />
            <p className="mt-3 text-[16px] font-bold text-navy-900 dark:text-ink-50">
              松开即可导入到「{activeFolder.name}」
            </p>
            <p className="mt-1 text-[12.5px] text-navy-600 dark:text-ink-300">
              支持画布、Word、Excel、PPT、PDF、TXT、图片等任意格式文件
            </p>
          </div>
        ) : null}

        <PageHeader
          title={activeFolder.name}
          description={`共 ${folderNotes.length} 个画布、${filteredLocalFiles.length} 个文件 · 支持拖入 Word / Excel / PPT / PDF / TXT / 图片等任意文件`}
          actions={
            <>
              <Button
                onClick={() => {
                  setActiveFolderId(null)
                  setQuery('')
                }}
              >
                <ArrowLeft size={14} />
                返回文件夹
              </Button>
              {desktop ? (
                <Button
                  title="在资源管理器中打开 F:\Obsidian\liushuo\资源 对应目录"
                  onClick={() => void window.mindDesktop?.canvas?.openDir(activeFolder.name)}
                >
                  <FolderOpen size={14} />
                  打开目录
                </Button>
              ) : null}
              <Button
                onClick={() => void handleDesktopImport(activeFolder)}
                title="导入画布、Word、Excel、PPT、PDF、TXT、图片等任意文件"
              >
                <Upload size={14} />
                导入
              </Button>
              <input
                ref={importInputRef}
                type="file"
                multiple
                accept=".canvas,.json,.md,.txt,image/*"
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files
                  void handleWebImportFiles(activeFolder.id, files).finally(() => {
                    e.target.value = ''
                  })
                }}
              />
              <Button variant="primary" onClick={() => handleCreateCanvasNote(activeFolder.id)}>
                <FilePlus2 size={14} />
                新建画布
              </Button>
            </>
          }
        />

        <div className="mb-4 max-w-sm">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索当前文件夹内的画布或文件..."
              className="pl-8"
            />
          </div>
        </div>

        {totalCount === 0 ? (
          <div className="card p-10">
            <EmptyState
              icon={<Layers size={28} />}
              title="这个文件夹还是空的"
              description="点击「新建画布」开始自由排版，或点击「导入」/ 直接把电脑里的 Word、Excel、PPT、PDF、TXT、图片拖到这里。"
              action={
                <div className="flex items-center gap-2">
                  <Button onClick={() => void handleDesktopImport(activeFolder)}>
                    <Upload size={14} />
                    导入文件
                  </Button>
                  <Button variant="primary" onClick={() => handleCreateCanvasNote(activeFolder.id)}>
                    <FilePlus2 size={14} />
                    新建画布
                  </Button>
                </div>
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {/* 无限画布卡片 */}
            {folderNotes.map((note) => {
              const summary = summarizeCanvasNote(note.contentHtml)
              return (
                <div
                  key={note.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveNoteId(note.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setActiveNoteId(note.id)
                    }
                  }}
                  className="card group flex min-h-[168px] cursor-pointer flex-col justify-between border border-navy-200/80 p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
                          className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                        >
                          画布
                        </span>
                        <h3 className="line-clamp-1 text-[14.5px] font-bold text-navy-900 dark:text-ink-50">
                          {note.title || '未命名画布'}
                        </h3>
                      </div>
                      <IconButton
                        title="删除画布"
                        className="h-6 w-6 shrink-0 opacity-0 transition-opacity hover:bg-danger-50 hover:text-danger-500 group-hover:opacity-100 dark:hover:bg-danger-900/30"
                        onClick={(e) => {
                          e.stopPropagation()
                          setPendingDeleteNote(note)
                        }}
                      >
                        <Trash2 size={12} />
                      </IconButton>
                    </div>

                    <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-navy-400 dark:text-ink-400">
                      {summary.previewText || '空白无限画布，点击进入自由排版'}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-navy-100/80 pt-2.5 dark:border-white/10">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-navy-400 dark:text-ink-400">
                      {summary.counts.text > 0 ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Type size={11} /> {summary.counts.text}
                        </span>
                      ) : null}
                      {summary.counts.image > 0 ? (
                        <span className="inline-flex items-center gap-0.5">
                          <ImageIcon size={11} /> {summary.counts.image}
                        </span>
                      ) : null}
                      {summary.counts.mindmap > 0 ? (
                        <span className="inline-flex items-center gap-0.5">
                          <GitBranch size={11} /> {summary.counts.mindmap}
                        </span>
                      ) : null}
                      {summary.counts.table > 0 ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Table2 size={11} /> {summary.counts.table}
                        </span>
                      ) : null}
                      {summary.counts.file > 0 ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Paperclip size={11} /> {summary.counts.file}
                        </span>
                      ) : null}
                      {summary.blockCount === 0 ? <span>空白画布</span> : null}
                    </div>
                    <span className="text-[11px] text-navy-400 dark:text-ink-500">
                      {relativeDayLabel(toLocalDate(note.updatedAt))}
                    </span>
                  </div>
                </div>
              )
            })}

            {/* 本地文件卡片（Word / Excel / PPT / PDF / TXT / 图片 / 任意文件） */}
            {filteredLocalFiles.map((file) => {
              const vis = getFileVisual(file.ext)
              const FileIcon = vis.icon
              return (
                <div
                  key={file.path}
                  role="button"
                  tabIndex={0}
                  onClick={() => void window.mindDesktop?.canvas?.openFile(file.path)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      void window.mindDesktop?.canvas?.openFile(file.path)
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
                          title="在文件夹中定位"
                          className="h-6 w-6"
                          onClick={(e) => {
                            e.stopPropagation()
                            void window.mindDesktop?.canvas?.revealFile(file.path)
                          }}
                        >
                          <FolderOpen size={12} />
                        </IconButton>
                        <IconButton
                          title="删除文件"
                          className="h-6 w-6 hover:bg-danger-50 hover:text-danger-500 dark:hover:bg-danger-900/30"
                          onClick={(e) => {
                            e.stopPropagation()
                            setPendingDeleteLocalFile(file)
                          }}
                        >
                          <Trash2 size={12} />
                        </IconButton>
                      </div>
                    </div>

                    {file.thumbnailDataUrl ? (
                      <div className="mt-2.5 overflow-hidden rounded-xl border border-white/10 bg-black/20">
                        <img
                          src={file.thumbnailDataUrl}
                          alt={file.name}
                          className="h-20 w-full object-cover"
                        />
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
                      打开
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <ConfirmDialog
          open={Boolean(pendingDeleteNote)}
          title="删除画布"
          description={`确认删除「${pendingDeleteNote?.title ?? ''}」？删除后可在侧边栏点「撤销」找回。`}
          confirmText="确认删除"
          danger
          onCancel={() => setPendingDeleteNote(null)}
          onConfirm={() => {
            if (pendingDeleteNote) deleteNote(pendingDeleteNote.id)
            setPendingDeleteNote(null)
          }}
        />

        <ConfirmDialog
          open={Boolean(pendingDeleteLocalFile)}
          title="删除本地文件"
          description={`确认从 F:\\Obsidian\\liushuo\\资源 中永久删除「${pendingDeleteLocalFile?.name ?? ''}」？`}
          confirmText="确认删除"
          danger
          onCancel={() => setPendingDeleteLocalFile(null)}
          onConfirm={async () => {
            if (pendingDeleteLocalFile && window.mindDesktop?.canvas?.deleteLocalFile) {
              const res = await window.mindDesktop.canvas.deleteLocalFile(pendingDeleteLocalFile.path)
              if (res.ok) {
                toast('文件已删除', 'warning')
                await refreshActiveFolderFiles(activeFolder.name)
              } else {
                toast(res.error || '删除失败', 'danger')
              }
            }
            setPendingDeleteLocalFile(null)
          }}
        />
      </div>
    )
  }

  // 第一层：资料文件夹总览（内置「网站」文件夹 + 全部自定义资料文件夹）
  return (
    <>
      <PageHeader
        title="资料"
        description="直连 Obsidian 超级知识库（F:\Obsidian\liushuo）· Mind 画布与资源统一存放在 Obsidian\资源 中，可直接调用全部资料。"
        actions={
          <>
            {desktop ? (
              <>
                <Button
                  onClick={() => void window.mindDesktop?.obsidian?.open({ vaultName: 'liushuo' })}
                  title="直接打开 Obsidian 超级知识库"
                >
                  <BookOpen size={14} />
                  打开 Obsidian
                </Button>
                <Button
                  onClick={() => void window.mindDesktop?.canvas?.openDir()}
                  title="在文件资源管理器中打开 F:\Obsidian\liushuo\资源"
                >
                  <FolderOpen size={14} />
                  打开本地目录
                </Button>
              </>
            ) : null}
            <Button variant="primary" onClick={handleCreateFolder}>
              <FolderPlus size={14} />
              新建文件夹
            </Button>
          </>
        }
      />

      <div className="mb-5 max-w-sm">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <TextInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索文件夹、画布或网站..."
            className="pl-8"
          />
        </div>
      </div>

      {!showWebsitesFolder && filteredFolders.length === 0 ? (
        <div className="card p-10">
          <EmptyState
            icon={<Folder size={30} />}
            title="未找到匹配的文件夹"
            description="换个关键词，或点击「新建文件夹」建立你的资料分类。"
            action={
              <Button variant="primary" onClick={handleCreateFolder}>
                <FolderPlus size={14} />
                新建文件夹
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {/* 直连 Obsidian 超级知识库入口（F:\Obsidian\liushuo） */}
          {desktop && (!trimmedQuery || 'obsidian知识库超级库数据库'.includes(trimmedQuery)) ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setColorPickerFolderId(null)
                setObsidianRelPath('')
                setActiveFolderId(OBSIDIAN_FOLDER_ID)
                setQuery('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setObsidianRelPath('')
                  setActiveFolderId(OBSIDIAN_FOLDER_ID)
                  setQuery('')
                }
              }}
              className="card group relative flex min-h-[184px] cursor-pointer flex-col justify-between border border-navy-200/80 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div
                    style={getFolderIconStyle(folderColors[OBSIDIAN_FOLDER_ID] || '#a78bfa')}
                    className="flex h-11 w-11 items-center justify-center rounded-2xl transition-colors"
                  >
                    <BookOpen size={22} />
                  </div>
                  <div className="relative flex items-center gap-1">
                    <Badge className="border-navy-100 bg-white/80 text-navy-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-300">
                      {obsidianRootCount} 项
                    </Badge>
                    <IconButton
                      title="自定义文件夹颜色"
                      className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation()
                        setColorPickerFolderId((cur) => (cur === OBSIDIAN_FOLDER_ID ? null : OBSIDIAN_FOLDER_ID))
                      }}
                    >
                      <Palette size={13} />
                    </IconButton>
                    {colorPickerFolderId === OBSIDIAN_FOLDER_ID ? (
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
                                setFolderColor(OBSIDIAN_FOLDER_ID, c.hex)
                                setColorPickerFolderId(null)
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
                              value={folderColors[OBSIDIAN_FOLDER_ID] || '#a78bfa'}
                              onChange={(e) => setFolderColor(OBSIDIAN_FOLDER_ID, e.target.value)}
                              className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setFolderColor(OBSIDIAN_FOLDER_ID, null)
                              setColorPickerFolderId(null)
                            }}
                            className="text-navy-400 hover:text-navy-700 dark:text-ink-400 dark:hover:text-ink-100"
                          >
                            恢复默认
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4">
                  <h3 className="truncate text-[16px] font-bold text-navy-900 dark:text-ink-50">Obsidian 知识库</h3>
                  <div className="mt-2 space-y-1">
                    <p className="truncate text-[12px] text-navy-400 dark:text-ink-400">· F:\Obsidian\liushuo</p>
                    <p className="truncate text-[12px] text-navy-400 dark:text-ink-400">· 笔记、文献库与全格式文件</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-navy-100/80 pt-2.5 text-[11px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                <span>直连超级知识库</span>
                <span className="font-medium group-hover:text-accent-500">点击浏览 →</span>
              </div>
            </div>
          ) : null}

          {/* 内置「网站」文件夹（点开即原网站资源页面） */}
          {showWebsitesFolder ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setColorPickerFolderId(null)
                setActiveFolderId(WEBSITES_FOLDER_ID)
                setQuery('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setActiveFolderId(WEBSITES_FOLDER_ID)
                  setQuery('')
                }
              }}
              className="card group relative flex min-h-[184px] cursor-pointer flex-col justify-between border border-navy-200/80 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div
                    style={getFolderIconStyle(folderColors[WEBSITES_FOLDER_ID])}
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
                        setColorPickerFolderId((cur) => (cur === WEBSITES_FOLDER_ID ? null : WEBSITES_FOLDER_ID))
                      }}
                    >
                      <Palette size={13} />
                    </IconButton>

                    {colorPickerFolderId === WEBSITES_FOLDER_ID ? (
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
                                setFolderColor(WEBSITES_FOLDER_ID, c.hex)
                                setColorPickerFolderId(null)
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
                              value={folderColors[WEBSITES_FOLDER_ID] || '#38bdf8'}
                              onChange={(e) => setFolderColor(WEBSITES_FOLDER_ID, e.target.value)}
                              className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setFolderColor(WEBSITES_FOLDER_ID, null)
                              setColorPickerFolderId(null)
                            }}
                            className="text-navy-400 hover:text-navy-700 dark:text-ink-400 dark:hover:text-ink-100"
                          >
                            恢复默认
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4">
                  <h3 className="truncate text-[16px] font-bold text-navy-900 dark:text-ink-50">网站</h3>
                  <div className="mt-2 space-y-1">
                    {resources.slice(0, 2).map((item) => (
                      <p key={item.id} className="truncate text-[12px] text-navy-400 dark:text-ink-400">
                        · {item.name}
                      </p>
                    ))}
                    {resources.length === 0 ? (
                      <p className="text-[12px] text-navy-300 dark:text-ink-500">点击进入管理常用网站</p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-navy-100/80 pt-2.5 text-[11px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                <span>常用科研与工具网站</span>
                <span className="font-medium group-hover:text-accent-500">点击进入 →</span>
              </div>
            </div>
          ) : null}

          {/* 自定义资料文件夹 */}
          {filteredFolders.map((folder) => {
            const folderItems = notes
              .filter((n) => n.notebookId === folder.id)
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            const extraFileCount = folderFileCounts[folder.name] ?? 0
            const totalItemsCount = folderItems.length + extraFileCount
            const isRenaming = renamingFolderId === folder.id

            return (
              <div
                key={folder.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!isRenaming) {
                    setColorPickerFolderId(null)
                    setActiveFolderId(folder.id)
                    setQuery('')
                  }
                }}
                onKeyDown={(e) => {
                  if (!isRenaming && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault()
                    setActiveFolderId(folder.id)
                    setQuery('')
                  }
                }}
                className="card group relative flex min-h-[184px] cursor-pointer flex-col justify-between border border-navy-200/80 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div
                      style={getFolderIconStyle(folderColors[folder.id])}
                      className="flex h-11 w-11 items-center justify-center rounded-2xl transition-colors"
                    >
                      <Folder size={22} />
                    </div>
                    <div className="relative flex items-center gap-1">
                      <Badge className="border-navy-100 bg-white/80 text-navy-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-300">
                        {totalItemsCount} 项
                      </Badge>
                      <IconButton
                        title="自定义文件夹颜色"
                        className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={(e) => {
                          e.stopPropagation()
                          setColorPickerFolderId((cur) => (cur === folder.id ? null : folder.id))
                        }}
                      >
                        <Palette size={13} />
                      </IconButton>
                      <IconButton
                        title="重命名文件夹"
                        className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={(e) => {
                          e.stopPropagation()
                          setColorPickerFolderId(null)
                          setRenamingFolderId(folder.id)
                          setRenameDraft(folder.name)
                        }}
                      >
                        <Pencil size={12} />
                      </IconButton>
                      <IconButton
                        title="删除文件夹"
                        className="h-7 w-7 opacity-0 transition-opacity hover:bg-danger-50 hover:text-danger-500 group-hover:opacity-100 dark:hover:bg-danger-900/30"
                        onClick={(e) => {
                          e.stopPropagation()
                          setColorPickerFolderId(null)
                          setPendingDeleteFolder(folder)
                        }}
                      >
                        <Trash2 size={12} />
                      </IconButton>

                      {colorPickerFolderId === folder.id ? (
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
                                  setFolderColor(folder.id, c.hex)
                                  setColorPickerFolderId(null)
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
                                value={folderColors[folder.id] || '#a78bfa'}
                                onChange={(e) => setFolderColor(folder.id, e.target.value)}
                                className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setFolderColor(folder.id, null)
                                setColorPickerFolderId(null)
                              }}
                              className="text-navy-400 hover:text-navy-700 dark:text-ink-400 dark:hover:text-ink-100"
                            >
                              恢复默认
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4">
                    {isRenaming ? (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRenameFolder()
                            if (e.key === 'Escape') setRenamingFolderId(null)
                          }}
                          className="min-w-0 flex-1 rounded-lg border border-accent-400 bg-white px-2 py-1 text-[14px] font-bold text-navy-900 outline-none dark:bg-ink-900 dark:text-ink-50"
                        />
                        <IconButton title="保存" className="h-7 w-7" onClick={commitRenameFolder}>
                          <Check size={13} />
                        </IconButton>
                        <IconButton title="取消" className="h-7 w-7" onClick={() => setRenamingFolderId(null)}>
                          <X size={13} />
                        </IconButton>
                      </div>
                    ) : (
                      <h3 className="truncate text-[16px] font-bold text-navy-900 dark:text-ink-50">
                        {folder.name}
                      </h3>
                    )}

                    <div className="mt-2 space-y-1">
                      {folderItems.slice(0, 2).map((item) => (
                        <p key={item.id} className="truncate text-[12px] text-navy-400 dark:text-ink-400">
                          · {item.title || '未命名画布'}
                        </p>
                      ))}
                      {folderItems.length === 0 && extraFileCount === 0 ? (
                        <p className="text-[12px] text-navy-300 dark:text-ink-500">点击进入新建画布或导入文件</p>
                      ) : null}
                      {folderItems.length === 0 && extraFileCount > 0 ? (
                        <p className="text-[12px] text-navy-400 dark:text-ink-400">包含 {extraFileCount} 个本地文件</p>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-navy-100/80 pt-2.5 text-[11px] text-navy-400 dark:border-white/10 dark:text-ink-500">
                  <span>更新于 {relativeDayLabel(toLocalDate(folder.updatedAt))}</span>
                  <span className="font-medium group-hover:text-accent-500">点击进入 →</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteFolder)}
        title="删除文件夹"
        description={`确认删除「${pendingDeleteFolder?.name ?? ''}」及其中的全部画布与文件？删除后可在侧边栏点「撤销」找回画布。`}
        confirmText="确认删除"
        danger
        onCancel={() => setPendingDeleteFolder(null)}
        onConfirm={() => {
          if (pendingDeleteFolder) deleteNotebook(pendingDeleteFolder.id)
          setPendingDeleteFolder(null)
        }}
      />
    </>
  )
}
