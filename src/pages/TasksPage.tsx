import { CalendarRange, ChevronDown, FolderPlus, Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Project, ProjectStage, Task, TaskDraft, TaskStatus } from '../types'
import { addDays, diffDays, relativeDayLabel, todayISO } from '../lib/date'
import { isCompletedExpired, projectBreakdown, projectCompletionSeries } from '../lib/stats'
import { cn, percent, resolveProjectColor } from '../lib/utils'
import { useWorkspaceStore } from '../store/workspace'
import { PageHeader } from '../components/layout/PageHeader'
import { PROJECT_STATUS_LABEL, ProjectCard } from '../components/projects/ProjectCard'
import { ProjectEditorModal } from '../components/projects/ProjectEditorModal'
import { ProjectProgressRing } from '../components/projects/ProjectProgressRing'
import { ProgressSparkline } from '../components/projects/ProgressSparkline'
import { ProjectTaskRow } from '../components/projects/ProjectTaskRow'
import { TaskEditorModal } from '../components/tasks/TaskEditorModal'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import { Badge, Button, Card, Dot, EmptyState, IconButton, Progress } from '../components/ui'
import { Field, TextArea, TextInput } from '../components/ui/form'

/** 「未归属项目」这一组的 key */
const UNASSIGNED = '__unassigned__'

const STATUS_WEIGHT: Record<TaskStatus, number> = {
  in_progress: 0,
  todo: 1,
  done: 2,
  skipped: 3,
}

function stageTimeStatus(stage: ProjectStage, today: string): { label: string; tone: string } {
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

export function TasksPage() {
  const projects = useWorkspaceStore((s) => s.projects)
  const projectStages = useWorkspaceStore((s) => s.projectStages)
  const tasks = useWorkspaceStore((s) => s.tasks)
  const deleteTask = useWorkspaceStore((s) => s.deleteTask)
  const createProjectStage = useWorkspaceStore((s) => s.createProjectStage)
  const updateProjectStage = useWorkspaceStore((s) => s.updateProjectStage)
  const deleteProjectStage = useWorkspaceStore((s) => s.deleteProjectStage)

  const [detailKey, setDetailKey] = useState<string | null>(null)
  const [collapsedStages, setCollapsedStages] = useState<Record<string, boolean>>({})
  const [taskEditorOpen, setTaskEditorOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [taskDefaults, setTaskDefaults] = useState<Partial<TaskDraft>>({})
  const [projectEditorOpen, setProjectEditorOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)

  // 项目进展新建 / 编辑弹窗状态
  const [stageModalOpen, setStageModalOpen] = useState(false)
  const [editingStage, setEditingStage] = useState<ProjectStage | null>(null)
  const [stageForm, setStageForm] = useState({
    projectId: '',
    title: '',
    startDate: todayISO(),
    endDate: addDays(todayISO(), 7),
    description: '',
  })
  const [pendingDeleteStage, setPendingDeleteStage] = useState<ProjectStage | null>(null)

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
      stages: projectStages
        .filter((stage) => stage.projectId === project.id)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.order - b.order),
      tasks: sortTasks(visibleTasks.filter((task) => task.projectId === project.id)),
    }))

    const orphans = visibleTasks.filter((task) => !task.projectId || !projectIds.has(task.projectId))
    if (orphans.length > 0) {
      list.push({ key: UNASSIGNED, project: null, stages: [], tasks: sortTasks(orphans) })
    }
    return list
  }, [projects, projectStages, visibleTasks, projectIds])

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

  const openCreateStage = (projectId: string) => {
    setEditingStage(null)
    setStageForm({
      projectId,
      title: '',
      startDate: today,
      endDate: addDays(today, 7),
      description: '',
    })
    setStageModalOpen(true)
  }

  const openEditStage = (stage: ProjectStage) => {
    setEditingStage(stage)
    setStageForm({
      projectId: stage.projectId,
      title: stage.title,
      startDate: stage.startDate,
      endDate: stage.endDate,
      description: stage.description,
    })
    setStageModalOpen(true)
  }

  const invalidStageRange = Boolean(stageForm.startDate && stageForm.endDate && stageForm.endDate < stageForm.startDate)

  const submitStage = () => {
    if (!stageForm.title.trim() || !stageForm.startDate || !stageForm.endDate || invalidStageRange) return
    if (editingStage) {
      updateProjectStage(editingStage.id, {
        title: stageForm.title.trim(),
        startDate: stageForm.startDate,
        endDate: stageForm.endDate,
        description: stageForm.description.trim(),
      })
    } else {
      createProjectStage({
        projectId: stageForm.projectId,
        title: stageForm.title.trim(),
        startDate: stageForm.startDate,
        endDate: stageForm.endDate,
        description: stageForm.description.trim(),
      })
    }
    setStageModalOpen(false)
    setEditingStage(null)
  }

  const detailPalette = resolveProjectColor(detailGroup?.project?.color ?? 'slate')
  const detailCounted = detailBreakdown ? detailBreakdown.total - detailBreakdown.skipped : 0
  const detailOverdue =
    Boolean(detailGroup?.project?.deadline) && diffDays(detailGroup!.project!.deadline as string, today) < 0

  const detailStageIds = useMemo(
    () => new Set((detailGroup?.stages ?? []).map((stage) => stage.id)),
    [detailGroup],
  )
  const detailUnstagedTasks = useMemo(
    () => (detailGroup ? detailGroup.tasks.filter((task) => !task.stageId || !detailStageIds.has(task.stageId)) : []),
    [detailGroup, detailStageIds],
  )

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
              stageCount={group.stages.length}
              onOpenDetail={() => setDetailKey(group.key)}
              onEditProject={(project) => openProject(project)}
              onCreateTask={(projectId) => openTask(null, { projectId })}
            />
          ))}
        </div>
      )}

      {/* 项目详情弹窗：项目进度概览 + 项目进展（带起止日期） + 进展下的任务 */}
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
              {detailGroup.project ? (
                <Button onClick={() => openCreateStage(detailGroup.project!.id)}>
                  <Layers size={13} />
                  新建项目进展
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
          <div className="space-y-5">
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

            {/* 项目进展（阶段 / 子项目，每个进展有起止日期，下面挂任务） */}
            {detailGroup.project ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers size={15} className="text-accent-600 dark:text-accent-300" />
                    <h4 className="text-[13.5px] font-bold text-navy-900 dark:text-ink-50">
                      项目进展
                      {detailGroup.stages.length > 0 ? (
                        <span className="ml-1.5 font-mono text-[12px] font-medium text-navy-400">
                          ({detailGroup.stages.length})
                        </span>
                      ) : null}
                    </h4>
                  </div>
                  <Button size="xs" variant="soft" onClick={() => openCreateStage(detailGroup.project!.id)}>
                    <Plus size={12} />
                    新建项目进展
                  </Button>
                </div>

                {detailGroup.stages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-navy-200 px-4 py-5 text-center text-[12px] text-navy-400 dark:border-ink-700">
                    还没有划分项目进展阶段。可以按时间段拆分（例如「12月睡眠分期」「EEG 预处理」），再在每个进展下添加具体任务。
                  </div>
                ) : (
                  <div className="space-y-3">
                    {detailGroup.stages.map((stage) => {
                      const stageTasks = detailGroup.tasks.filter((t) => t.stageId === stage.id)
                      const countedStage = stageTasks.filter((t) => t.status !== 'skipped')
                      const doneStage = countedStage.filter((t) => t.status === 'done').length
                      const stageRate = percent(doneStage, countedStage.length)
                      const durationDays = Math.max(1, diffDays(stage.endDate, stage.startDate) + 1)
                      const statusMeta = stageTimeStatus(stage, today)
                      const isCollapsed = Boolean(collapsedStages[stage.id])

                      return (
                        <div
                          key={stage.id}
                          className="overflow-hidden rounded-2xl border border-navy-100 bg-white dark:border-ink-800 dark:bg-ink-900/40"
                        >
                          <div className="flex flex-wrap items-center gap-3 bg-navy-50/40 px-3.5 py-2.5 dark:bg-ink-900/70">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedStages((prev) => ({ ...prev, [stage.id]: !prev[stage.id] }))
                              }
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-navy-400 hover:bg-navy-100 hover:text-navy-700 dark:hover:bg-ink-800 dark:hover:text-ink-100"
                              title={isCollapsed ? '展开该进展任务' : '收起该进展任务'}
                            >
                              <ChevronDown
                                size={15}
                                className={cn('transition-transform duration-150', isCollapsed && '-rotate-90')}
                              />
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[13.5px] font-bold text-navy-900 dark:text-ink-50">
                                  {stage.title}
                                </span>
                                <Badge className="border-navy-100 bg-white font-mono text-navy-600 dark:border-ink-700 dark:bg-ink-950 dark:text-ink-200">
                                  <CalendarRange size={10} />
                                  {stage.startDate} 至 {stage.endDate}（{durationDays}天）
                                </Badge>
                                <Badge className={statusMeta.tone}>{statusMeta.label}</Badge>
                              </div>
                              {stage.description ? (
                                <p className="mt-1 text-[11.5px] text-navy-400">{stage.description}</p>
                              ) : null}
                              <div className="mt-1.5 flex items-center gap-2.5">
                                <Progress
                                  value={stageRate}
                                  className="h-1 flex-1 max-w-[220px]"
                                  barClassName={detailPalette.barClass || undefined}
                                  barStyle={detailPalette.custom ? { background: detailPalette.hex } : undefined}
                                />
                                <span className="font-mono text-[11px] text-navy-400">
                                  {doneStage}/{countedStage.length} ({stageRate}%)
                                </span>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                size="xs"
                                variant="soft"
                                onClick={() =>
                                  openTask(null, {
                                    projectId: detailGroup.project!.id,
                                    stageId: stage.id,
                                    scheduledDate: stage.startDate,
                                    dueDate: stage.endDate,
                                  })
                                }
                              >
                                <Plus size={12} />
                                添加任务
                              </Button>
                              <IconButton title="编辑进展" onClick={() => openEditStage(stage)}>
                                <Pencil size={13} />
                              </IconButton>
                              <IconButton title="删除进展" onClick={() => setPendingDeleteStage(stage)}>
                                <Trash2 size={13} />
                              </IconButton>
                            </div>
                          </div>

                          {!isCollapsed ? (
                            <div className="border-t border-navy-100/70 p-3 dark:border-ink-800/70">
                              {stageTasks.length === 0 ? (
                                <p className="rounded-xl border border-dashed border-navy-100 py-4 text-center text-[11.5px] text-navy-400 dark:border-ink-800">
                                  该进展下还没有任务，点右上角「添加任务」拆解具体步骤或被试
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {stageTasks.map((task) => (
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
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {/* 未归属具体进展的任务 */}
            {detailUnstagedTasks.length > 0 || detailGroup.stages.length === 0 ? (
              <div className="space-y-2">
                {detailGroup.stages.length > 0 ? (
                  <h4 className="text-[12.5px] font-semibold text-navy-500 dark:text-ink-300">
                    未归属具体进展的任务（{detailUnstagedTasks.length}）
                  </h4>
                ) : null}

                {detailUnstagedTasks.length === 0 ? (
                  detailGroup.stages.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-navy-200 py-6 text-center text-[12px] text-navy-400 dark:border-ink-700">
                      这个项目还没有任务，点击下方「新建任务」或先创建「项目进展」吧
                    </p>
                  ) : null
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
                    {detailUnstagedTasks.map((task) => (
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
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* 新建 / 编辑项目进展弹窗 */}
      <Modal
        open={stageModalOpen}
        title={editingStage ? '编辑项目进展' : '新建项目进展'}
        subtitle="为阶段或子项目设定起止日期，随后可在其下方拆解具体任务"
        onClose={() => {
          setStageModalOpen(false)
          setEditingStage(null)
        }}
        width="max-w-lg"
        footer={
          <>
            <Button
              onClick={() => {
                setStageModalOpen(false)
                setEditingStage(null)
              }}
            >
              取消
            </Button>
            <Button
              variant="primary"
              onClick={submitStage}
              disabled={!stageForm.title.trim() || !stageForm.startDate || !stageForm.endDate || invalidStageRange}
            >
              {editingStage ? '保存修改' : '创建进展'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="进展名称" className="col-span-2">
            <TextInput
              autoFocus
              value={stageForm.title}
              placeholder="例如：睡眠分期、EEG 数据预处理、1月统计出图"
              onChange={(e) => setStageForm((f) => ({ ...f, title: e.target.value }))}
            />
          </Field>
          <Field label="开始日期">
            <TextInput
              type="date"
              value={stageForm.startDate}
              onChange={(e) => {
                const start = e.target.value
                setStageForm((f) => ({
                  ...f,
                  startDate: start,
                  endDate: f.endDate && f.endDate < start ? start : f.endDate,
                }))
              }}
            />
          </Field>
          <Field label="结束日期">
            <TextInput
              type="date"
              value={stageForm.endDate}
              min={stageForm.startDate || undefined}
              onChange={(e) => setStageForm((f) => ({ ...f, endDate: e.target.value }))}
            />
          </Field>
          {invalidStageRange ? (
            <p className="col-span-2 text-[12px] text-danger-500">结束日期不能早于开始日期</p>
          ) : null}
          <Field label="阶段说明（可选）" className="col-span-2">
            <TextArea
              value={stageForm.description}
              placeholder="记录这个阶段的目标、数据范围或验收标准…"
              onChange={(e) => setStageForm((f) => ({ ...f, description: e.target.value }))}
            />
          </Field>
        </div>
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

      <ConfirmDialog
        open={Boolean(pendingDeleteStage)}
        title="删除项目进展"
        description={`确认删除进展「${pendingDeleteStage?.title ?? ''}」？该进展下的任务不会被删除，会保留在项目下。`}
        danger
        confirmText="删除"
        onCancel={() => setPendingDeleteStage(null)}
        onConfirm={() => {
          if (pendingDeleteStage) deleteProjectStage(pendingDeleteStage.id)
          setPendingDeleteStage(null)
        }}
      />
    </>
  )
}
