import {
  CheckCircle2,
  Circle,
  FolderKanban,
  GripVertical,
  Layers,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useMemo, useState, type DragEvent } from 'react'
import type { Project, ProjectStage, Task } from '../../types'
import { diffDays, formatDateShort, todayISO, toLocalDate } from '../../lib/date'
import { projectBreakdown } from '../../lib/stats'
import { cn, percent, resolveProjectColor, withAlpha } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, IconButton, Progress } from '../ui'
import { ProjectProgressRing } from './ProjectProgressRing'

export const PROJECT_STATUS_LABEL: Record<Project['status'], string> = {
  active: '进行中',
  paused: '已暂停',
  archived: '已归档',
}

export function stageTimeStatus(stage: ProjectStage, today: string): { label: string; tone: string } {
  if (stage.endDate && today > stage.endDate) {
    return {
      label: '已到期',
      tone: 'border-rose-300 bg-rose-100 text-rose-700 dark:border-rose-400/70 dark:bg-rose-500/30 dark:text-rose-200',
    }
  }
  return {
    label: '进行中',
    tone: 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-400/50 dark:bg-accent-500/25 dark:text-accent-100',
  }
}

function formatCountdown(remain: number): string {
  if (remain < 0) return `逾期${Math.abs(remain)}天`
  if (remain === 0) return '今天截止'
  return `剩 ${remain}天`
}

function countdownClass(remain: number): string {
  if (remain <= 0) return 'bg-rose-600 text-white dark:bg-rose-500'
  if (remain <= 3) return 'bg-rose-100 text-rose-700 dark:bg-rose-500/30 dark:text-rose-200'
  return 'bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'
}

/**
 * 项目管理大表格中的单个项目行：
 * 左侧：进度圆环（含百分比）+ 项目名称 + 完成数/总数；
 * 右侧：子项目列表（每行左侧为子项目名称与双进度条，右侧为默认展示 2 条、可上下滚动的任务清单）。
 */
export function ProjectCard({
  project,
  stages,
  tasks,
  onOpenStage,
  onOpenUnstaged,
  onCreateStage,
  onEditStage,
  onDeleteStage,
  onMoveStage,
  onEditProject,
  onEditTask,
  onTaskDragStart,
  onTaskDragEnd,
  isDragging = false,
  dropPlacement = null,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  /** null 表示「未归属项目」那一组 */
  project: Project | null
  stages: ProjectStage[]
  tasks: Task[]
  onOpenStage: (stage: ProjectStage) => void
  onOpenUnstaged: () => void
  onCreateStage?: (projectId: string) => void
  onEditStage: (stage: ProjectStage) => void
  onDeleteStage: (stage: ProjectStage) => void
  onMoveStage?: (sourceId: string, targetId: string, placement: 'before' | 'after') => void
  onEditProject?: (project: Project) => void
  onEditTask?: (task: Task) => void
  onTaskDragStart?: (task: Task) => void
  onTaskDragEnd?: () => void
  isDragging?: boolean
  dropPlacement?: 'before' | 'after' | null
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void
  onDrop?: (event: DragEvent<HTMLDivElement>) => void
  onDragEnd?: () => void
}) {
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const stats = useMemo(() => projectBreakdown(tasks, project?.id ?? null), [tasks, project?.id])
  const palette = resolveProjectColor(project?.color ?? 'slate')
  const today = todayISO()
  const draggable = Boolean(project && onDragStart)
  const [draggedStageId, setDraggedStageId] = useState<string | null>(null)
  const [stageDropTarget, setStageDropTarget] = useState<{ id: string; placement: 'before' | 'after' } | null>(null)

  const stageIds = useMemo(() => new Set(stages.map((s) => s.id)), [stages])
  const unstagedTasks = useMemo(
    () => tasks.filter((t) => !t.stageId || !stageIds.has(t.stageId)),
    [tasks, stageIds],
  )

  const renderTaskList = (list: Task[], onEmptyClick: () => void) => {
    if (list.length === 0) {
      return (
        <div
          onClick={(e) => {
            e.stopPropagation()
            onEmptyClick()
          }}
          className="flex h-[74px] cursor-pointer items-center justify-center rounded-lg border border-dashed border-navy-200/70 text-[11.5px] text-navy-400 transition-colors hover:border-accent-300 hover:text-accent-600 dark:border-ink-700/80 dark:text-ink-400 dark:hover:border-accent-500/60"
        >
          暂无任务 · 点击添加
        </div>
      )
    }

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="h-[74px] space-y-1.5 overflow-y-auto pr-1"
      >
        {list.map((task) => {
          const done = task.status === 'done'
          const date = task.scheduledDate ?? task.dueDate
          const remain = date ? diffDays(date, today) : null
          return (
            <div
              key={task.id}
              draggable
              role="button"
              tabIndex={0}
              onDragStart={(e) => {
                e.stopPropagation()
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', task.id)
                onTaskDragStart?.(task)
              }}
              onDragEnd={(e) => {
                e.stopPropagation()
                onTaskDragEnd?.()
              }}
              onClick={(e) => {
                e.stopPropagation()
                onEditTask?.(task)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  e.stopPropagation()
                  onEditTask?.(task)
                }
              }}
              className={cn(
                'flex h-[34px] cursor-grab items-center justify-between gap-2 rounded-lg border px-2.5 text-[12px] transition-colors active:cursor-grabbing',
                done
                  ? 'border-navy-100/80 bg-navy-50/40 text-navy-400 dark:border-ink-800/80 dark:bg-ink-900/40 dark:text-ink-400'
                  : 'border-navy-100 bg-white hover:border-accent-300 dark:border-ink-800 dark:bg-ink-900/80 dark:hover:border-accent-500/60',
              )}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  title={done ? '取消完成' : '勾选完成'}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleTaskDone(task.id)
                  }}
                  className={cn(
                    'shrink-0 transition-colors',
                    done
                      ? 'text-accent-500'
                      : 'text-navy-300 hover:text-accent-500 dark:text-ink-400 dark:hover:text-accent-400',
                  )}
                >
                  {done ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                </button>
                <span
                  title={task.title}
                  className={cn(
                    'truncate font-medium text-navy-800 dark:text-ink-100',
                    done && 'line-through text-navy-400 dark:text-ink-500',
                  )}
                >
                  {task.title}
                </span>
              </div>

              {date && remain !== null ? (
                done ? (
                  <span className="shrink-0 font-mono text-[10.5px] text-navy-400 dark:text-ink-500">
                    {formatDateShort(date)} · 已完成
                  </span>
                ) : (
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-bold',
                      countdownClass(remain),
                    )}
                  >
                    {formatDateShort(date)} · {formatCountdown(remain)}
                  </span>
                )
              ) : (
                <span className="shrink-0 font-mono text-[10.5px] text-navy-300 dark:text-ink-500">
                  {done ? '已完成' : '无日期'}
                </span>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={cn('relative transition-all', isDragging && 'scale-[0.995] opacity-45')}
    >
      {dropPlacement === 'before' ? (
        <div className="pointer-events-none absolute -top-0.5 left-0 right-0 z-20 h-1 bg-accent-500" />
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-[192px_minmax(0,1fr)]">
        {/* 左侧：项目大圆环 + 名称 + 统计 */}
        <div
          className={cn(
            'group/proj relative flex flex-col items-center justify-center border-b border-navy-100 bg-navy-50/20 px-4 py-5 dark:border-ink-800 dark:bg-ink-900/35 lg:border-b-0 lg:border-r',
            draggable && 'cursor-grab active:cursor-grabbing',
          )}
        >
          {draggable ? (
            <div
              title="拖动调整项目顺序"
              className="absolute left-2.5 top-2.5 text-navy-300 transition-colors group-hover/proj:text-navy-500 dark:text-ink-600 dark:group-hover/proj:text-ink-300"
            >
              <GripVertical size={15} />
            </div>
          ) : null}

          {project ? (
            <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 opacity-60 transition-opacity group-hover/proj:opacity-100">
              {onEditProject ? (
                <IconButton title="编辑项目" onClick={() => onEditProject(project)}>
                  <Pencil size={13} />
                </IconButton>
              ) : null}
              {onCreateStage ? (
                <IconButton title="新建子项目" onClick={() => onCreateStage(project.id)}>
                  <Layers size={13} />
                </IconButton>
              ) : null}
            </div>
          ) : null}

          {project ? (
            <ProjectProgressRing value={stats.rate} size={86} thickness={8} color={project.color} />
          ) : (
            <div className="flex h-[86px] w-[86px] items-center justify-center rounded-full border-4 border-navy-100 bg-navy-50 text-navy-400 dark:border-ink-800 dark:bg-ink-900">
              <FolderKanban size={24} />
            </div>
          )}

          <h3 className="mt-3 text-center text-[14px] font-bold leading-snug text-navy-900 dark:text-ink-50">
            {project ? project.name : '未归属项目'}
          </h3>

          <p className="mt-1 font-mono text-[12px] font-semibold text-navy-500 dark:text-ink-300">
            {stats.done}/{stats.total} ({stats.rate}%)
          </p>
        </div>

        {/* 右侧：子项目 + 子项目内任务滚动区 */}
        <div className="divide-y divide-navy-100 dark:divide-ink-800">
          {stages.length === 0 && unstagedTasks.length === 0 ? (
            <div className="flex min-h-[120px] items-center justify-center px-4 py-6 text-[12px] text-navy-400 dark:text-ink-400">
              暂无子项目
            </div>
          ) : (
            <>
              {stages.map((stage) => {
                const stageTasks = tasks.filter((t) => t.stageId === stage.id)
                const countedStage = stageTasks.filter((t) => t.status !== 'skipped')
                const doneStage = countedStage.filter((t) => t.status === 'done').length
                const stageRate = percent(doneStage, countedStage.length)
                const stageStart = stage.startDate || toLocalDate(stage.createdAt) || today
                const remainDays = stage.endDate ? diffDays(stage.endDate, today) : null
                const totalDays = stage.endDate ? Math.max(1, diffDays(stage.endDate, stageStart)) : 1
                const elapsedDays = stage.endDate
                  ? Math.max(0, Math.min(totalDays, diffDays(today, stageStart)))
                  : 0
                const dateRate =
                  remainDays === null
                    ? 0
                    : remainDays <= 0
                      ? 100
                      : Math.min(100, Math.max(0, Math.round((elapsedDays / totalDays) * 100)))
                const dateStatusText =
                  remainDays === null
                    ? '未设日期'
                    : remainDays < 0
                      ? `逾期${Math.abs(remainDays)}天`
                      : remainDays === 0
                        ? '今日截止'
                        : `剩 ${remainDays}天`
                const isDateUrgent = remainDays !== null && remainDays <= 3
                const isStageDragging = draggedStageId === stage.id
                const stagePlacement = stageDropTarget?.id === stage.id ? stageDropTarget.placement : null

                return (
                  <div key={stage.id} className="relative">
                    {stagePlacement === 'before' ? (
                      <div className="pointer-events-none absolute -top-0.5 left-0 right-0 z-10 h-0.5 bg-accent-500" />
                    ) : null}

                    <div
                      draggable={Boolean(onMoveStage)}
                      onDragStart={(event) => {
                        if (!onMoveStage) return
                        event.stopPropagation()
                        setDraggedStageId(stage.id)
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('application/x-mind-stage', stage.id)
                      }}
                      onDragOver={(event) => {
                        if (!draggedStageId || draggedStageId === stage.id) return
                        event.preventDefault()
                        event.stopPropagation()
                        event.dataTransfer.dropEffect = 'move'
                        const rect = event.currentTarget.getBoundingClientRect()
                        const placement: 'before' | 'after' = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                        setStageDropTarget((prev) =>
                          prev?.id === stage.id && prev.placement === placement ? prev : { id: stage.id, placement },
                        )
                      }}
                      onDrop={(event) => {
                        if (!draggedStageId) return
                        event.preventDefault()
                        event.stopPropagation()
                        if (draggedStageId !== stage.id && onMoveStage) {
                          const rect = event.currentTarget.getBoundingClientRect()
                          const placement: 'before' | 'after' = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                          onMoveStage(draggedStageId, stage.id, placement)
                        }
                        setDraggedStageId(null)
                        setStageDropTarget(null)
                      }}
                      onDragEnd={(event) => {
                        event.stopPropagation()
                        setDraggedStageId(null)
                        setStageDropTarget(null)
                      }}
                      className={cn(
                        'group grid grid-cols-1 transition-colors hover:bg-navy-50/30 dark:hover:bg-ink-900/40 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]',
                        isStageDragging && 'opacity-50 ring-2 ring-inset ring-accent-400/60',
                      )}
                    >
                      {/* 子项目本体：拖拽手柄 + 名称 + 双进度条 */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenStage(stage)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            onOpenStage(stage)
                          }
                        }}
                        className={cn(
                          'relative flex cursor-pointer flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center',
                          onMoveStage && 'cursor-grab active:cursor-grabbing',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 sm:contents">
                          <div className="flex min-w-0 items-center gap-2 sm:contents">
                            {onMoveStage ? (
                              <div
                                title="拖动调整子项目顺序"
                                className="-ml-1 shrink-0 text-navy-300 transition-colors group-hover:text-navy-500 dark:text-ink-600 dark:group-hover:text-ink-300"
                              >
                                <GripVertical size={14} />
                              </div>
                            ) : null}

                            <div
                              title={stage.title}
                              className="flex min-w-0 items-center sm:w-24 sm:shrink-0 sm:justify-center sm:text-center"
                            >
                              <span className="line-clamp-2 text-[13.5px] font-bold leading-snug text-navy-900 dark:text-ink-50">
                                {stage.title}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-0.5 sm:hidden">
                            <IconButton
                              title="编辑子项目"
                              onClick={(event) => {
                                event.stopPropagation()
                                onEditStage(stage)
                              }}
                            >
                              <Pencil size={13} />
                            </IconButton>
                            <IconButton
                              title="删除子项目"
                              onClick={(event) => {
                                event.stopPropagation()
                                onDeleteStage(stage)
                              }}
                            >
                              <Trash2 size={13} />
                            </IconButton>
                          </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-center gap-2">
                            <Badge className="w-[98px] shrink-0 justify-center border-rose-300 bg-rose-50 px-1.5 py-0.5 font-mono text-[12px] font-extrabold text-rose-600 dark:border-rose-400/70 dark:bg-rose-500/20 dark:text-rose-300">
                              {stage.endDate || '未设日期'}
                            </Badge>
                            <Progress
                              value={dateRate}
                              className="h-1.5 flex-1"
                              barClassName={
                                remainDays !== null && remainDays <= 0
                                  ? 'bg-rose-600 dark:bg-rose-500'
                                  : 'bg-rose-400 dark:bg-rose-400'
                              }
                            />
                            <span
                              className={cn(
                                'w-[66px] shrink-0 text-right font-mono text-[11px]',
                                isDateUrgent
                                  ? 'font-semibold text-rose-600 dark:text-rose-300'
                                  : 'text-navy-500 dark:text-ink-300',
                              )}
                            >
                              {dateStatusText}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <Badge
                              className={cn(
                                'w-[98px] shrink-0 justify-center px-1.5 py-0.5 text-[12px] font-extrabold tracking-wide',
                                !palette.custom && palette.chipClass,
                              )}
                              style={
                                palette.custom
                                  ? {
                                      borderColor: withAlpha(palette.hex, '70'),
                                      backgroundColor: withAlpha(palette.hex, '1a'),
                                      color: palette.hex,
                                    }
                                  : undefined
                              }
                            >
                              项目进展
                            </Badge>
                            <Progress
                              value={stageRate}
                              className="h-1.5 flex-1"
                              barClassName={palette.barClass || undefined}
                              barStyle={palette.custom ? { background: palette.hex } : undefined}
                            />
                            <span className="w-[66px] shrink-0 text-right font-mono text-[11px] text-navy-500 dark:text-ink-300">
                              {doneStage}/{countedStage.length} ({stageRate}%)
                            </span>
                          </div>
                        </div>

                        <div className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-lg bg-white/95 px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 dark:bg-ink-900/95 sm:flex">
                          <IconButton
                            title="编辑子项目"
                            onClick={(event) => {
                              event.stopPropagation()
                              onEditStage(stage)
                            }}
                          >
                            <Pencil size={13} />
                          </IconButton>
                          <IconButton
                            title="删除子项目"
                            onClick={(event) => {
                              event.stopPropagation()
                              onDeleteStage(stage)
                            }}
                          >
                            <Trash2 size={13} />
                          </IconButton>
                        </div>
                      </div>

                      {/* 子项目右侧：任务上下滚动区（默认展示 2 条高度） */}
                      <div className="border-t border-navy-100/80 px-3 py-2.5 dark:border-ink-800/80 xl:border-l xl:border-t-0">
                        {renderTaskList(stageTasks, () => onOpenStage(stage))}
                      </div>
                    </div>

                    {stagePlacement === 'after' ? (
                      <div className="pointer-events-none absolute -bottom-0.5 left-0 right-0 z-10 h-0.5 bg-accent-500" />
                    ) : null}
                  </div>
                )
              })}

              {unstagedTasks.length > 0 ? (
                <div className="grid grid-cols-1 transition-colors hover:bg-navy-50/30 dark:hover:bg-ink-900/40 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={onOpenUnstaged}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onOpenUnstaged()
                      }
                    }}
                    className="flex cursor-pointer items-center gap-3 px-3.5 py-3"
                  >
                    <div className="w-20 shrink-0 text-center sm:w-24">
                      <span className="text-[13px] font-bold text-navy-600 dark:text-ink-200">
                        {stages.length > 0 ? '其他任务' : '全部任务'}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Progress
                          value={percent(
                            unstagedTasks.filter((t) => t.status === 'done').length,
                            unstagedTasks.filter((t) => t.status !== 'skipped').length,
                          )}
                          className="h-1.5 flex-1"
                          barClassName={palette.barClass || undefined}
                          barStyle={palette.custom ? { background: palette.hex } : undefined}
                        />
                        <span className="w-[66px] shrink-0 text-right font-mono text-[11px] text-navy-500 dark:text-ink-300">
                          {unstagedTasks.filter((t) => t.status === 'done').length}/
                          {unstagedTasks.filter((t) => t.status !== 'skipped').length}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-navy-100/80 px-3 py-2.5 dark:border-ink-800/80 xl:border-l xl:border-t-0">
                    {renderTaskList(unstagedTasks, onOpenUnstaged)}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {dropPlacement === 'after' ? (
        <div className="pointer-events-none absolute -bottom-0.5 left-0 right-0 z-20 h-1 bg-accent-500" />
      ) : null}
    </div>
  )
}
