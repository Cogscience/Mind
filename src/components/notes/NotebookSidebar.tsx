import { Check, ChevronDown, FileText, FolderPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Note, Notebook } from '../../types'
import { relativeDayLabel, toLocalDate } from '../../lib/date'
import { cn } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Button, IconButton } from '../ui'
import { Select, TextInput } from '../ui/form'

type SortKey = 'updated' | 'name'

/** 左侧：笔记本列表 + 每本下的笔记列表，支持新建 / 重命名 / 删除 / 排序 / 搜索 */
export function NotebookSidebar({
  activeNoteId,
  onSelectNote,
  onCreateNote,
}: {
  activeNoteId: string | null
  onSelectNote: (noteId: string) => void
  onCreateNote: (notebookId: string, title?: string) => void
}) {
  const notebooks = useWorkspaceStore((s) => s.notebooks)
  const notes = useWorkspaceStore((s) => s.notes)
  const createNotebook = useWorkspaceStore((s) => s.createNotebook)
  const renameNotebook = useWorkspaceStore((s) => s.renameNotebook)
  const deleteNotebook = useWorkspaceStore((s) => s.deleteNotebook)
  const updateNote = useWorkspaceStore((s) => s.updateNote)
  const deleteNote = useWorkspaceStore((s) => s.deleteNote)

  const [sort, setSort] = useState<SortKey>('updated')
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [editingNotebook, setEditingNotebook] = useState<string | null>(null)
  const [notebookDraft, setNotebookDraft] = useState('')
  const [editingNote, setEditingNote] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [pendingNotebook, setPendingNotebook] = useState<Notebook | null>(null)
  const [pendingNote, setPendingNote] = useState<Note | null>(null)

  const sortNotes = (list: Note[]) =>
    [...list].sort((a, b) =>
      sort === 'name' ? a.title.localeCompare(b.title, 'zh-Hans-CN') : b.updatedAt.localeCompare(a.updatedAt),
    )

  const sortedNotebooks = useMemo(
    () =>
      [...notebooks].sort((a, b) =>
        sort === 'name' ? a.name.localeCompare(b.name, 'zh-Hans-CN') : b.updatedAt.localeCompare(a.updatedAt),
      ),
    [notebooks, sort],
  )

  const keyword = search.trim().toLowerCase()
  const matches = (note: Note) =>
    !keyword ||
    note.title.toLowerCase().includes(keyword) ||
    note.contentHtml.replace(/<[^>]+>/g, ' ').toLowerCase().includes(keyword)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 px-3 pb-2 pt-3">
        <div className="relative min-w-0 flex-1">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-navy-300" />
          <TextInput
            className="py-1.5 pl-7 text-[12px]"
            placeholder="搜索笔记"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Select
          className="w-[104px] py-1.5 text-[12px]"
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          title="排序方式"
        >
          <option value="updated">按更新</option>
          <option value="name">按名称</option>
        </Select>
        <IconButton title="新建笔记本" onClick={() => createNotebook()}>
          <FolderPlus size={16} />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-3">
        {sortedNotebooks.length === 0 ? (
          <p className="mx-1 rounded-xl border border-dashed border-navy-100 px-3 py-6 text-center text-[12px] text-navy-400 dark:border-ink-800">
            还没有笔记本，点右上角的新建按钮开始
          </p>
        ) : null}

        {sortedNotebooks.map((notebook) => {
          const notebookNotes = sortNotes(notes.filter((note) => note.notebookId === notebook.id && matches(note)))
          const isCollapsed = Boolean(collapsed[notebook.id])
          return (
            <div key={notebook.id} className="rounded-xl border border-navy-100 dark:border-ink-800">
              <div className="flex items-center gap-1 px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => setCollapsed((prev) => ({ ...prev, [notebook.id]: !prev[notebook.id] }))}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  title={isCollapsed ? '展开' : '收起'}
                >
                  <ChevronDown
                    size={14}
                    className={cn('shrink-0 text-navy-400 transition-transform', isCollapsed && '-rotate-90')}
                  />
                  {editingNotebook === notebook.id ? (
                    <input
                      autoFocus
                      value={notebookDraft}
                      onChange={(event) => setNotebookDraft(event.target.value)}
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          renameNotebook(notebook.id, notebookDraft)
                          setEditingNotebook(null)
                        }
                        if (event.key === 'Escape') setEditingNotebook(null)
                      }}
                      onBlur={() => {
                        renameNotebook(notebook.id, notebookDraft)
                        setEditingNotebook(null)
                      }}
                      className="min-w-0 flex-1 rounded-md border border-navy-200 bg-white px-1.5 py-0.5 text-[12.5px] outline-none dark:border-ink-700 dark:bg-ink-900"
                    />
                  ) : (
                    <span className="truncate text-[12.5px] font-bold text-navy-800 dark:text-ink-100">
                      {notebook.name}
                    </span>
                  )}
                  <Badge className="shrink-0 border-navy-100 bg-white text-navy-400 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-400">
                    {notes.filter((note) => note.notebookId === notebook.id).length}
                  </Badge>
                </button>
                {editingNotebook !== notebook.id ? (
                  <div className="flex shrink-0 items-center">
                    <IconButton
                      title="重命名笔记本"
                      className="h-6 w-6"
                      onClick={() => {
                        setEditingNotebook(notebook.id)
                        setNotebookDraft(notebook.name)
                      }}
                    >
                      <Pencil size={12} />
                    </IconButton>
                    <IconButton title="新建笔记" className="h-6 w-6" onClick={() => onCreateNote(notebook.id)}>
                      <Plus size={13} />
                    </IconButton>
                    <IconButton title="删除笔记本" className="h-6 w-6" onClick={() => setPendingNotebook(notebook)}>
                      <Trash2 size={12} />
                    </IconButton>
                  </div>
                ) : (
                  <IconButton
                    title="确认"
                    className="h-6 w-6"
                    onClick={() => {
                      renameNotebook(notebook.id, notebookDraft)
                      setEditingNotebook(null)
                    }}
                  >
                    <Check size={13} />
                  </IconButton>
                )}
              </div>

              {!isCollapsed ? (
                <div className="space-y-0.5 px-1.5 pb-1.5">
                  {notebookNotes.length === 0 ? (
                    <p className="px-2 py-1.5 text-[11.5px] text-navy-300 dark:text-ink-600">
                      {keyword ? '没有匹配的笔记' : '还没有笔记'}
                    </p>
                  ) : null}
                  {notebookNotes.map((note) => {
                    const active = note.id === activeNoteId
                    return (
                      <div
                        key={note.id}
                        className={cn(
                          'group flex items-center gap-1 rounded-lg px-2 py-1.5 transition-colors',
                          active
                            ? 'bg-navy-800 text-white dark:bg-ink-700'
                            : 'text-navy-600 hover:bg-navy-50 dark:text-ink-200 dark:hover:bg-ink-900',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectNote(note.id)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <FileText size={12} className={cn('shrink-0', active ? 'text-white/80' : 'text-navy-300')} />
                          {editingNote === note.id ? (
                            <input
                              autoFocus
                              value={noteDraft}
                              onChange={(event) => setNoteDraft(event.target.value)}
                              onClick={(event) => event.stopPropagation()}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  updateNote(note.id, { title: noteDraft })
                                  setEditingNote(null)
                                }
                                if (event.key === 'Escape') setEditingNote(null)
                              }}
                              onBlur={() => {
                                updateNote(note.id, { title: noteDraft })
                                setEditingNote(null)
                              }}
                              className="min-w-0 flex-1 rounded-md border border-navy-200 bg-white px-1.5 py-0.5 text-[12px] text-navy-800 outline-none dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100"
                            />
                          ) : (
                            <span className="min-w-0 flex-1 truncate text-[12px]">{note.title}</span>
                          )}
                        </button>
                        <span
                          className={cn(
                            'shrink-0 font-mono text-[10px]',
                            active ? 'text-white/70' : 'text-navy-300 dark:text-ink-600',
                          )}
                        >
                          {relativeDayLabel(toLocalDate(note.updatedAt))}
                        </span>
                        <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100">
                          <IconButton
                            title="重命名笔记"
                            className="h-6 w-6"
                            onClick={() => {
                              setEditingNote(note.id)
                              setNoteDraft(note.title)
                            }}
                          >
                            <Pencil size={12} />
                          </IconButton>
                          <IconButton title="删除笔记" className="h-6 w-6" onClick={() => setPendingNote(note)}>
                            <Trash2 size={12} />
                          </IconButton>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      {pendingNotebook ? (
        <ConfirmRow
          message={`删除「${pendingNotebook.name}」？里面的 ${
            notes.filter((note) => note.notebookId === pendingNotebook.id).length
          } 篇笔记会一起删除（可用撤销恢复）。`}
          onCancel={() => setPendingNotebook(null)}
          onConfirm={() => {
            deleteNotebook(pendingNotebook.id)
            setPendingNotebook(null)
          }}
        />
      ) : null}

      {pendingNote ? (
        <ConfirmRow
          message={`删除笔记「${pendingNote.title}」？可用撤销恢复。`}
          onCancel={() => setPendingNote(null)}
          onConfirm={() => {
            deleteNote(pendingNote.id)
            setPendingNote(null)
          }}
        />
      ) : null}
    </div>
  )
}

/** 列表里的轻量二次确认（避免误删） */
function ConfirmRow({
  message,
  onCancel,
  onConfirm,
}: {
  message: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div className="m-2 rounded-xl border border-danger-200 bg-danger-50/70 p-2.5 dark:border-danger-900 dark:bg-danger-900/20">
      <p className="text-[11.5px] leading-relaxed text-danger-700 dark:text-danger-200">{message}</p>
      <div className="mt-2 flex justify-end gap-2">
        <Button size="xs" onClick={onCancel}>
          取消
        </Button>
        <Button size="xs" variant="danger" onClick={onConfirm}>
          确认删除
        </Button>
      </div>
    </div>
  )
}

