import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { useMemo } from 'react'
import type { Project, Task } from '../../types'
import { relativeDayLabel, todayISO, diffDays } from '../../lib/date'
import { projectBreakdown, projectCompletionSeries } from '../../lib/stats'
import { cn, resolveProjectColor } from '../../lib/utils'
import { Badge, Button, Card, Dot, IconButton, Progress } from '../ui'
import { ProjectProgressRing } from './ProjectProgressRing'
import { ProgressSparkline } from './ProgressSparkline'
import { ProjectTaskRow } from './ProjectTaskRow'

const STATUS_LABEL: Record<Project['status'], string> = {
  active: '进行中',
  paused: '已暂停',
  archived: '已归档',
}

/** 单个项目卡片：折叠时只留进度，展开后是该项目下的任务清单 */
export function ProjectCard({
  project,
  tasks,
  collapsed,
  onToggleCollapse,
  onEditProject,
  onEditTask,
  onDeleteTask,
  onCreateTask,
}: {
  /** null 表示「未归属项目」那一组 */
  project: Project | null
  tasks: Task[]
  collapsed: boolean
  onToggleCollapse: () => void
  onEditProject?: (project: Project) => void
  onEditTask: (task: Task) => void
  onDeleteTask: (task: Task) => void
  onCreateTask: (projectId: string | null) => void
}) {
  const allTasks = useMemo(() => tasks, [tasks])
  const breakdown = useMemo(() => projectBreakdown(allTasks, project?.id ?? null), [allTasks, project?.id])
  const series = useMemo(
    () => projectCompletionSeries(allTasks, project?.id ?? null, 8),
    [allTasks, project?.id],
  )
  const palette = resolveProjectColor(project?.color ?? 'slate')
  const counted = breakdown.total - breakdown.skipped
  const overdueDeadline = Boolean(project?.deadline) && diffDays(project!.deadline as string, todayISO()) < 0

  return (
    <Card padded={false} className="overflow-hidden">
      <div
        role="button"
        tabIndex={0}
        onClick={onToggleCollapse}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onToggleCollapse()
          }
        }}
        className="flex cursor-pointer items-center gap-4 p-4 transition-colors hover:bg-navy-50/40 dark:hover:bg-ink-900/40"
      >
        <ProjectProgressRing value={breakdown.rate} color={project?.color ?? 'slate'} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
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
              <Badge className={project.status === 'active' ? 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-100' : 'border-navy-100 bg-white text-navy-400 dark:border-ink-800 dark:bg-ink-900'}>
                {STATUS_LABEL[project.status]}
              </Badge>
            ) : null}
            {project?.deadline ? (
              <Badge
                className={cn(
                  'border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300',
                  overdueDeadline && 'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
                )}
              >
                截止 {relativeDayLabel(project.deadline)}
              </Badge>
            ) : null}
            {project?.tags.map((tag) => (
              <Badge key={tag} className="border-navy-100 bg-navy-50 text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                {tag}
              </Badge>
            ))}
          </div>

          {project?.description ? (
            <p className="mt-1 truncate text-[12px] text-navy-400">{project.description}</p>
          ) : null}

          <div className="mt-2 flex items-center gap-3">
            <Progress
              value={breakdown.rate}
              className="h-1.5 flex-1"
              barClassName={palette.barClass || undefined}
              barStyle={palette.custom ? { background: palette.hex } : undefined}
            />
            <span className="shrink-0 font-mono text-[11.5px] text-navy-500 dark:text-ink-300">
              完成 {breakdown.done}/{counted || 0}
            </span>
            <span className="shrink-0 font-mono text-[11.5px] text-navy-400">{breakdown.rate}%</span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-navy-400">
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
            {breakdown.skipped > 0 ? (
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-danger-300" />
                已跳过 {breakdown.skipped}
              </span>
            ) : null}
          </div>
        </div>

        <div className="hidden w-[190px] shrink-0 lg:block">
          <p className="text-[11px] text-navy-400">近 8 周累计完成</p>
          {series.some((point) => point.cumulative > 0) ? (
            <ProgressSparkline
              points={series.map((point) => point.cumulative)}
              color={project?.color ?? 'slate'}
              height={52}
            />
          ) : (
            <div className="flex h-[52px] items-center justify-center rounded-lg border border-dashed border-navy-100 text-[11px] text-navy-300 dark:border-ink-800 dark:text-ink-600">
              暂无完成记录
            </div>
          )}
          <p className="mt-0.5 font-mono text-[11px] text-navy-400">
            本周 +{series[series.length - 1]?.completed ?? 0} · 累计 {series[series.length - 1]?.cumulative ?? 0}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {project && onEditProject ? (
            <IconButton
              title="编辑项目"
              onClick={(event) => {
                event.stopPropagation()
                onEditProject(project)
              }}
            >
              <Pencil size={15} />
            </IconButton>
          ) : null}
          <IconButton
            title={collapsed ? '展开任务' : '收起任务'}
            onClick={(event) => {
              event.stopPropagation()
              onToggleCollapse()
            }}
          >
            <ChevronDown size={17} className={cn('transition-transform duration-200', collapsed && '-rotate-90')} />
          </IconButton>
        </div>
      </div>

      {collapsed ? (
        <div className="flex items-center gap-2 border-t border-navy-50 px-4 py-2 text-[11.5px] text-navy-400 dark:border-ink-800">
          <span>已收起，只显示项目进度</span>
          <span className="text-navy-300 dark:text-ink-600">·</span>
          <span>点击卡片任意位置展开 {breakdown.total} 条任务</span>
        </div>
      ) : (
        <div className="border-t border-navy-50 bg-navy-50/30 p-3 dark:border-ink-800 dark:bg-ink-900/20">
          {allTasks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-navy-200 py-5 text-center text-[12px] text-navy-400 dark:border-ink-700">
              这个项目还没有任务，添加第一条吧
            </p>
          ) : (
            <div className="space-y-2">
              <div className="hidden grid-cols-[34px_minmax(0,1.9fr)_104px_104px_minmax(0,1.1fr)_64px] gap-3 px-3 pb-1 text-[11px] text-navy-400 xl:grid">
                <span />
                <span>任务</span>
                <span>状态</span>
                <span>截止</span>
                <span>备注</span>
                <span className="text-right">操作</span>
              </div>
              {allTasks.map((task) => (
                <ProjectTaskRow key={task.id} task={task} onEdit={onEditTask} onDelete={onDeleteTask} />
              ))}
            </div>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="mt-2"
            onClick={() => onCreateTask(project?.id ?? null)}
          >
            <Plus size={13} />
            在{project ? `「${project.name}」` : '未归属项目'}下新建任务
          </Button>
        </div>
      )}
    </Card>
  )
}

