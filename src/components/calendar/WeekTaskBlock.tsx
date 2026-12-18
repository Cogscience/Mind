import type { CSSProperties } from 'react'
import { CheckCircle2, Circle, Copy } from 'lucide-react'
import type { Project, Task } from '../../types'
import { DAILY_LIT_COLOR, isDailyLiteratureTask } from '../../lib/dailyLiterature'
import { cn, resolveProjectColor, withAlpha } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'

/**
 * 周视图里的任务块：整块用所属项目的颜色上色（左侧一条深色边做强调），
 * 没有归属项目时用中性灰蓝。
 */
export function WeekTaskBlock({
  task,
  project,
  onOpen,
  onCopy,
}: {
  task: Task
  project?: Project
  onOpen: (task: Task) => void
  onCopy: (task: Task) => void
}) {
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const isDailyLit = isDailyLiteratureTask(task)
  const toneHex = isDailyLit ? DAILY_LIT_COLOR : resolveProjectColor(project?.color ?? 'slate').hex
  const done = task.status === 'done'
  const skipped = task.status === 'skipped'

  return (
    <div
      draggable={!isDailyLit}
      data-task-id={task.id}
      onDragStart={(event) => {
        if (isDailyLit) {
          event.preventDefault()
          return
        }
        event.dataTransfer.setData('text/plain', task.id)
        event.dataTransfer.effectAllowed = 'move'
      }}
      onClick={(event) => {
        event.stopPropagation()
        if (isDailyLit) {
          toggleTaskDone(task.id)
          return
        }
        onOpen(task)
      }}
      title={isDailyLit ? '每日固定任务：文献阅读（点击打卡）' : task.title}
      className={cn(
        'week-task-block group/task rounded-lg px-2 py-1.5 transition-transform hover:-translate-y-[1px]',
        isDailyLit ? 'cursor-pointer' : 'cursor-grab',
        (done || skipped) && 'opacity-75 dark:opacity-90',
      )}
      style={
        {
          '--task-color': toneHex,
          background: withAlpha(toneHex, '2e'),
          borderLeft: `3px solid ${toneHex}`,
        } as CSSProperties
      }
    >
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            toggleTaskDone(task.id)
          }}
          title={done ? '取消完成' : '完成任务'}
          className="mt-[1px] shrink-0 text-navy-500/70 hover:text-accent-600 dark:text-white/90 dark:hover:text-white"
        >
          {done ? <CheckCircle2 size={13} /> : <Circle size={13} />}
        </button>
        <span
          className={cn(
            'min-w-0 flex-1 text-[12px] font-semibold leading-snug text-navy-800 dark:text-white',
            done && 'line-through dark:text-white/85',
          )}
        >
          {task.title}
        </span>
      </div>
      <div className="mt-0.5 flex items-center gap-2 pl-[18px] text-[10.5px] text-navy-600/90 dark:text-white/90">
        {isDailyLit ? (
          <span className="truncate">每日必做</span>
        ) : project ? (
          <span className="truncate">{project.code || project.name}</span>
        ) : null}
        {!isDailyLit ? (
          <button
            type="button"
            title="复制任务"
            onClick={(event) => {
              event.stopPropagation()
              onCopy(task)
            }}
            className="ml-auto shrink-0 rounded p-0.5 text-navy-500/80 hover:bg-white/70 hover:text-navy-800 dark:text-white/85 dark:hover:bg-white/20 dark:hover:text-white"
          >
            <Copy size={11} />
          </button>
        ) : null}
      </div>
    </div>
  )
}

