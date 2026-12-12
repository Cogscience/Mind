import { FolderPlus, Pencil, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Project, Task, TaskDraft, TaskStatus } from '../types'
import { diffDays, relativeDayLabel, todayISO } from '../lib/date'
import { isCompletedExpired, projectBreakdown, projectCompletionSeries } from '../lib/stats'
import { cn, resolveProjectColor } from '../lib/utils'
import { useWorkspaceStore } from '../store/workspace'
import { PageHeader } from '../components/layout/PageHeader'
import { PROJECT_STATUS_LABEL, ProjectCard } from '../components/projects/ProjectCard'
import { ProjectEditorModal } from '../components/projects/ProjectEditorModal'
import { ProjectProgressRing } from '../components/projects/ProjectProgressRing'
import { ProgressSparkline } from '../components/projects/ProgressSparkline'
import { ProjectTaskRow } from '../components/projects/ProjectTaskRow'
import { TaskEditorModal } from '../components/tasks/TaskEditorModal'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import { Badge, Button, Card, Dot, EmptyState, Progress } from '../components/ui'

/** 「未归属项目」这一组的 key */
const UNASSIGNED = '__unassigned__'

const STATUS_WEIGHT: Record<TaskStatus, number> = {
  in_progress: 0,
  todo: 1,
  done: 2,
  skipped: 3,
}

export function TasksPage() {
  const projects = useWorkspaceStore((s) => s.projects)
  const tasks = useWorkspaceStore((s) => s.tasks)
  const deleteTask = useWorkspaceStore((s) => s.deleteTask)

  const [detailKey, setDetailKey] = useState<string | null>(null)
  const [taskEditorOpen, setTaskEditorOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [taskDefaults, setTaskDefaults] = useState<Partial<TaskDraft>>({})
  const [projectEditorOpen, setProjectEditorOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)

  const today = todayISO()

  // 完成超过 2 天的任务不再显示（数据保留，打卡历史与统计不受影响）
  const visibleTasks = useMemo(() => tasks.filter((task) => !isCompletedExpired(task, today)), [tasks, today])

  const projectIds = useMemo(() => new Set(projects.map((project) => project.id)), [projects])

  const groups = useMemo(() => {
    const sortTasks = (list: Task[]) =>
      [...list].sort((a, b) => {
        const weight = STATUS_WEIGHT[a.status] - STATUS_WEIGHT[b.status]
        if (weight !== 0) return weight
        const aDate = a.dueDate ?? a.scheduledDate ?? '9999-12-31'
        const bDate = b.dueDate ?? b.scheduledDate ?? '9999-12-31'
        if (aDate !== bDate) return aDate.localeCompare(bDate)
        return a.order - b.order
      })

    const list = projects.map((project) => ({
      key: project.id,
      project: project as Project | null,
      tasks: sortTasks(visibleTasks.filter((task) => task.projectId === project.id)),
    }))

    const orphans = visibleTasks.filter((task) => !task.projectId || !projectIds.has(task.projectId))
    if (orphans.length > 0) {
      list.push({ key: UNASSIGNED, project: null, tasks: sortTasks(orphans) })
    }
    return list
  }, [projects, visibleTasks, projectIds])

  const detailGroup = useMemo(
    () => (detailKey ? groups.find((group) => group.key === detailKey) ?? null : null),
    [detailKey, groups],
  )

  const detailBreakdown = useMemo(
    () => (detailGroup ? projectBreakdown(detailGroup.tasks, detailGroup.project?.id ?? null) : null),
    [detailGroup],
  )

  const detailSeries = useMemo(
    () => (detailGroup ? projectCompletionSeries(detailGroup.tasks, detailGroup.project?.id ?? null, 8) : []),
    [detailGroup],
  )

  const openTask = (task: Task | null, defaults: Partial<TaskDraft> = {}) => {
    setEditingTask(task)
    setTaskDefaults(defaults)
    setTaskEditorOpen(true)
  }

  const openProject = (project: Project | null) => {
    setEditingProject(project)
    setProjectEditorOpen(true)
  }

  const detailPalette = resolveProjectColor(detailGroup?.project?.color ?? 'slate')
  const detailCounted = detailBreakdown ? detailBreakdown.total - detailBreakdown.skipped : 0
  const detailOverdue =
    Boolean(detailGroup?.project?.deadline) && diffDays(detailGroup!.project!.deadline as string, today) < 0

  return (
    <>
      <PageHeader
        title="任务管理"
        description={`共 ${projects.length} 个项目、${visibleTasks.length} 条任务`}
        actions={
          <>
            <Button onClick={() => openProject(null)}>
              <FolderPlus size={14} />
              新建项目
            </Button>
            <Button variant="primary" onClick={() => openTask(null)}>
              <Plus size={14} />
              新建任务
            </Button>
          </>
        }
      />

      {projects.length === 0 && groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderPlus size={22} />}
            title="还没有项目"
            description="先建一个项目（比如「脑电微状态分析」），再把任务挂上去，就能看到进度条一点点往上走了。"
            action={
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => openProject(null)}>
                  <FolderPlus size={14} />
                  新建项目
                </Button>
                <Button onClick={() => openTask(null)}>
                  <Plus size={14} />
                  新建任务
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {groups.map((group) => (
            <ProjectCard
              key={group.key}
              project={group.project}
              tasks={group.tasks}
              onOpenDetail={() => setDetailKey(group.key)}
              onEditProject={(project) => openProject(project)}
              onCreateTask={(projectId) => openTask(null, { projectId })}
            />
          ))}
        </div>
      )}

      {/* 项目详情弹窗：查看项目完整信息、近 8 周进度趋势与该项目下全部任务 */}
      <Modal
        open={Boolean(detailGroup)}
        title={detailGroup?.project ? detailGroup.project.name : '未归属项目'}
        subtitle={detailGroup?.project?.description || undefined}
        onClose={() => setDetailKey(null)}
        width="max-w-4xl"
        footer={
          detailGroup ? (
            <>
              {detailGroup.project ? (
                <Button onClick={() => openProject(detailGroup.project)}>
                  <Pencil size={13} />
                  编辑项目
                </Button>
              ) : null}
              <Button variant="primary" onClick={() => openTask(null, { projectId: detailGroup.project?.id ?? null })}>
                <Plus size={13} />
                新建任务
              </Button>
            </>
          ) : null
        }
      >
        {detailGroup && detailBreakdown ? (
          <div className="space-y-4">
            {/* 项目进度概览 */}
            <div className="flex flex-col gap-4 rounded-2xl border border-navy-100 bg-navy-50/40 p-4 dark:border-ink-800 dark:bg-ink-900/40 md:flex-row md:items-center">
              <div className="flex items-center gap-4 md:flex-1">
                <ProjectProgressRing value={detailBreakdown.rate} color={detailGroup.project?.color ?? 'slate'} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Dot style={{ background: detailPalette.hex }} />
                    {detailGroup.project?.code ? (
                      <Badge className="border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                        {detailGroup.project.code}
                      </Badge>
                    ) : null}
                    {detailGroup.project ? (
                      <Badge className="border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-100">
                        {PROJECT_STATUS_LABEL[detailGroup.project.status]}
                      </Badge>
                    ) : null}
                    {detailGroup.project?.deadline ? (
                      <Badge
                        className={cn(
                          'border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300',
                          detailOverdue &&
                            'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
                        )}
                      >
                        截止 {relativeDayLabel(detailGroup.project.deadline)}
                      </Badge>
                    ) : null}
                    {detailGroup.project?.tags.map((tag) => (
                      <Badge
                        key={tag}
                        className="border-navy-100 bg-white text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300"
                      >
                        {tag}
                      </Badge>
                    ))}
                  </div>

                  <div className="mt-2.5 flex items-center gap-3">
                    <Progress
                      value={detailBreakdown.rate}
                      className="h-1.5 flex-1"
                      barClassName={detailPalette.barClass || undefined}
                      barStyle={detailPalette.custom ? { background: detailPalette.hex } : undefined}
                    />
                    <span className="shrink-0 font-mono text-[12px] text-navy-600 dark:text-ink-200">
                      完成 {detailBreakdown.done}/{detailCounted || 0} ({detailBreakdown.rate}%)
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-navy-400">
                    <span>已完成 {detailBreakdown.done}</span>
                    <span>进行中 {detailBreakdown.inProgress}</span>
                    <span>待开始 {detailBreakdown.todo}</span>
                    {detailBreakdown.skipped > 0 ? <span>已跳过 {detailBreakdown.skipped}</span> : null}
                  </div>
                </div>
              </div>

              <div className="w-full shrink-0 md:w-[190px]">
                <p className="text-[11px] text-navy-400">近 8 周累计完成</p>
                {detailSeries.some((point) => point.cumulative > 0) ? (
                  <ProgressSparkline
                    points={detailSeries.map((point) => point.cumulative)}
                    color={detailGroup.project?.color ?? 'slate'}
                    height={52}
                  />
                ) : (
                  <div className="flex h-[52px] items-center justify-center rounded-lg border border-dashed border-navy-100 text-[11px] text-navy-300 dark:border-ink-800 dark:text-ink-600">
                    暂无完成记录
                  </div>
                )}
                <p className="mt-0.5 font-mono text-[11px] text-navy-400">
                  本周 +{detailSeries[detailSeries.length - 1]?.completed ?? 0} · 累计{' '}
                  {detailSeries[detailSeries.length - 1]?.cumulative ?? 0}
                </p>
              </div>
            </div>

            {/* 任务列表 */}
            <div>
              {detailGroup.tasks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-navy-200 py-8 text-center text-[12.5px] text-navy-400 dark:border-ink-700">
                  这个项目还没有任务，点击下方「新建任务」添加第一条吧
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="hidden grid-cols-[34px_minmax(0,1.9fr)_104px_104px_minmax(0,1.1fr)_64px] gap-3 px-3 pb-1 text-[11px] text-navy-400 md:grid">
                    <span />
                    <span>任务</span>
                    <span>状态</span>
                    <span>截止</span>
                    <span>备注</span>
                    <span className="text-right">操作</span>
                  </div>
                  {detailGroup.tasks.map((task) => (
                    <ProjectTaskRow
                      key={task.id}
                      task={task}
                      onEdit={(t) => openTask(t)}
                      onDelete={(t) => setPendingDelete(t)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <TaskEditorModal
        open={taskEditorOpen}
        task={editingTask}
        defaults={taskDefaults}
        onClose={() => setTaskEditorOpen(false)}
      />
      <ProjectEditorModal
        open={projectEditorOpen}
        project={editingProject}
        onClose={() => setProjectEditorOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="删除任务"
        description={`确认删除「${pendingDelete?.title ?? ''}」？可用侧边栏「撤销」恢复。`}
        danger
        confirmText="删除"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteTask(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </>
  )
}
