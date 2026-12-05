import { CheckCircle2, ChevronDown, Circle, ListChecks, Pencil, Play, Plus, Square } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { SlotId, Task } from '../../types'
import { SLOT_LABEL, SLOT_ORDER, SLOT_TIME_HINT, formatDuration, formatSeconds, todayISO } from '../../lib/date'
import { focusColorForTask, isTaskFocusing, runningFocusSecondsForTask } from '../../lib/focus'
import { cn, resolveProjectColor, withAlpha } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Button, Card, CardHeader, IconButton, Progress } from '../ui'
import { TextInput } from '../ui/form'
import { TaskEditorModal } from '../tasks/TaskEditorModal'

export function TodayTasksPanel({ now }: { now: Date }) {
  const tasks = useWorkspaceStore((s) => s.tasks)
  const projects = useWorkspaceStore((s) => s.projects)
  const createTask = useWorkspaceStore((s) => s.createTask)
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const taskFocusSessions = useWorkspaceStore((s) => s.taskFocusSessions)
  const taskFocusTimer = useWorkspaceStore((s) => s.taskFocusTimer)
  const toggleTaskFocus = useWorkspaceStore((s) => s.toggleTaskFocus)
  const toggleSubtask = useWorkspaceStore((s) => s.toggleSubtask)

  const [quick, setQuick] = useState<Record<SlotId, string>>({
    allday: '',
    morning: '',
    afternoon: '',
    evening: '',
  })
  const [editing, setEditing] = useState<Task | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [expandedSubtasks, setExpandedSubtasks] = useState<Set<string>>(() => new Set())
  const today = todayISO()
  const todayTasks = tasks.filter((t) => t.scheduledDate === today)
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
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-[12.5px] font-semibold text-navy-700 dark:text-ink-100">
                完成 {todayDone}/{todayTasks.length}
              </p>
            </div>
            <Button variant="soft" size="sm" onClick={() => openEditor(null)}>
              <Plus size={13} />
              新建任务
            </Button>
          </div>
        }
      />

      <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {SLOT_ORDER.map((slot) => {
          const slotTasks = tasks
            .filter((t) => t.scheduledDate === today && t.slot === slot)
            .sort((a, b) => a.order - b.order)
          const doneCount = slotTasks.filter((t) => t.status === 'done').length

          return (
            <div
              key={slot}
              className="slot-panel flex flex-col border p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-navy-800 dark:text-ink-100">{SLOT_LABEL[slot]}</span>
                  <span className="text-[11px] text-navy-400">
                    {doneCount}/{slotTasks.length}
                  </span>
                </div>
              </div>
              <p className="mb-2 text-[11px] text-navy-300 dark:text-ink-500">{SLOT_TIME_HINT[slot]}</p>
              <Progress
                value={slotTasks.length ? (doneCount / slotTasks.length) * 100 : 0}
                className="mb-2 h-1"
                barClassName="bg-accent-500"
              />

              <div className="flex-1 space-y-1.5">
                {slotTasks.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-navy-100 py-4 text-center text-[11.5px] text-navy-300 dark:border-ink-800 dark:text-ink-500">
                    暂无任务
                  </p>
                ) : (
                  slotTasks.map((task) => {
                    const done = task.status === 'done'
                    const project = projects.find((p) => p.id === task.projectId)
                    const tone = resolveProjectColor(project?.color ?? 'slate')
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
                          done && 'opacity-75',
                        )}
                        style={
                          {
                            '--task-color': tone.hex,
                            '--task-tint': withAlpha(tone.hex, '24'),
                            borderLeft: `3px solid ${tone.hex}`,
                          } as CSSProperties
                        }
                      >
                        <div className="flex items-center gap-2 px-2.5 py-2">
                          <button
                            type="button"
                            onClick={() => toggleTaskDone(task.id)}
                            title={done ? '取消完成' : '完成任务'}
                            className="shrink-0 text-navy-400/80 hover:text-accent-600"
                          >
                            {done ? (
                              <CheckCircle2 size={16} className="text-accent-600" />
                            ) : (
                              <Circle size={16} />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <span
                              className={cn(
                                'block truncate text-[12.5px] font-semibold text-navy-800 dark:text-ink-100',
                                done && 'text-navy-400 line-through',
                              )}
                            >
                              {task.title}
                            </span>
                            {project || task.subtasks.length > 0 ? (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {project ? (
                                  <Badge className="border-white/60 bg-white/65 text-navy-600 dark:border-ink-700 dark:bg-ink-900/70 dark:text-ink-200">
                                    {project.code || project.name}
                                  </Badge>
                                ) : null}
                                {task.subtasks.length > 0 ? (
                                  <button
                                    type="button"
                                    title={subtasksExpanded ? '收起子任务' : '展开子任务'}
                                    onClick={() =>
                                      setExpandedSubtasks((current) => {
                                        const next = new Set(current)
                                        if (next.has(task.id)) next.delete(task.id)
                                        else next.add(task.id)
                                        return next
                                      })
                                    }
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
                            onClick={() => toggleTaskFocus(task.id)}
                            className={cn(
                              'flex h-8 min-w-[58px] shrink-0 items-center justify-center gap-1 rounded-full border px-2 text-[10.5px] font-semibold transition-colors',
                              running
                                ? 'bg-white text-navy-800 shadow-sm dark:bg-ink-900 dark:text-ink-50'
                                : 'bg-white/65 text-navy-500 hover:bg-white dark:bg-ink-900/60 dark:text-ink-200',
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
                          <IconButton
                            title="编辑"
                            onClick={() => openEditor(task)}
                            className="h-6 w-6 opacity-0 group-hover:opacity-100"
                          >
                            <Pencil size={12} />
                          </IconButton>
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

              <TextInput
                className="mt-2 py-1.5 text-[12px]"
                value={quick[slot]}
                placeholder="快速添加任务，回车确认"
                onChange={(e) => setQuick((q) => ({ ...q, [slot]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !quick[slot].trim()) return
                  createTask({ title: quick[slot].trim(), scheduledDate: today, slot, dueDate: today })
                  setQuick((q) => ({ ...q, [slot]: '' }))
                }}
              />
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

