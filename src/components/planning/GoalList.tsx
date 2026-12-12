import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { PlanGoal } from '../../types'
import { cn } from '../../lib/utils'
import { IconButton } from '../ui'
import { TextInput } from '../ui/form'

/** 长期目标列表：勾选完成、点击铅笔改名、删除、底部回车新增 */
export function GoalList({
  goals,
  onAdd,
  onToggle,
  onUpdate,
  onDelete,
  compact,
  placeholder = '写一条长期目标，回车添加',
}: {
  goals: PlanGoal[]
  onAdd: (text: string) => void
  onToggle: (id: string) => void
  onUpdate: (id: string, text: string) => void
  onDelete: (id: string) => void
  compact?: boolean
  placeholder?: string
}) {
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')

  const add = () => {
    if (!draft.trim()) return
    onAdd(draft.trim())
    setDraft('')
  }

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex-1 space-y-1', compact ? 'text-[12px]' : 'text-[13px]')}>
        {goals.map((goal) => (
          <div
            key={goal.id}
            className={cn(
              'group rounded-lg px-1.5 py-1 transition-colors hover:bg-navy-50/60 dark:hover:bg-ink-900/60',
              !compact && 'flex items-start gap-2',
            )}
          >
            <div className={cn('flex items-start gap-2', !compact && 'min-w-0 flex-1')}>
              <button
                type="button"
                onClick={() => onToggle(goal.id)}
                title={goal.done ? '取消完成' : '标记为完成'}
                className={cn(
                  'mt-[2px] flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                  goal.done
                    ? 'border-accent-500 bg-accent-500 text-white'
                    : 'border-navy-200 text-transparent hover:border-accent-400 dark:border-ink-700',
                )}
              >
                <Check size={11} />
              </button>
              {editingId === goal.id ? (
                <input
                  autoFocus
                  value={editingText}
                  onChange={(event) => setEditingText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      onUpdate(goal.id, editingText.trim() || goal.text)
                      setEditingId(null)
                    }
                    if (event.key === 'Escape') setEditingId(null)
                  }}
                  onBlur={() => {
                    onUpdate(goal.id, editingText.trim() || goal.text)
                    setEditingId(null)
                  }}
                  className="min-w-0 flex-1 rounded-md border border-navy-200 bg-white px-1.5 py-0.5 text-[12px] outline-none dark:border-ink-700 dark:bg-ink-900"
                />
              ) : (
                <span
                  className={cn(
                    'min-w-0 flex-1 font-semibold leading-relaxed text-navy-900 dark:text-ink-50',
                    goal.done && 'font-medium text-navy-400 line-through dark:text-ink-500',
                  )}
                >
                  {goal.text}
                </span>
              )}
            </div>
            <div
              className={cn(
                'items-center',
                compact
                  ? 'mt-0.5 hidden justify-end gap-0.5 group-hover:flex'
                  : 'flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100',
              )}
            >
              <IconButton
                title="编辑目标"
                className="h-6 w-6"
                onClick={() => {
                  setEditingId(goal.id)
                  setEditingText(goal.text)
                }}
              >
                <Pencil size={11} />
              </IconButton>
              <IconButton title="删除目标" className="h-6 w-6" onClick={() => onDelete(goal.id)}>
                <Trash2 size={11} />
              </IconButton>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <TextInput
          className="py-1.5 text-[12px]"
          value={draft}
          placeholder={placeholder}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') add()
          }}
        />
        <IconButton title="添加目标" onClick={add} className="shrink-0">
          <Plus size={14} />
        </IconButton>
      </div>
    </div>
  )
}
