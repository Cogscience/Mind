import { BookOpen, FilePlus2, FolderPlus, HardDrive, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Note } from '../types'
import { useWorkspaceStore } from '../store/workspace'
import { formatTimeFromISO, relativeDayLabel, toLocalDate } from '../lib/date'
import { countWords, formatBytesShort } from '../lib/richtext'
import { NOTE_BODY_LIMIT_BYTES, noteBodyBytes } from '../data/noteBodies'
import { PageHeader } from '../components/layout/PageHeader'
import { NotebookSidebar } from '../components/notes/NotebookSidebar'
import { RichTextEditor } from '../components/notes/RichTextEditor'
import { ConfirmDialog } from '../components/ui/Modal'
import { Badge, Button, Card, EmptyState, IconButton } from '../components/ui'

/**
 * 笔记本页面：左侧笔记本 / 笔记列表，右侧富文本编辑器。
 * 正文自动保存（防抖 600ms + 失焦 + 切换笔记时强制落盘），图片内嵌为 data URL，离线也能看。
 */
export function NotesPage() {
  const notebooks = useWorkspaceStore((s) => s.notebooks)
  const notes = useWorkspaceStore((s) => s.notes)
  const noteBodiesHydrated = useWorkspaceStore((s) => s.noteBodiesHydrated)
  const createNotebook = useWorkspaceStore((s) => s.createNotebook)
  const createNote = useWorkspaceStore((s) => s.createNote)
  const updateNote = useWorkspaceStore((s) => s.updateNote)
  const setNoteContent = useWorkspaceStore((s) => s.setNoteContent)
  const deleteNote = useWorkspaceStore((s) => s.deleteNote)

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [wordCount, setWordCount] = useState(0)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null)
  const [storageBytes, setStorageBytes] = useState(0)

  // 首次进入自动选中最近更新的笔记
  useEffect(() => {
    if (activeNoteId && notes.some((note) => note.id === activeNoteId)) return
    const recent = [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    setActiveNoteId(recent ? recent.id : null)
  }, [notes, activeNoteId])

  const activeNote = useMemo(() => notes.find((note) => note.id === activeNoteId) ?? null, [notes, activeNoteId])
  const activeNotebook = notebooks.find((notebook) => notebook.id === activeNote?.notebookId) ?? null

  useEffect(() => {
    if (activeNote) setWordCount(countWords(activeNote.contentHtml))
  }, [activeNote?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setStorageBytes(activeNote ? noteBodyBytes(activeNote.contentHtml) : 0)
  }, [activeNote?.id, activeNote?.contentHtml])

  const handleSave = useCallback(
    (noteId: string, html: string) => {
      const saved = setNoteContent(noteId, html)
      setStorageBytes(noteBodyBytes(html))
      if (saved) setSavedAt(new Date().toISOString())
      setWordCount(countWords(html))
    },
    [setNoteContent],
  )

  const handleNewNotebook = () => {
    const id = createNotebook()
    const noteId = createNote(id, '未命名笔记')
    setActiveNoteId(noteId)
  }

  const handleNewNote = (notebookId: string, title?: string) => {
    const noteId = createNote(notebookId, title)
    setActiveNoteId(noteId)
  }

  const storageRatio = Math.min(100, Math.round((storageBytes / NOTE_BODY_LIMIT_BYTES) * 100))

  return (
    <>
      <PageHeader
        title="笔记本"
        description="把想法、实验草稿、组会记录都写在这里：富文本排版 + 图片，自动保存在本地。"
        actions={
          <>
            <Button onClick={handleNewNotebook}>
              <FolderPlus size={14} />
              新建笔记本
            </Button>
            <Button
              variant="primary"
              disabled={notebooks.length === 0}
              onClick={() => activeNote && handleNewNote(activeNote.notebookId)}
            >
              <FilePlus2 size={14} />
              新建笔记
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:h-[calc(100vh-228px)] xl:min-h-[580px] xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card padded={false} className="flex max-h-[340px] flex-col overflow-hidden xl:h-full xl:max-h-none">
          <NotebookSidebar
            activeNoteId={activeNoteId}
            onSelectNote={setActiveNoteId}
            onCreateNote={handleNewNote}
          />
        </Card>

        <Card padded={false} className="flex min-h-[520px] flex-col overflow-hidden xl:h-full">
          {activeNote && noteBodiesHydrated ? (
            <>
              <div className="flex flex-wrap items-center gap-3 px-5 pb-3 pt-4">
                <input
                  value={activeNote.title}
                  onChange={(event) => updateNote(activeNote.id, { title: event.target.value })}
                  placeholder="笔记标题"
                  className="min-w-[200px] flex-1 border-0 bg-transparent text-[22px] font-black tracking-tight text-navy-900 outline-none placeholder:text-navy-300 dark:text-ink-50"
                />
                <div className="flex shrink-0 items-center gap-2">
                  {activeNotebook ? (
                    <Badge className="border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                      <BookOpen size={11} />
                      {activeNotebook.name}
                    </Badge>
                  ) : null}
                  <Badge className="border-navy-100 bg-white font-mono text-navy-400 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-400">
                    {wordCount} 字
                  </Badge>
                  <Badge className="border-accent-200 bg-accent-50 font-mono text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200">
                    {savedAt
                      ? `已保存 ${formatTimeFromISO(savedAt)}`
                      : `更新于 ${relativeDayLabel(toLocalDate(activeNote.updatedAt))}`}
                  </Badge>
                  <IconButton title="删除这篇笔记" onClick={() => setPendingDelete(activeNote)}>
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              </div>

              <RichTextEditor
                key={activeNote.id}
                noteId={activeNote.id}
                initialHtml={activeNote.contentHtml}
                lineHeight={activeNote.lineHeight}
                onSave={handleSave}
                onLineHeightChange={(value) => updateNote(activeNote.id, { lineHeight: value })}
                onWordCountChange={setWordCount}
              />
            </>
          ) : !noteBodiesHydrated ? (
            <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-navy-400">
              正在加载笔记正文…
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8">
              <EmptyState
                icon={<BookOpen size={22} />}
                title={notebooks.length === 0 ? '还没有笔记本' : '选择左边的笔记开始写'}
                description={
                  notebooks.length === 0
                    ? '先建一个笔记本（比如「博士论文想法」），再新建笔记；正文支持字号、颜色、高亮、行距、对齐和插图。'
                    : '在左侧点一篇笔记，或新建一篇。'
                }
                action={
                  <div className="flex gap-2">
                    <Button variant="primary" onClick={handleNewNotebook}>
                      <FolderPlus size={14} />
                      新建笔记本
                    </Button>
                  </div>
                }
              />
            </div>
          )}
        </Card>
      </div>

      <div
        data-note-storage-footer
        className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy-100 bg-white/80 px-4 py-2.5 text-[11px] text-navy-400 shadow-card dark:border-ink-800 dark:bg-ink-950/80"
      >
        <span className="inline-flex items-center gap-1.5">
          <HardDrive size={11} />
          当前笔记已用 {formatBytesShort(storageBytes)} / 200 MB（正文与图片存储在 IndexedDB）
        </span>
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-24 overflow-hidden rounded-full bg-navy-100 dark:bg-ink-800">
            <span
              className={
                storageRatio > 90
                  ? 'block h-full rounded-full bg-danger-400'
                  : storageRatio > 75
                    ? 'block h-full rounded-full bg-gold-400'
                    : 'block h-full rounded-full bg-accent-500'
              }
              style={{ width: `${Math.max(2, storageRatio)}%` }}
            />
          </span>
          图片多时可以到「数据设置 → 导出 JSON」备份
        </span>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="删除笔记"
        description={`确认删除「${pendingDelete?.title ?? ''}」？可用侧边栏「撤销」恢复。`}
        danger
        confirmText="删除"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteNote(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </>
  )
}

