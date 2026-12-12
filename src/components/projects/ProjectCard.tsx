import { CalendarRange, ChevronRight, FolderKanban, GripVertical, Layers, Pencil, Trash2 } from 'lucide-react'
import { useMemo, type DragEvent } from 'react'
import type { Project, ProjectStage, Task } from '../../types'
import { diffDays, relativeDayLabel, todayISO } from '../../lib/date'
import { projectBreakdown } from '../../lib/stats'
import { cn, percent, resolveProjectColor } from '../../lib/utils'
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
      tone: 'border-navy-200 bg-navy-50 text-navy-500 dark:border-ink-700 dark:bg-ink-800 dark:text-ink-300',
    }
  }
  if (stage.startDate && today < stage.startDate) {
    return {
      label: '未开始',
      tone: 'border-gold-200 bg-gold-50 text-gold-700 dark:border-gold-800 dark:bg-gold-900/30 dark:text-gold-200',
    }
  }
  return {
    label: '进行中',
    tone: 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200',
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
  onEditProject?: (project: Project) => void
  isDragging?: boolean
  dropPlacement?: 'before' | 'after' | null
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void
  onDrop?: (event: DragEvent<HTMLDivElement>) => void
  onDragEnd?: () => void
}) {
  const today = todayISO()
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
                    {project ? (
                      <Badge
                        className={
                          project.status === 'active'
                            ? 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-100'
                            : 'border-navy-100 bg-white text-navy-400 dark:border-ink-800 dark:bg-ink-900'
                        }
                      >
                        {PROJECT_STATUS_LABEL[project.status]}
                      </Badge>
                    ) : null}
                    {project?.deadline ? (
                      <Badge
                        className={cn(
                          'border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300',
                          overdueDeadline &&
                            'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
                        )}
                      >
                        截止 {relativeDayLabel(project.deadline)}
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
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-gold-400" />
                      进行中 {breakdown.inProgress}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-navy-300" />
                      待开始 {breakdown.todo}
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
          <div className="flex flex-col justify-center gap-2 bg-navy-50/25 p-3.5 dark:bg-ink-900/25 lg:col-span-7">
            {stages.length === 0 && unstagedTasks.length === 0 ? (
              <div className="flex h-full min-h-[92px] items-center justify-center rounded-xl border border-dashed border-navy-200/80 px-4 py-4 text-center dark:border-ink-800">
                <p className="text-[12px] text-navy-400">暂无子项目</p>
              </div>
            ) : (
            <div className="space-y-2">
              {stages.map((stage) => {
                const stageTasks = tasks.filter((t) => t.stageId === stage.id)
                const countedStage = stageTasks.filter((t) => t.status !== 'skipped')
                const doneStage = countedStage.filter((t) => t.status === 'done').length
                const stageRate = percent(doneStage, countedStage.length)
                const statusMeta = stageTimeStatus(stage, today)

                return (
                  <div
                    key={stage.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenStage(stage)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onOpenStage(stage)
                      }
                    }}
                    className="group flex cursor-pointer items-center gap-3 rounded-xl border border-navy-100 bg-white px-3.5 py-2.5 transition-all hover:border-accent-300 hover:shadow-sm dark:border-ink-800 dark:bg-ink-950/80 dark:hover:border-accent-700"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13.5px] font-bold text-navy-900 dark:text-ink-50">
                          {stage.title}
                        </span>
                        <Badge className="border-navy-100 bg-navy-50/70 font-mono text-[10.5px] text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                          <CalendarRange size={10} />
                          {stage.startDate} ~ {stage.endDate}
                        </Badge>
                        <Badge className={statusMeta.tone}>{statusMeta.label}</Badge>
                      </div>

                      <div className="mt-2 flex items-center gap-2.5">
                        <Progress
                          value={stageRate}
                          className="h-1.5 flex-1"
                          barClassName={palette.barClass || undefined}
                          barStyle={palette.custom ? { background: palette.hex } : undefined}
                        />
                        <span className="shrink-0 font-mono text-[11px] text-navy-500 dark:text-ink-300">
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
                  className="group flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-navy-200 bg-white/80 px-3.5 py-2.5 transition-all hover:border-accent-300 hover:bg-white dark:border-ink-700 dark:bg-ink-950/50 dark:hover:border-accent-700"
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
