import { ArrowRight, Pencil, Plus } from 'lucide-react'
import { useMemo } from 'react'
import type { Project, Task } from '../../types'
import { relativeDayLabel, todayISO, diffDays } from '../../lib/date'
import { projectBreakdown, projectCompletionSeries } from '../../lib/stats'
import { cn, resolveProjectColor } from '../../lib/utils'
import { Badge, Button, Card, Dot, IconButton, Progress } from '../ui'
import { ProjectProgressRing } from './ProjectProgressRing'

export const PROJECT_STATUS_LABEL: Record<Project['status'], string> = {
  active: '进行中',
  paused: '已暂停',
  archived: '已归档',
}

/** 单个项目卡片（2 列网格紧凑展示，任务不直接展开，点击「项目详情」弹窗查看全部任务与详情） */
export function ProjectCard({
  project,
  tasks,
  stageCount = 0,
  onOpenDetail,
  onEditProject,
  onCreateTask,
}: {
  /** null 表示「未归属项目」那一组 */
  project: Project | null
  tasks: Task[]
  stageCount?: number
  onOpenDetail: () => void
  onEditProject?: (project: Project) => void
  onCreateTask: (projectId: string | null) => void
}) {
  const breakdown = useMemo(() => projectBreakdown(tasks, project?.id ?? null), [tasks, project?.id])
  const series = useMemo(
    () => projectCompletionSeries(tasks, project?.id ?? null, 8),
    [tasks, project?.id],
  )
  const palette = resolveProjectColor(project?.color ?? 'slate')
  const counted = breakdown.total - breakdown.skipped
  const overdueDeadline = Boolean(project?.deadline) && diffDays(project!.deadline as string, todayISO()) < 0
  const weekCompleted = series[series.length - 1]?.completed ?? 0

  return (
    <Card padded={false} className="flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <div className="flex flex-1 items-start gap-4 p-4">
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
                onClick={(event) => {
                  event.stopPropagation()
                  onEditProject(project)
                }}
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

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-navy-400">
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
            {stageCount > 0 ? <span className="text-navy-500 dark:text-ink-300">{stageCount} 个子项目</span> : null}
            {weekCompleted > 0 ? <span className="font-mono text-accent-600 dark:text-accent-300">本周 +{weekCompleted}</span> : null}
          </div>
        </div>
      </div>

      {/* 底部操作条：左侧快捷新建任务，右侧「项目详情」按钮 */}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-navy-50 bg-navy-50/30 px-4 py-2.5 dark:border-ink-800 dark:bg-ink-900/30">
        <Button size="xs" variant="ghost" onClick={() => onCreateTask(project?.id ?? null)}>
          <Plus size={12} />
          新建任务
        </Button>

        <Button size="sm" variant="soft" onClick={onOpenDetail}>
          项目详情
          <ArrowRight size={13} />
        </Button>
      </div>
    </Card>
  )
}
