import { FolderPlus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Project, Task, TaskDraft, TaskStatus } from '../types'
import { endOfWeek, startOfWeek, toLocalDate, todayISO } from '../lib/date'
import { isCompletedExpired } from '../lib/stats'
import { percent } from '../lib/utils'
import { useWorkspaceStore } from '../store/workspace'
import { PageHeader } from '../components/layout/PageHeader'
import { ProjectCard } from '../components/projects/ProjectCard'
import { ProjectEditorModal } from '../components/projects/ProjectEditorModal'
import { TaskEditorModal } from '../components/tasks/TaskEditorModal'
import { ConfirmDialog } from '../components/ui/Modal'
import { Button, Card, EmptyState, StatCard } from '../components/ui'

/** 「未归属项目」这一组在折叠状态里的 key */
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

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [taskEditorOpen, setTaskEditorOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [taskDefaults, setTaskDefaults] = useState<Partial<TaskDraft>>({})
  const [projectEditorOpen, setProjectEditorOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)

  const today = todayISO()

  // 完成超过 2 天的任务不再显示（数据保留，打卡历史与统计不受影响）
  const visibleTasks = useMemo(() => tasks.filter((task) => !isCompletedExpired(task, today)), [tasks, today])

  const overall = useMemo(() => {
    const counted = visibleTasks.filter((task) => task.status !== 'skipped')
    const done = counted.filter((task) => task.status === 'done').length
    const weekStart = startOfWeek(today)
    const weekEnd = endOfWeek(today)
    const weekDone = visibleTasks.filter((task) => {
      const date = toLocalDate(task.completedAt)
      return typeof date === 'string' && date >= weekStart && date <= weekEnd
    }).length
    return {
      total: visibleTasks.length,
      done,
      rate: percent(done, counted.length),
      weekDone,
      inProgress: visibleTasks.filter((task) => task.status === 'in_progress').length,
      activeProjects: projects.filter((project) => project.status === 'active').length,
    }
  }, [visibleTasks, projects, today])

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
      project: project as Project | null,
      tasks: sortTasks(visibleTasks.filter((task) => task.projectId === project.id)),
    }))

    const orphans = visibleTasks.filter((task) => !task.projectId || !projectIds.has(task.projectId))
    if (orphans.length > 0) {
      list.push({ project: null, tasks: sortTasks(orphans) })
    }
    return list
  }, [projects, visibleTasks, projectIds])

  const openTask = (task: Task | null, defaults: Partial<TaskDraft> = {}) => {
    setEditingTask(task)
    setTaskDefaults(defaults)
    setTaskEditorOpen(true)
  }

  const openProject = (project: Project | null) => {
    setEditingProject(project)
    setProjectEditorOpen(true)
  }

  return (
    <>
      <PageHeader
        title="任务管理"
        description={`共 ${projects.length} 个项目、${visibleTasks.length} 条任务 · 勾选任务会立刻推进项目进度；已完成任务会在完成 2 天后自动收起，不再占地方`}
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

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="活跃项目" value={overall.activeProjects} hint={`共 ${projects.length} 个项目`} />
        <StatCard
          label="任务总数"
          value={overall.total}
          hint={`进行中 ${overall.inProgress} · 已完成 ${overall.done}`}
        />
        <StatCard label="整体完成率" value={`${overall.rate}%`} tone="accent" hint={`${overall.done}/${overall.total - tasks.filter((t) => t.status === 'skipped').length}`} />
        <StatCard label="本周完成" value={overall.weekDone} tone="gold" hint="条任务（含子任务打卡）" />
      </div>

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
          <div className="space-y-4">
            {groups.map((group) => {
              const key = group.project?.id ?? UNASSIGNED
              return (
                <ProjectCard
                  key={key}
                  project={group.project}
                  tasks={group.tasks}
                  collapsed={Boolean(collapsed[key])}
                  onToggleCollapse={() => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))}
                  onEditProject={(project) => openProject(project)}
                  onEditTask={(task) => openTask(task)}
                  onDeleteTask={(task) => setPendingDelete(task)}
                  onCreateTask={(projectId) => openTask(null, { projectId })}
                />
              )
            })}
          </div>
        )
      }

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
