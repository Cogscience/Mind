import { FolderPlus, Layers, Pencil, Plus } from 'lucide-react'
import { useEffect, useMemo, useState, type DragEvent } from 'react'
import type { Project, ProjectStage, Task, TaskDraft, TaskStatus } from '../types'
import { addDays, todayISO } from '../lib/date'
import { isDailyLiteratureTask } from '../lib/dailyLiterature'
import { percent, resolveProjectColor } from '../lib/utils'
import { useWorkspaceStore } from '../store/workspace'
import { TrashDropZone } from '../components/calendar/TrashDropZone'
import { PageHeader } from '../components/layout/PageHeader'
import { ProjectCard, stageTimeStatus } from '../components/projects/ProjectCard'
import { ProjectEditorModal } from '../components/projects/ProjectEditorModal'
import { ProjectTaskRow } from '../components/projects/ProjectTaskRow'
import { TaskEditorModal } from '../components/tasks/TaskEditorModal'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import { Badge, Button, Card, Dot, EmptyState, Progress } from '../components/ui'
import { Field, Select, TextArea, TextInput } from '../components/ui/form'

/** 「未归属项目」这一组的 key */
const UNASSIGNED = '__unassigned__'

const STATUS_WEIGHT: Record<TaskStatus, number> = {
  in_progress: 0,
  todo: 1,
  done: 2,
  skipped: 3,
}

type ActiveDetail =
  | { kind: 'stage'; stageId: string }
  | { kind: 'unstaged'; projectId: string | null }
  | null

export function TasksPage() {
  const projects = useWorkspaceStore((s) => s.projects)
  const projectStages = useWorkspaceStore((s) => s.projectStages)
  const tasks = useWorkspaceStore((s) => s.tasks)
  const deleteTask = useWorkspaceStore((s) => s.deleteTask)
  const moveProject = useWorkspaceStore((s) => s.moveProject)
  const moveProjectStage = useWorkspaceStore((s) => s.moveProjectStage)
  const createProjectStage = useWorkspaceStore((s) => s.createProjectStage)
  const updateProjectStage = useWorkspaceStore((s) => s.updateProjectStage)
  const deleteProjectStage = useWorkspaceStore((s) => s.deleteProjectStage)

  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null)
  const [dragTarget, setDragTarget] = useState<{ id: string; placement: 'before' | 'after' } | null>(null)
  const [draggingTask, setDraggingTask] = useState(false)

  useEffect(() => {
    if (!draggingTask) return
    const finishDrag = () => setDraggingTask(false)
    window.addEventListener('dragend', finishDrag, true)
    window.addEventListener('drop', finishDrag)
    window.addEventListener('pointerup', finishDrag, true)
    window.addEventListener('blur', finishDrag)
    return () => {
      window.removeEventListener('dragend', finishDrag, true)
      window.removeEventListener('drop', finishDrag)
      window.removeEventListener('pointerup', finishDrag, true)
      window.removeEventListener('blur', finishDrag)
    }
  }, [draggingTask])

  const [activeDetail, setActiveDetail] = useState<ActiveDetail>(null)
  const [taskEditorOpen, setTaskEditorOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [taskDefaults, setTaskDefaults] = useState<Partial<TaskDraft>>({})
  const [projectEditorOpen, setProjectEditorOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)

  // 子项目新建 / 编辑弹窗状态
  const [stageModalOpen, setStageModalOpen] = useState(false)
  const [editingStage, setEditingStage] = useState<ProjectStage | null>(null)
  const [stageForm, setStageForm] = useState({
    projectId: '',
    title: '',
    endDate: addDays(todayISO(), 7),
    description: '',
  })
  const [pendingDeleteStage, setPendingDeleteStage] = useState<ProjectStage | null>(null)

  const today = todayISO()

  // 所有已完成任务永久保留显示，并排除不参与项目的每日「文献阅读」任务
  const visibleTasks = useMemo(() => tasks.filter((t) => !isDailyLiteratureTask(t)), [tasks])

  const projectIds = useMemo(() => new Set(projects.map((project) => project.id)), [projects])

  const sortTasks = (list: Task[]) =>
    [...list].sort((a, b) => {
      const weight = STATUS_WEIGHT[a.status] - STATUS_WEIGHT[b.status]
      if (weight !== 0) return weight
      const aDate = a.scheduledDate ?? a.dueDate ?? '9999-12-31'
      const bDate = b.scheduledDate ?? b.dueDate ?? '9999-12-31'
      if (aDate !== bDate) return aDate.localeCompare(bDate)
      return a.order - b.order
    })

  const groups = useMemo(() => {
    const list = projects.map((project) => ({
      key: project.id,
      project: project as Project | null,
      stages: projectStages
        .filter((stage) => stage.projectId === project.id)
        .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
      tasks: sortTasks(visibleTasks.filter((task) => task.projectId === project.id)),
    }))

    const orphans = visibleTasks.filter((task) => !task.projectId || !projectIds.has(task.projectId))
    if (orphans.length > 0) {
      list.push({ key: UNASSIGNED, project: null, stages: [], tasks: sortTasks(orphans) })
    }
    return list
  }, [projects, projectStages, visibleTasks, projectIds])

  // 当前打开的子项目详情数据
  const detailView = useMemo(() => {
    if (!activeDetail) return null
    if (activeDetail.kind === 'stage') {
      const stage = projectStages.find((st) => st.id === activeDetail.stageId)
      if (!stage) return null
      const project = projects.find((p) => p.id === stage.projectId) ?? null
      const stageTasks = sortTasks(visibleTasks.filter((t) => t.stageId === stage.id))
      const counted = stageTasks.filter((t) => t.status !== 'skipped')
      const done = counted.filter((t) => t.status === 'done').length
      return {
        kind: 'stage' as const,
        stage,
        project,
        tasks: stageTasks,
        done,
        total: counted.length,
        rate: percent(done, counted.length),
      }
    }

    const project = activeDetail.projectId ? projects.find((p) => p.id === activeDetail.projectId) ?? null : null
    const stageIdSet = new Set(projectStages.filter((st) => st.projectId === activeDetail.projectId).map((st) => st.id))
    const unstagedTasks = sortTasks(
      visibleTasks.filter((t) => {
        const sameProject = activeDetail.projectId
          ? t.projectId === activeDetail.projectId
          : !t.projectId || !projectIds.has(t.projectId)
        return sameProject && (!t.stageId || !stageIdSet.has(t.stageId))
      }),
    )
    const counted = unstagedTasks.filter((t) => t.status !== 'skipped')
    const done = counted.filter((t) => t.status === 'done').length
    return {
      kind: 'unstaged' as const,
      stage: null,
      project,
      tasks: unstagedTasks,
      done,
      total: counted.length,
      rate: percent(done, counted.length),
    }
  }, [activeDetail, projectStages, projects, visibleTasks, projectIds])

  const openTask = (task: Task | null, defaults: Partial<TaskDraft> = {}) => {
    setEditingTask(task)
    setTaskDefaults(defaults)
    setTaskEditorOpen(true)
  }

  const openProject = (project: Project | null) => {
    setEditingProject(project)
    setProjectEditorOpen(true)
  }

  const openCreateStage = (projectId?: string) => {
    setEditingStage(null)
    setStageForm({
      projectId: projectId || projects[0]?.id || '',
      title: '',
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
      endDate: stage.endDate,
      description: stage.description,
    })
    setStageModalOpen(true)
  }

  const handleProjectDragStart = (projectId: string, event: DragEvent<HTMLDivElement>) => {
    setDraggedProjectId(projectId)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', projectId)
  }

  const handleProjectDragOver = (targetProjectId: string, event: DragEvent<HTMLDivElement>) => {
    if (!draggedProjectId || draggedProjectId === targetProjectId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    const placement: 'before' | 'after' = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    setDragTarget((prev) => (prev?.id === targetProjectId && prev.placement === placement ? prev : { id: targetProjectId, placement }))
  }

  const handleProjectDrop = (targetProjectId: string, event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const sourceId = draggedProjectId || event.dataTransfer.getData('text/plain')
    if (sourceId && sourceId !== targetProjectId) {
      const rect = event.currentTarget.getBoundingClientRect()
      const placement: 'before' | 'after' = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
      moveProject(sourceId, targetProjectId, placement)
    }
    setDraggedProjectId(null)
    setDragTarget(null)
  }

  const handleProjectDragEnd = () => {
    setDraggedProjectId(null)
    setDragTarget(null)
  }

  const submitStage = () => {
    if (!stageForm.projectId || !stageForm.title.trim() || !stageForm.endDate) return
    if (editingStage) {
      updateProjectStage(editingStage.id, {
        title: stageForm.title.trim(),
        startDate: editingStage.startDate || stageForm.endDate,
        endDate: stageForm.endDate,
        description: stageForm.description.trim(),
      })
    } else {
      createProjectStage({
        projectId: stageForm.projectId,
        title: stageForm.title.trim(),
        startDate: today,
        endDate: stageForm.endDate,
        description: stageForm.description.trim(),
      })
    }
    setStageModalOpen(false)
    setEditingStage(null)
  }

  const detailPalette = resolveProjectColor(detailView?.project?.color ?? 'slate')

  return (
    <>
      <PageHeader
        title="项目管理"
        description={`共 ${projects.length} 个项目、${projectStages.length} 个子项目、${visibleTasks.length} 条任务`}
        actions={
          <>
            <Button onClick={() => openProject(null)}>
              <FolderPlus size={14} />
              新建项目
            </Button>
            <Button onClick={() => openCreateStage()} disabled={projects.length === 0}>
              <Layers size={14} />
              新建子项目
            </Button>
            <Button onClick={() => openTask(null)}>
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
            description="先建一个项目（比如「脑电微状态分析」），再在右侧拆分出子项目和具体任务。"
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
        <div className="overflow-hidden rounded-2xl border border-navy-100 bg-white shadow-card dark:border-ink-800 dark:bg-ink-950/75">
          {/* 统一大表格表头 */}
          <div className="hidden border-b border-navy-100 bg-navy-50/70 text-[11.5px] font-semibold text-navy-500 dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-300 lg:grid lg:grid-cols-[192px_minmax(0,1fr)]">
            <div className="border-r border-navy-100 px-4 py-2.5 text-center dark:border-ink-800">项目</div>
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="px-4 py-2.5 text-center">子项目</div>
              <div className="hidden border-l border-navy-100 px-4 py-2.5 text-center dark:border-ink-800 xl:block">
                任务
              </div>
            </div>
          </div>

          <div className="divide-y-2 divide-navy-100 dark:divide-ink-800">
            {groups.map((group) => {
              const projectId = group.project?.id ?? null
              return (
                <ProjectCard
                  key={group.key}
                  project={group.project}
                  stages={group.stages}
                  tasks={group.tasks}
                  onOpenStage={(stage) => setActiveDetail({ kind: 'stage', stageId: stage.id })}
                  onOpenUnstaged={() => setActiveDetail({ kind: 'unstaged', projectId })}
                  onCreateStage={(id) => openCreateStage(id)}
                  onEditStage={(stage) => openEditStage(stage)}
                  onDeleteStage={(stage) => setPendingDeleteStage(stage)}
                  onMoveStage={(sourceId, targetId, placement) => moveProjectStage(sourceId, targetId, placement)}
                  onEditProject={(project) => openProject(project)}
                  onEditTask={(task) => openTask(task)}
                  onTaskDragStart={() => setDraggingTask(true)}
                  onTaskDragEnd={() => setDraggingTask(false)}
                  isDragging={Boolean(projectId && draggedProjectId === projectId)}
                  dropPlacement={projectId && dragTarget?.id === projectId ? dragTarget.placement : null}
                  onDragStart={projectId ? (event) => handleProjectDragStart(projectId, event) : undefined}
                  onDragOver={projectId ? (event) => handleProjectDragOver(projectId, event) : undefined}
                  onDrop={projectId ? (event) => handleProjectDrop(projectId, event) : undefined}
                  onDragEnd={handleProjectDragEnd}
                />
              )
            })}
          </div>
        </div>
      )}

      {/* 拖拽任务到底部删除（与周视图/月视图一致） */}
      <TrashDropZone
        active={draggingTask}
        onDrop={(taskId) => {
          setDraggingTask(false)
          const found = tasks.find((t) => t.id === taskId)
          if (found) setPendingDelete(found)
        }}
      />

      {/* 子项目详情弹窗：查看该子项目进度、起止日期、任务列表，并可直接新建任务 */}
      <Modal
        open={Boolean(detailView)}
        title={
          detailView?.stage
            ? detailView.stage.title
            : detailView?.project
              ? `${detailView.project.name} · 其他任务`
              : '未归属项目的任务'
        }
        subtitle={detailView?.stage?.description || undefined}
        onClose={() => setActiveDetail(null)}
        width="max-w-3xl"
        footer={
          detailView ? (
            <>
              {detailView.stage ? (
                <Button onClick={() => openEditStage(detailView.stage!)}>
                  <Pencil size={13} />
                  编辑子项目
                </Button>
              ) : null}
              <Button
                variant="primary"
                onClick={() =>
                  openTask(null, {
                    projectId: detailView.project?.id ?? null,
                    stageId: detailView.stage?.id ?? null,
                    scheduledDate: today,
                  })
                }
              >
                <Plus size={13} />
                新建任务
              </Button>
            </>
          ) : null
        }
      >
        {detailView ? (
          <div className="space-y-4">
            {/* 子项目进度与起止日期摘要 */}
            <div className="rounded-2xl border border-navy-100 bg-navy-50/40 p-4 dark:border-ink-800 dark:bg-ink-900/40">
              <div className="flex flex-wrap items-center gap-2">
                {detailView.project ? (
                  <Badge className="border-navy-100 bg-white text-navy-600 dark:border-ink-800 dark:bg-ink-950 dark:text-ink-200">
                    <Dot style={{ background: detailPalette.hex }} />
                    {detailView.project.name}
                  </Badge>
                ) : null}
                {detailView.stage ? (
                  <>
                    <Badge className="border-rose-300 bg-rose-50 px-2.5 py-0.5 font-mono text-[13px] font-extrabold text-rose-600 dark:border-rose-400/70 dark:bg-rose-500/20 dark:text-rose-300">
                      {detailView.stage.endDate}
                    </Badge>
                    <Badge className={stageTimeStatus(detailView.stage, today).tone}>
                      {stageTimeStatus(detailView.stage, today).label}
                    </Badge>
                  </>
                ) : null}
              </div>

              <div className="mt-3 flex items-center gap-3">
                <Progress
                  value={detailView.rate}
                  className="h-2 flex-1"
                  barClassName={detailPalette.barClass || undefined}
                  barStyle={detailPalette.custom ? { background: detailPalette.hex } : undefined}
                />
                <span className="shrink-0 font-mono text-[12px] font-semibold text-navy-600 dark:text-ink-200">
                  完成 {detailView.done}/{detailView.total} ({detailView.rate}%)
                </span>
              </div>
            </div>

            {/* 子项目下的任务列表 */}
            {detailView.tasks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-navy-200 py-8 text-center text-[12.5px] text-navy-400 dark:border-ink-700">
                这个子项目下还没有任务，点击右下角「新建任务」添加第一条吧
              </p>
            ) : (
              <div className="space-y-2">
                <div className="hidden grid-cols-[34px_minmax(0,1.9fr)_104px_124px_minmax(0,1.1fr)_64px] gap-3 px-3 pb-1 text-[11px] text-navy-400 xl:grid">
                  <span />
                  <span>任务</span>
                  <span>状态</span>
                  <span>日期</span>
                  <span>备注</span>
                  <span className="text-right">操作</span>
                </div>
                {detailView.tasks.map((task) => (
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
      </Modal>

      {/* 新建 / 编辑子项目弹窗 */}
      <Modal
        open={stageModalOpen}
        title={editingStage ? '编辑子项目' : '新建子项目'}
        subtitle="为子项目设定结束日期，点击子项目卡片即可在其下方管理具体任务"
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
              disabled={!stageForm.projectId || !stageForm.title.trim() || !stageForm.endDate}
            >
              {editingStage ? '保存修改' : '创建子项目'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="所属项目" className="col-span-2">
            <Select
              value={stageForm.projectId}
              disabled={Boolean(editingStage)}
              onChange={(e) => setStageForm((f) => ({ ...f, projectId: e.target.value }))}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="子项目名称" className="col-span-2">
            <TextInput
              autoFocus
              value={stageForm.title}
              placeholder="例如：睡眠分期、EEG 数据预处理、1月统计出图"
              onChange={(e) => setStageForm((f) => ({ ...f, title: e.target.value }))}
            />
          </Field>
          <Field label="结束日期" className="col-span-2">
            <TextInput
              type="date"
              value={stageForm.endDate}
              onChange={(e) => setStageForm((f) => ({ ...f, endDate: e.target.value }))}
            />
          </Field>
          <Field label="子项目说明（可选）" className="col-span-2">
            <TextArea
              value={stageForm.description}
              placeholder="记录这个子项目的目标、数据范围或验收标准…"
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
        title="删除子项目"
        description={`确认删除子项目「${pendingDeleteStage?.title ?? ''}」？该子项目下的任务不会被删除，会保留在项目下。`}
        danger
        confirmText="删除"
        onCancel={() => setPendingDeleteStage(null)}
        onConfirm={() => {
          if (pendingDeleteStage) {
            if (activeDetail?.kind === 'stage' && activeDetail.stageId === pendingDeleteStage.id) {
              setActiveDetail(null)
            }
            deleteProjectStage(pendingDeleteStage.id)
          }
          setPendingDeleteStage(null)
        }}
      />
    </>
  )
}
