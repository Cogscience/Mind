import { CheckCircle2, ChevronLeft, ChevronRight, Circle, ClipboardCopy, Flag, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { SlotId, Task, TaskDraft } from '../types'
import {
  addDays,
  diffDays,
  endOfWeek,
  formatDateShort,
  startOfWeek,
  todayISO,
} from '../lib/date'
import { Badge, Button, Card, Dot } from '../components/ui'
import { TextInput } from '../components/ui/form'
import { TrashDropZone } from '../components/calendar/TrashDropZone'
import { WeekBoard } from '../components/calendar/WeekBoard'
import { PageHeader } from '../components/layout/PageHeader'
import { TaskEditorModal } from '../components/tasks/TaskEditorModal'
import { ConfirmDialog } from '../components/ui/Modal'
import { useWorkspaceStore } from '../store/workspace'
import { cn, resolveProjectColor, uid } from '../lib/utils'
import { toast } from '../store/ui'

export function CalendarPage({ embedded = false }: { embedded?: boolean }) {
  const today = todayISO()
  const [viewDate, setViewDate] = useState(today)
  const [selectedDate, setSelectedDate] = useState(today)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [defaults, setDefaults] = useState<Partial<TaskDraft>>({})
  const [dragging, setDragging] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)
  const [copiedTask, setCopiedTask] = useState<Task | null>(null)

  const tasks = useWorkspaceStore((s) => s.tasks)
  const projects = useWorkspaceStore((s) => s.projects)
  const deleteTask = useWorkspaceStore((s) => s.deleteTask)
  const createTask = useWorkspaceStore((s) => s.createTask)
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const weekStart = startOfWeek(viewDate)
  const weekEnd = endOfWeek(viewDate)
  const weekTasks = tasks.filter((t) => t.scheduledDate && t.scheduledDate >= weekStart && t.scheduledDate <= weekEnd)
  const weekDone = weekTasks.filter((t) => t.status === 'done').length

  /** 顶部近期截止（DDL）预警横栏：展示所有未完成的「仅设截止日期」长期任务 */
  const upcomingDeadlines = useMemo(
    () =>
      tasks
        .filter((t) => !t.scheduledDate && Boolean(t.dueDate) && t.status !== 'done' && t.status !== 'skipped')
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')),
    [tasks],
  )

  const openEditor = (task: Task | null, nextDefaults: Partial<TaskDraft> = {}) => {
    setEditing(task)
    setDefaults(nextDefaults)
    setEditorOpen(true)
  }

  const quickAdd = (date: string, slot: SlotId) => openEditor(null, { scheduledDate: date, slot, dueDate: date })

  const copyTask = (task: Task) => {
    setCopiedTask(task)
    toast(`已复制任务「${task.title}」`, 'success')
  }

  const pasteTask = (date: string, slot: SlotId) => {
    if (!copiedTask) return
    createTask({
      title: copiedTask.title,
      description: copiedTask.description,
      projectId: copiedTask.projectId,
      priority: copiedTask.priority,
      status: 'todo',
      dueDate: date,
      scheduledDate: date,
      slot,
      startTime: copiedTask.startTime,
      endTime: copiedTask.endTime,
      estimatedMinutes: copiedTask.estimatedMinutes,
      actualMinutes: 0,
      subtasks: copiedTask.subtasks.map((subtask) => ({
        ...subtask,
        id: uid('st'),
        done: false,
      })),
      linkedRefs: [...copiedTask.linkedRefs],
      resourceIds: [...copiedTask.resourceIds],
      learningItemId: null,
      repeat: null,
    })
  }

  const step = (direction: -1 | 1) => {
    const next = addDays(viewDate, direction * 7)
    setViewDate(next)
    setSelectedDate(next)
  }

  const title = `${formatDateShort(startOfWeek(viewDate))} - ${formatDateShort(endOfWeek(viewDate))}`

  return (
    <>
      {!embedded ? (
        <PageHeader
          title="学习计划"
          description={`周视图把一周铺开，按全天 / 上午 / 下午 / 晚上排期；任务块颜色跟随所属项目。本周 ${weekTasks.length} 项任务，已完成 ${weekDone} 项。`}
          actions={
            <Button variant="primary" onClick={() => openEditor(null, { scheduledDate: selectedDate })}>
              <Plus size={14} />
              新建任务
            </Button>
          }
        />
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div
          className="xl:col-span-12"
          onDragStart={() => setDragging(true)}
          onDragEnd={() => setDragging(false)}
        >
          <Card padded={false} className="p-4">
            {copiedTask ? (
              <div
                data-copied-task-banner
                className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-200 bg-accent-50/70 px-3 py-2 text-[12px] text-accent-800 dark:border-accent-800 dark:bg-accent-900/20 dark:text-accent-100"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ClipboardCopy size={14} className="shrink-0" />
                  <span className="truncate">
                    已复制「{copiedTask.title}」· 到目标日期和时段点击「粘贴任务」
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setCopiedTask(null)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold hover:bg-accent-100 dark:hover:bg-accent-900/40"
                >
                  <X size={12} />
                  取消复制
                </button>
              </div>
            ) : null}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => step(-1)}>
                  <ChevronLeft size={14} />
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setViewDate(today)
                    setSelectedDate(today)
                  }}
                >
                  今天
                </Button>
                <Button size="sm" onClick={() => step(1)}>
                  <ChevronRight size={14} />
                </Button>
                <span className="ml-2 text-[14.5px] font-bold text-navy-800 dark:text-ink-100">{title}</span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[12px] text-navy-400">快速跳转</span>
                <TextInput
                  type="date"
                  className="w-[152px] py-1.5"
                  value={selectedDate}
                  onChange={(e) => {
                    setSelectedDate(e.target.value)
                    setViewDate(e.target.value)
                  }}
                />
              </div>
            </div>

            {upcomingDeadlines.length > 0 ? (
              <div className="mb-3 rounded-2xl border border-dashed border-rose-300/90 bg-rose-50/50 px-3.5 py-2.5 dark:border-rose-400/55 dark:bg-rose-500/10">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-rose-600 dark:text-rose-300">
                    <Flag size={13} />
                    <span>近期截止（DDL）</span>
                    <Badge className="border-rose-300/80 bg-white px-1.5 py-0 font-mono text-[10.5px] font-bold text-rose-600 dark:border-rose-400/50 dark:bg-rose-500/20 dark:text-rose-200">
                      {upcomingDeadlines.length} 项
                    </Badge>
                  </div>
                  <span className="text-[11px] text-rose-500/80 dark:text-rose-200/70">
                    长期截止任务 · 点日期可跳转对应周
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {upcomingDeadlines.map((task) => {
                    const project = projects.find((p) => p.id === task.projectId)
                    const palette = resolveProjectColor(project?.color)
                    const remain = diffDays(task.dueDate as string, today)
                    const urgent = remain <= 3
                    const remainLabel =
                      remain < 0 ? `逾期${Math.abs(remain)}天` : remain === 0 ? '今天截止' : `剩 ${remain}天`
                    return (
                      <div
                        key={task.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openEditor(task)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            openEditor(task)
                          }
                        }}
                        className={cn(
                          'group inline-flex max-w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed bg-white px-2.5 py-1.5 text-[12px] transition-all hover:shadow-sm dark:bg-ink-900/90',
                          urgent
                            ? 'border-rose-400 dark:border-rose-400/80'
                            : 'border-rose-300/80 hover:border-rose-400 dark:border-rose-400/45 dark:hover:border-rose-400/80',
                        )}
                      >
                        <button
                          type="button"
                          title="勾选完成"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleTaskDone(task.id)
                          }}
                          className="shrink-0 text-rose-400 transition-colors hover:text-accent-500 dark:text-rose-300"
                        >
                          {task.status === 'done' ? <CheckCircle2 size={14} className="text-accent-500" /> : <Circle size={14} />}
                        </button>
                        {project ? <Dot style={{ background: palette.hex }} /> : null}
                        <span className="max-w-[180px] truncate font-semibold text-navy-800 dark:text-ink-50">
                          {task.title}
                        </span>
                        <button
                          type="button"
                          title={`跳转到 ${task.dueDate} 所在周`}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (task.dueDate) {
                              setViewDate(task.dueDate)
                              setSelectedDate(task.dueDate)
                            }
                          }}
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold transition-colors',
                            remain <= 0
                              ? 'bg-rose-600 text-white dark:bg-rose-500'
                              : urgent
                                ? 'bg-rose-100 text-rose-700 hover:bg-rose-200 dark:bg-rose-500/30 dark:text-rose-200'
                                : 'bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-500/20 dark:text-rose-300',
                          )}
                        >
                          {formatDateShort(task.dueDate as string)} · {remainLabel}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}

            <WeekBoard
              viewDate={viewDate}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onOpenTask={(task) => openEditor(task)}
              onQuickAdd={quickAdd}
              copiedTask={copiedTask}
              onCopyTask={copyTask}
              onPasteTask={pasteTask}
            />
          </Card>
        </div>
      </div>

      <TaskEditorModal open={editorOpen} task={editing} defaults={defaults} onClose={() => setEditorOpen(false)} />

      {/* 拖拽到屏幕底部删除（类似微信朋友圈删图） */}
      <TrashDropZone
        active={dragging}
        onDrop={(taskId) => {
          setDragging(false)
          const task = tasks.find((item) => item.id === taskId)
          if (task) setPendingDelete(task)
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="确定要删除该任务吗？"
        description={`「${pendingDelete?.title ?? ''}」删除后可在侧边栏点「撤销」找回。`}
        confirmText="确定"
        cancelText="取消"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteTask(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </>
  )
}

