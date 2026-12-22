import { CheckCircle2, ChevronDown, Circle, ListChecks, Play, Square } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { Task } from '../../types'
import { SLOT_LABEL, SLOT_ORDER, SLOT_TIME_HINT, formatDuration, formatSeconds, todayISO } from '../../lib/date'
import { DAILY_LIT_COLOR, isDailyLiteratureTask, tasksForDateWithDailyLit } from '../../lib/dailyLiterature'
import { focusColorForTask, isTaskFocusing, runningFocusSecondsForTask } from '../../lib/focus'
import { cn, resolveProjectColor, withAlpha } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Card, CardHeader, Progress } from '../ui'
import { TaskEditorModal } from '../tasks/TaskEditorModal'

export function TodayTasksPanel({ now }: { now: Date }) {
  const tasks = useWorkspaceStore((s) => s.tasks)
  const projects = useWorkspaceStore((s) => s.projects)
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const taskFocusSessions = useWorkspaceStore((s) => s.taskFocusSessions)
  const taskFocusTimer = useWorkspaceStore((s) => s.taskFocusTimer)
  const toggleTaskFocus = useWorkspaceStore((s) => s.toggleTaskFocus)
  const toggleSubtask = useWorkspaceStore((s) => s.toggleSubtask)

  const [editing, setEditing] = useState<Task | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [expandedSubtasks, setExpandedSubtasks] = useState<Set<string>>(() => new Set())
  const today = todayISO()
  const todayTasks = tasksForDateWithDailyLit(tasks, today)
  const todayDone = todayTasks.filter((t) => t.status === 'done').length

  const openEditor = (task: Task | null) => {
    setEditing(task)
    setEditorOpen(true)
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="今日任务"
        action={
          <p className="text-[12.5px] font-semibold text-navy-700 dark:text-ink-100">
            完成 {todayDone}/{todayTasks.length}
          </p>
        }
      />

      {/* 全天作为顶部紧凑条（高度减半），上午 / 下午 / 晚上三列抬高展示 */}
      <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-3">
        {SLOT_ORDER.map((slot) => {
          const isAllDay = slot === 'allday'
          const slotTasks = todayTasks
            .filter((t) => t.slot === slot)
            .sort((a, b) => a.order - b.order)
          const doneCount = slotTasks.filter((t) => t.status === 'done').length

          return (
            <div
              key={slot}
              className={cn(
                'slot-panel flex flex-col border',
                isAllDay ? 'md:col-span-3 px-3 py-2' : 'min-h-[192px] p-3.5',
              )}
            >
              <div className={cn('flex items-center justify-between gap-2', isAllDay ? 'mb-1.5' : 'mb-2')}>
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-navy-800 dark:text-ink-100">{SLOT_LABEL[slot]}</span>
                  <span className="text-[11px] text-navy-400">
                    {doneCount}/{slotTasks.length}
                  </span>
                  {isAllDay ? (
                    <span className="text-[11px] text-navy-300 dark:text-ink-500">{SLOT_TIME_HINT[slot]}</span>
                  ) : null}
                </div>
              </div>
              {!isAllDay ? (
                <p className="mb-2 text-[11px] text-navy-300 dark:text-ink-500">{SLOT_TIME_HINT[slot]}</p>
              ) : null}
              <Progress
                value={slotTasks.length ? (doneCount / slotTasks.length) * 100 : 0}
                className={cn('h-1', isAllDay ? 'mb-2' : 'mb-2.5')}
                barClassName="progress-aurora"
              />

              <div className={cn('flex-1', isAllDay ? 'grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-1.5')}>
                {slotTasks.length === 0 ? (
                  <p
                    className={cn(
                      'rounded-xl border border-dashed border-navy-100 text-center text-[11.5px] text-navy-300 dark:border-ink-800 dark:text-ink-500',
                      isAllDay ? 'col-span-full py-2' : 'py-6',
                    )}
                  >
                    暂无任务
                  </p>
                ) : (
                  slotTasks.map((task) => {
                    const done = task.status === 'done'
                    const isDailyLit = isDailyLiteratureTask(task)
                    const project = projects.find((p) => p.id === task.projectId)
                    const toneHex = isDailyLit ? DAILY_LIT_COLOR : resolveProjectColor(project?.color ?? 'slate').hex
                    const focusColor = focusColorForTask(task, tasks, projects)
                    const running = isTaskFocusing(taskFocusTimer, task.id)
                    const subtasksExpanded = expandedSubtasks.has(task.id)
                    const recordedSeconds = taskFocusSessions
                      .filter((session) => session.taskId === task.id && session.date === today)
                      .reduce((sum, session) => sum + session.durationSeconds, 0)
                    const focusSeconds =
                      recordedSeconds + (running ? runningFocusSecondsForTask(taskFocusTimer, task.id, now.getTime()) : 0)
                    return (
                      <div
                        key={task.id}
                        data-task-id={task.id}
                        className={cn(
                          'today-task group overflow-hidden rounded-xl border border-navy-100 dark:border-ink-800',
                          done && 'opacity-75 dark:opacity-90',
                        )}
                        style={
                          {
                            '--task-color': toneHex,
                            '--task-tint': withAlpha(toneHex, '24'),
                            borderLeft: `3px solid ${toneHex}`,
                          } as CSSProperties
                        }
                      >
                        <div
                          onClick={() => {
                            if (isDailyLit) {
                              toggleTaskDone(task.id)
                              return
                            }
                            openEditor(task)
                          }}
                          title={isDailyLit ? '每日固定任务：文献阅读（点击打卡）' : '点击编辑任务'}
                          className="flex cursor-pointer items-center gap-2 px-2.5 py-2"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleTaskDone(task.id)
                            }}
                            title={done ? '取消完成' : '完成任务'}
                            className="shrink-0 text-navy-400/80 hover:text-accent-600 dark:text-white/90 dark:hover:text-white"
                          >
                            {done ? (
                              <CheckCircle2 size={16} className="text-accent-600 dark:text-white" />
                            ) : (
                              <Circle size={16} />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <span
                              className={cn(
                                'block truncate text-[12.5px] font-semibold text-navy-800 dark:text-white',
                                done && 'text-navy-400 line-through dark:text-white/85',
                              )}
                            >
                              {task.title}
                            </span>
                            {project || task.subtasks.length > 0 ? (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {project ? (
                                  <Badge className="border-white/70 bg-white/75 text-navy-700 dark:border-white/35 dark:bg-black/25 dark:text-white">
                                    {project.code || project.name}
                                  </Badge>
                                ) : null}
                                {task.subtasks.length > 0 ? (
                                  <button
                                    type="button"
                                    title={subtasksExpanded ? '收起子任务' : '展开子任务'}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setExpandedSubtasks((current) => {
                                        const next = new Set(current)
                                        if (next.has(task.id)) next.delete(task.id)
                                        else next.add(task.id)
                                        return next
                                      })
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/70 px-2 py-0.5 text-[10.5px] font-medium text-navy-600 transition-colors hover:bg-white dark:border-ink-700 dark:bg-ink-900/70 dark:text-ink-200 dark:hover:bg-ink-900"
                                  >
                                    <ListChecks size={10} />
                                    子任务 {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
                                    <ChevronDown
                                      size={10}
                                      className={cn('transition-transform', subtasksExpanded && 'rotate-180')}
                                    />
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            title={running ? `停止专注：${task.title}` : `开始专注：${task.title}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleTaskFocus(task.id)
                            }}
                            className={cn(
                              'flex h-8 min-w-[58px] shrink-0 items-center justify-center gap-1 rounded-full border px-2 text-[10.5px] font-semibold transition-colors',
                              running
                                ? 'bg-white text-navy-800 shadow-sm'
                                : 'bg-white/80 text-navy-700 hover:bg-white dark:bg-white/95 dark:text-navy-900 dark:hover:bg-white',
                            )}
                            style={{
                              borderColor: focusColor,
                              color: running ? focusColor : undefined,
                            }}
                          >
                            {running ? <Square size={9} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
                            <span className="tabular-nums">
                              {running
                                ? formatSeconds(focusSeconds)
                                : focusSeconds > 0
                                  ? formatDuration(Math.max(1, Math.round(focusSeconds / 60)))
                                  : '开始'}
                            </span>
                          </button>
                        </div>

                        {subtasksExpanded ? (
                          <div className="space-y-1 border-t border-white/60 bg-white/40 px-3 py-2 dark:border-ink-800/70 dark:bg-ink-950/35">
                            {task.subtasks.map((subtask) => (
                              <button
                                key={subtask.id}
                                type="button"
                                data-subtask-id={subtask.id}
                                onClick={() => toggleSubtask(task.id, subtask.id)}
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[11.5px] text-navy-700 transition-colors hover:bg-white/70 dark:text-ink-200 dark:hover:bg-ink-900/70"
                              >
                                {subtask.done ? (
                                  <CheckCircle2 size={13} className="shrink-0 text-accent-600" />
                                ) : (
                                  <Circle size={13} className="shrink-0 text-navy-400" />
                                )}
                                <span className={cn('truncate', subtask.done && 'text-navy-400 line-through')}>
                                  {subtask.title}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      <TaskEditorModal
        open={editorOpen}
        task={editing}
        defaults={{ scheduledDate: today, slot: 'morning' }}
        onClose={() => setEditorOpen(false)}
      />
    </Card>
  )
}

