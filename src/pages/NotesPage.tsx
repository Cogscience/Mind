import {
  ArrowLeft,
  Check,
  FilePlus2,
  Folder,
  FolderPlus,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Pencil,
  Search,
  Table2,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import type { Note, Notebook } from '../types'
import { useWorkspaceStore } from '../store/workspace'
import { toast } from '../store/ui'
import { relativeDayLabel, toLocalDate } from '../lib/date'
import { summarizeCanvasNote } from '../lib/canvasNote'
import { importFileAsCanvas } from '../lib/canvasFileSync'
import { PageHeader } from '../components/layout/PageHeader'
import { UniversalCanvasEditor } from '../components/notes/UniversalCanvasEditor'
import { ConfirmDialog } from '../components/ui/Modal'
import { Badge, Button, EmptyState, IconButton } from '../components/ui'
import { TextInput } from '../components/ui/form'

/**
 * 万能无限画布笔记页面（三层视图）：
 * 1. 文件夹总览：网格展示全部文件夹（原笔记本完全保留）
 * 2. 文件夹内笔记列表：点击文件夹进入，查看/新建画布笔记
 * 3. 无限自由画布编辑器：拖拽添加文本框/图片/思维导图/表格，Ctrl+滚轮无限制缩放
 */
export function NotesPage() {
  const notebooks = useWorkspaceStore((s) => s.notebooks)
  const notes = useWorkspaceStore((s) => s.notes)
  const noteBodiesHydrated = useWorkspaceStore((s) => s.noteBodiesHydrated)
  const createNotebook = useWorkspaceStore((s) => s.createNotebook)
  const renameNotebook = useWorkspaceStore((s) => s.renameNotebook)
  const deleteNotebook = useWorkspaceStore((s) => s.deleteNotebook)
  const createNote = useWorkspaceStore((s) => s.createNote)
  const updateNote = useWorkspaceStore((s) => s.updateNote)
  const setNoteContent = useWorkspaceStore((s) => s.setNoteContent)
  const deleteNote = useWorkspaceStore((s) => s.deleteNote)

  const [activeFolderId, setActiveFolderId] = useState<string | null>(null)
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [savedAt, setSavedAt] = useState<string | null>(null)

  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<Notebook | null>(null)
  const [pendingDeleteNote, setPendingDeleteNote] = useState<Note | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)

  const activeFolder = useMemo(
    () => notebooks.find((nb) => nb.id === activeFolderId) ?? null,
    [notebooks, activeFolderId],
  )
  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId],
  )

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

  const handleImportFiles = async (folderId: string, files: FileList | null) => {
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

  const commitRenameFolder = () => {
    if (renamingFolderId && renameDraft.trim()) {
      renameNotebook(renamingFolderId, renameDraft.trim())
    }
    setRenamingFolderId(null)
  }

  const trimmedQuery = query.trim().toLowerCase()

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

  // 第二层：文件夹内的笔记列表
  if (activeFolder) {
    return (
      <>
        <PageHeader
          title={activeFolder.name}
          description={`共 ${folderNotes.length} 个无限画布 · 点击任意画布进入自由排版`}
          actions={
            <>
              <Button onClick={() => { setActiveFolderId(null); setQuery('') }}>
                <ArrowLeft size={14} />
                返回文件夹
              </Button>
              <Button
                onClick={() => importInputRef.current?.click()}
                title="支持导入 .canvas（Mind / Obsidian）、.json、.md、.txt 与图片"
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
                  void handleImportFiles(activeFolder.id, files).finally(() => {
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
              placeholder="搜索当前文件夹内的画布..."
              className="pl-8"
            />
          </div>
        </div>

        {folderNotes.length === 0 ? (
          <div className="card p-10">
            <EmptyState
              icon={<Layers size={28} />}
              title="这个文件夹里还没有画布"
              description="点击「新建画布」打开一张无空间限制的无限画布，自由拖入文本框、图片、思维导图与表格。"
              action={
                <Button variant="primary" onClick={() => handleCreateCanvasNote(activeFolder.id)}>
                  <FilePlus2 size={14} />
                  新建画布
                </Button>
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
                      <h3 className="line-clamp-1 text-[15px] font-bold text-navy-900 dark:text-ink-50">
                        {note.title || '未命名画布'}
                      </h3>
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
                      {summary.blockCount === 0 ? <span>空白画布</span> : null}
                    </div>
                    <span className="text-[11px] text-navy-400 dark:text-ink-500">
                      {relativeDayLabel(toLocalDate(note.updatedAt))}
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
      </>
    )
  }

  // 第一层：文件夹总览
  return (
    <>
      <PageHeader
        title="画布"
        description="无限自由画布 · 先按文件夹归类，点进画布即可自由拖放文本框、图片、思维导图、表格与连接线。"
        actions={
          <Button variant="primary" onClick={handleCreateFolder}>
            <FolderPlus size={14} />
            新建文件夹
          </Button>
        }
      />

      <div className="mb-5 max-w-sm">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <TextInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索文件夹或画布..."
            className="pl-8"
          />
        </div>
      </div>

      {filteredFolders.length === 0 ? (
        <div className="card p-10">
          <EmptyState
            icon={<Folder size={30} />}
            title={notebooks.length === 0 ? '还没有画布文件夹' : '未找到匹配的文件夹'}
            description="点击「新建文件夹」建立你的知识分类，再点进去创建无限画布。"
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
          {filteredFolders.map((folder) => {
            const folderItems = notes
              .filter((n) => n.notebookId === folder.id)
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            const isRenaming = renamingFolderId === folder.id

            return (
              <div
                key={folder.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!isRenaming) {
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
                className="card group flex min-h-[184px] cursor-pointer flex-col justify-between border border-navy-200/80 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-400/80 hover:shadow-md dark:border-white/15 dark:hover:border-accent-400/70"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
                      className="flex h-11 w-11 items-center justify-center rounded-2xl"
                    >
                      <Folder size={22} />
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge className="border-navy-100 bg-white/80 text-navy-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-300">
                        {folderItems.length} 个
                      </Badge>
                      <IconButton
                        title="重命名文件夹"
                        className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={(e) => {
                          e.stopPropagation()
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
                          setPendingDeleteFolder(folder)
                        }}
                      >
                        <Trash2 size={12} />
                      </IconButton>
                    </div>
                  </div>

                  <div className="mt-4">
                    {isRenaming ? (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                      {folderItems.length === 0 ? (
                        <p className="text-[12px] text-navy-300 dark:text-ink-500">点击进入并新建画布</p>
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
        description={`确认删除「${pendingDeleteFolder?.name ?? ''}」及其中的全部画布？删除后可在侧边栏点「撤销」找回。`}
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
