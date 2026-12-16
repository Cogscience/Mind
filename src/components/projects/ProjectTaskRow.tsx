import { CheckCircle2, ChevronDown, Circle, CornerDownRight, Pencil, Repeat2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Task } from '../../types'
import { relativeDayLabel, todayISO, diffDays } from '../../lib/date'
import { describeRepeat } from '../../lib/repeat'
import { STATUS_LABEL, STATUS_TONE, cn } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, IconButton } from '../ui'

/** 项目里的一行任务：打卡 / 任务 / 状态 / 截止 / 备注 / 操作，子任务可展开 */
export function ProjectTaskRow({
  task,
  onEdit,
  onDelete,
}: {
  task: Task
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}) {
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const toggleSubtask = useWorkspaceStore((s) => s.toggleSubtask)
  const [expanded, setExpanded] = useState(false)

  const done = task.status === 'done'
  const doneSubtasks = task.subtasks.filter((s) => s.done).length
  const repeatText = describeRepeat(task)
  const isDeadlineOnly = !task.scheduledDate && Boolean(task.dueDate)
  const taskDate = task.scheduledDate ?? task.dueDate
  const overdue = Boolean(taskDate) && !done && diffDays(taskDate as string, todayISO()) < 0

  return (
    <div className="rounded-xl border border-navy-100 bg-white transition-colors hover:border-navy-200 dark:border-ink-800 dark:bg-ink-950 dark:hover:border-ink-700">
      <div className="grid grid-cols-[34px_minmax(0,1fr)_104px_64px] items-center gap-3 px-3 py-2.5 xl:grid-cols-[34px_minmax(0,1.9fr)_104px_124px_minmax(0,1.1fr)_64px]">
        <button
          type="button"
          onClick={() => toggleTaskDone(task.id)}
          title={done ? '取消完成' : '完成任务（项目进度 +1）'}
          className="flex h-6 w-6 items-center justify-center rounded-md border border-navy-200 text-navy-300 transition-colors hover:border-accent-400 hover:text-accent-500 dark:border-ink-700"
        >
          {done ? <CheckCircle2 size={15} className="text-accent-500" /> : <Circle size={15} />}
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className={cn('truncate text-[13px] font-semibold text-navy-800 dark:text-ink-100', done && 'text-navy-400 line-through dark:text-ink-500')}>
              {task.title}
            </span>
            {repeatText ? (
              <span title={repeatText} className="shrink-0 text-navy-300">
                <Repeat2 size={12} />
              </span>
            ) : null}
            {task.subtasks.length > 0 ? (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-navy-100 px-2 py-0.5 text-[10.5px] text-navy-500 transition-colors hover:border-navy-300 dark:border-ink-800 dark:text-ink-300"
              >
                子任务 {doneSubtasks}/{task.subtasks.length}
                <ChevronDown size={11} className={cn('transition-transform', expanded && 'rotate-180')} />
              </button>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-navy-400 xl:hidden">
            {isDeadlineOnly ? (
              <Badge className="border-rose-300 bg-rose-50 px-1.5 py-0 font-mono text-[10.5px] font-bold text-rose-600 dark:border-rose-400/70 dark:bg-rose-500/20 dark:text-rose-300">
                截止 {task.dueDate}
              </Badge>
            ) : taskDate ? (
              <span className={overdue ? 'font-semibold text-danger-500' : ''}>{relativeDayLabel(taskDate)}</span>
            ) : (
              <span>无日期</span>
            )}
          </div>
        </div>

        <div>
          <Badge className={STATUS_TONE[task.status]}>{STATUS_LABEL[task.status]}</Badge>
        </div>

        <div className="hidden xl:block">
          {isDeadlineOnly ? (
            <Badge className="border-rose-300 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-600 dark:border-rose-400/70 dark:bg-rose-500/20 dark:text-rose-300">
              截止 {task.dueDate}
            </Badge>
          ) : taskDate ? (
            <span className={cn('text-[11.5px] text-navy-500 dark:text-ink-300', overdue && 'font-semibold text-danger-500')}>
              {relativeDayLabel(taskDate)}
            </span>
          ) : (
            <span className="text-[11.5px] text-navy-400 dark:text-ink-400">无日期</span>
          )}
        </div>

        <span className="hidden truncate text-[11.5px] text-navy-400 xl:block" title={task.description}>
          {task.description || '—'}
        </span>

        <div className="flex items-center justify-end gap-0.5">
          <IconButton title="编辑任务" onClick={() => onEdit(task)}>
            <Pencil size={14} />
          </IconButton>
          <IconButton title="删除任务" onClick={() => onDelete(task)}>
            <Trash2 size={14} />
          </IconButton>
        </div>
      </div>

      {expanded && task.subtasks.length > 0 ? (
        <div className="space-y-1 border-t border-navy-50 px-3 py-2 dark:border-ink-800">
          {task.subtasks.map((subtask) => (
            <button
              key={subtask.id}
              type="button"
              onClick={() => toggleSubtask(task.id, subtask.id)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12px] text-navy-600 transition-colors hover:bg-navy-50 dark:text-ink-200 dark:hover:bg-ink-900"
            >
              <CornerDownRight size={12} className="shrink-0 text-navy-300" />
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  subtask.done ? 'border-accent-400 bg-accent-500 text-white' : 'border-navy-200 dark:border-ink-700',
                )}
              >
                {subtask.done ? <CheckCircle2 size={11} /> : null}
              </span>
              <span className={cn('truncate', subtask.done && 'text-navy-400 line-through')}>{subtask.title}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

