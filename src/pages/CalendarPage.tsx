import { ChevronLeft, ChevronRight, ClipboardCopy, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SlotId, Task, TaskDraft } from '../types'
import {
  addDays,
  endOfWeek,
  formatDateShort,
  startOfWeek,
  todayISO,
} from '../lib/date'
import { Button, Card } from '../components/ui'
import { TextInput } from '../components/ui/form'
import { TrashDropZone } from '../components/calendar/TrashDropZone'
import { WeekBoard } from '../components/calendar/WeekBoard'
import { PageHeader } from '../components/layout/PageHeader'
import { TaskEditorModal } from '../components/tasks/TaskEditorModal'
import { ConfirmDialog } from '../components/ui/Modal'
import { useWorkspaceStore } from '../store/workspace'
import { uid } from '../lib/utils'
import { createDailyLiteratureTask, dailyLiteratureDateFromId } from '../lib/dailyLiterature'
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

  // 拖放跨格后源任务节点会被卸载导致浏览器不触发 dragend，全局兜底确保松手/取消后立刻隐藏删除区
  useEffect(() => {
    if (!dragging) return
    const finishDrag = () => setDragging(false)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDragging(false)
    }
    window.addEventListener('dragend', finishDrag, true)
    window.addEventListener('drop', finishDrag)
    window.addEventListener('pointerup', finishDrag, true)
    window.addEventListener('blur', finishDrag)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('dragend', finishDrag, true)
      window.removeEventListener('drop', finishDrag)
      window.removeEventListener('pointerup', finishDrag, true)
      window.removeEventListener('blur', finishDrag)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [dragging])

  const tasks = useWorkspaceStore((s) => s.tasks)
  const deleteTask = useWorkspaceStore((s) => s.deleteTask)
  const createTask = useWorkspaceStore((s) => s.createTask)
  const weekStart = startOfWeek(viewDate)
  const weekEnd = endOfWeek(viewDate)
  const weekTasks = tasks.filter((t) => t.scheduledDate && t.scheduledDate >= weekStart && t.scheduledDate <= weekEnd)
  const weekDone = weekTasks.filter((t) => t.status === 'done').length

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
          onDragStart={(e) => {
            if ((e.target as HTMLElement | null)?.closest?.('[draggable="true"]')) {
              setDragging(true)
            }
          }}
          onDragEnd={() => setDragging(false)}
          onDrop={() => setDragging(false)}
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
          const existing = tasks.find((item) => item.id === taskId)
          if (existing) {
            setPendingDelete(existing)
            return
          }
          const litDate = dailyLiteratureDateFromId(taskId)
          if (litDate) {
            setPendingDelete(createDailyLiteratureTask(litDate))
          }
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

