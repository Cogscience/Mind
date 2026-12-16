import { CalendarRange, ChevronRight, FolderKanban, GripVertical, Layers, Pencil, Trash2 } from 'lucide-react'
import { useMemo, useState, type DragEvent } from 'react'
import type { Project, ProjectStage, Task } from '../../types'
import { diffDays, relativeDayLabel, todayISO, toLocalDate } from '../../lib/date'
import { projectBreakdown } from '../../lib/stats'
import { cn, percent, resolveProjectColor, withAlpha } from '../../lib/utils'
import { Badge, Card, Dot, IconButton, Progress } from '../ui'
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

/**
 * 单个项目整行卡片：
 * 左侧展示项目总进度与信息，右侧展示该项目的子项目列表（每个子项目带进度条与起止日期），
 * 点击任意子项目即可打开该子项目详情并管理其下任务。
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
  isDragging?: boolean
  dropPlacement?: 'before' | 'after' | null
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void
  onDrop?: (event: DragEvent<HTMLDivElement>) => void
  onDragEnd?: () => void
}) {
  const today = todayISO()
  const [draggedStageId, setDraggedStageId] = useState<string | null>(null)
  const [stageDropTarget, setStageDropTarget] = useState<{ id: string; placement: 'before' | 'after' } | null>(null)
  const breakdown = useMemo(() => projectBreakdown(tasks, project?.id ?? null), [tasks, project?.id])
  const palette = resolveProjectColor(project?.color ?? 'slate')
  const counted = breakdown.total - breakdown.skipped
  const overdueDeadline = Boolean(project?.deadline) && diffDays(project!.deadline as string, today) < 0

  const stageIds = useMemo(() => new Set(stages.map((s) => s.id)), [stages])
  const unstagedTasks = useMemo(
    () => tasks.filter((t) => !t.stageId || !stageIds.has(t.stageId)),
    [tasks, stageIds],
  )
  const unstagedCounted = unstagedTasks.filter((t) => t.status !== 'skipped')
  const unstagedDone = unstagedCounted.filter((t) => t.status === 'done').length
  const unstagedRate = percent(unstagedDone, unstagedCounted.length)

  return (
    <div
      draggable={Boolean(project)}
      onDragStart={project ? onDragStart : undefined}
      onDragOver={project ? onDragOver : undefined}
      onDrop={project ? onDrop : undefined}
      onDragEnd={project ? onDragEnd : undefined}
      className="relative"
    >
      {dropPlacement === 'before' ? (
        <div className="pointer-events-none absolute -top-2.5 left-2 right-2 z-10 h-1 rounded-full bg-accent-500 shadow-sm" />
      ) : null}
      <Card
        padded={false}
        className={cn(
          'overflow-hidden transition-all',
          project && 'cursor-grab active:cursor-grabbing',
          isDragging && 'scale-[0.99] opacity-50 ring-2 ring-accent-400/60',
        )}
      >
        <div className="grid grid-cols-1 divide-y divide-navy-100/80 dark:divide-ink-800/80 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* 左侧：项目总览 */}
          <div className="flex items-center gap-3 p-4 lg:col-span-5">
            {project ? (
              <div
                title="拖动调整项目顺序"
                className="-ml-1 shrink-0 text-navy-300 transition-colors hover:text-navy-500 dark:text-ink-600 dark:hover:text-ink-300"
              >
                <GripVertical size={16} />
              </div>
            ) : null}
            <div className="flex min-w-0 flex-1 items-start gap-4">
              <div className="shrink-0 pt-0.5">
                <ProjectProgressRing value={breakdown.rate} color={project?.color ?? 'slate'} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Dot style={{ background: palette.hex }} />
                    <h3 className="truncate text-[15px] font-bold text-navy-900 dark:text-ink-50">
                      {project ? project.name : '未归属项目'}
                    </h3>
                    {project?.code ? (
                      <Badge className="border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                        {project.code}
                      </Badge>
                    ) : null}
                    {project && (project.startDate || project.deadline) ? (
                      <Badge
                        className={cn(
                          'border-navy-100 bg-white font-mono text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300',
                          overdueDeadline &&
                            'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
                        )}
                      >
                        <CalendarRange size={11} />
                        {project.startDate && project.deadline
                          ? `${project.startDate} ~ ${project.deadline}`
                          : project.startDate
                            ? `始于 ${project.startDate}`
                            : `截止 ${relativeDayLabel(project.deadline as string)}`}
                      </Badge>
                    ) : null}
                  </div>

                  {project && onEditProject ? (
                    <IconButton
                      title="编辑项目"
                      className="-mr-1 -mt-1 shrink-0"
                      onClick={() => onEditProject(project)}
                    >
                      <Pencil size={14} />
                    </IconButton>
                  ) : null}
                </div>

                {project?.description ? (
                  <p className="mt-1 line-clamp-2 text-[12px] text-navy-400">{project.description}</p>
                ) : null}

                <div className="mt-3 flex items-center gap-2.5">
                  <Progress
                    value={breakdown.rate}
                    className="h-1.5 flex-1"
                    barClassName={palette.barClass || undefined}
                    barStyle={palette.custom ? { background: palette.hex } : undefined}
                  />
                  <span className="shrink-0 font-mono text-[11.5px] text-navy-500 dark:text-ink-300">
                    {breakdown.done}/{counted || 0}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-navy-400">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent-500" />
                      已完成 {breakdown.done}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-navy-300" />
                      待办 {breakdown.todo + breakdown.inProgress}
                    </span>
                  </div>

                  {project && onCreateStage ? (
                    <IconButton
                      title="新建子项目"
                      className="-mr-1 shrink-0"
                      onClick={() => onCreateStage(project.id)}
                    >
                      <Layers size={14} />
                    </IconButton>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* 右侧：子项目列表（每个子项目带进度条 + 起止日期，点击进入子项目详情） */}
          <div className="flex flex-col justify-center gap-2 bg-navy-50/25 p-3.5 dark:bg-canvas-dark/50 lg:col-span-7">
            {stages.length === 0 && unstagedTasks.length === 0 ? (
              <div className="flex h-full min-h-[92px] items-center justify-center rounded-xl border border-dashed border-navy-200/80 px-4 py-4 text-center dark:border-ink-700/80">
                <p className="text-[12px] text-navy-400 dark:text-ink-300">暂无子项目</p>
              </div>
            ) : (
            <div className="space-y-2">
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
                      <div className="pointer-events-none absolute -top-1.5 left-2 right-2 z-10 h-0.5 rounded-full bg-accent-500" />
                    ) : null}
                    <div
                      draggable={Boolean(onMoveStage)}
                      role="button"
                      tabIndex={0}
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
                      onClick={() => onOpenStage(stage)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onOpenStage(stage)
                        }
                      }}
                      className={cn(
                        'group flex cursor-pointer items-center gap-3 rounded-xl border border-navy-100 bg-white px-3 py-2.5 transition-all hover:border-accent-300 hover:shadow-sm dark:border-ink-700/80 dark:bg-ink-900 dark:hover:border-accent-500/70 dark:hover:bg-ink-800/85',
                        onMoveStage && 'cursor-grab active:cursor-grabbing',
                        isStageDragging && 'scale-[0.99] opacity-50 ring-2 ring-accent-400/60',
                      )}
                    >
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
                        className="flex w-20 shrink-0 items-center justify-center text-center sm:w-24"
                      >
                        <span className="line-clamp-2 text-[13.5px] font-bold leading-snug text-navy-900 dark:text-ink-50">
                          {stage.title}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-center gap-2.5">
                          <Badge className="w-[104px] shrink-0 justify-center border-rose-300 bg-rose-50 px-2 py-0.5 font-mono text-[12.5px] font-extrabold text-rose-600 dark:border-rose-400/70 dark:bg-rose-500/20 dark:text-rose-300">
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
                              'w-[72px] shrink-0 text-right font-mono text-[11px]',
                              isDateUrgent
                                ? 'font-semibold text-rose-600 dark:text-rose-300'
                                : 'text-navy-500 dark:text-ink-300',
                            )}
                          >
                            {dateStatusText}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <Badge
                            className={cn(
                              'w-[104px] shrink-0 justify-center px-2 py-0.5 text-[12.5px] font-extrabold tracking-wide',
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
                          <span className="w-[72px] shrink-0 text-right font-mono text-[11px] text-navy-500 dark:text-ink-300">
                            {doneStage}/{countedStage.length} ({stageRate}%)
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <IconButton
                          title="编辑子项目"
                          className="opacity-0 transition-opacity group-hover:opacity-100"
                          onClick={(event) => {
                            event.stopPropagation()
                            onEditStage(stage)
                          }}
                        >
                          <Pencil size={13} />
                        </IconButton>
                        <IconButton
                          title="删除子项目"
                          className="opacity-0 transition-opacity group-hover:opacity-100"
                          onClick={(event) => {
                            event.stopPropagation()
                            onDeleteStage(stage)
                          }}
                        >
                          <Trash2 size={13} />
                        </IconButton>
                        <ChevronRight
                          size={15}
                          className="ml-0.5 text-navy-300 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-600 dark:text-ink-500"
                        />
                      </div>
                    </div>
                    {stagePlacement === 'after' ? (
                      <div className="pointer-events-none absolute -bottom-1.5 left-2 right-2 z-10 h-0.5 rounded-full bg-accent-500" />
                    ) : null}
                  </div>
                )
              })}

              {/* 若存在未归属子项目的任务，也以同样进度条样式展示，点击可查看和新建任务 */}
              {unstagedTasks.length > 0 ? (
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
                  className="group flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-navy-200 bg-white/80 px-3.5 py-2.5 transition-all hover:border-accent-300 hover:bg-white dark:border-ink-700 dark:bg-ink-900/75 dark:hover:border-accent-500/70 dark:hover:bg-ink-800/80"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <FolderKanban size={13} className="shrink-0 text-navy-400" />
                      <span className="text-[13px] font-semibold text-navy-700 dark:text-ink-200">
                        {project ? '其他任务（未归属子项目）' : '未归属项目的任务'}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <Progress
                        value={unstagedRate}
                        className="h-1.5 flex-1"
                        barClassName={palette.barClass || undefined}
                        barStyle={palette.custom ? { background: palette.hex } : undefined}
                      />
                      <span className="shrink-0 font-mono text-[11px] text-navy-500 dark:text-ink-300">
                        {unstagedDone}/{unstagedCounted.length} ({unstagedRate}%)
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={15}
                    className="shrink-0 text-navy-300 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-600 dark:text-ink-500"
                  />
                </div>
              ) : null}
            </div>
          )}
        </div>
        </div>
      </Card>
      {dropPlacement === 'after' ? (
        <div className="pointer-events-none absolute -bottom-2.5 left-2 right-2 z-10 h-1 rounded-full bg-accent-500 shadow-sm" />
      ) : null}
    </div>
  )
}
