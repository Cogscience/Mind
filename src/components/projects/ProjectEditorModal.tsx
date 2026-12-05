import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Project, ProjectStatus } from '../../types'
import { PROJECT_COLORS, cn, isHexColor } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { ConfirmDialog, Modal } from '../ui/Modal'
import { Button } from '../ui'
import { Field, Select, TextArea, TextInput } from '../ui/form'
import { ProjectProgressRing } from './ProjectProgressRing'

const COLOR_KEYS = Object.keys(PROJECT_COLORS)
const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: '进行中',
  paused: '已暂停',
  archived: '已归档',
}

const EMPTY = {
  name: '',
  code: '',
  description: '',
  color: 'navy',
  status: 'active' as ProjectStatus,
  deadline: '',
  tags: '',
}

/** 单个项目的新建 / 编辑 / 删除（项目视图里点项目卡片右上角的小铅笔） */
export function ProjectEditorModal({
  open,
  project,
  onClose,
}: {
  open: boolean
  project?: Project | null
  onClose: () => void
}) {
  const upsertProject = useWorkspaceStore((s) => s.upsertProject)
  const deleteProject = useWorkspaceStore((s) => s.deleteProject)
  const tasks = useWorkspaceStore((s) => s.tasks)
  const [draft, setDraft] = useState(EMPTY)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    setConfirmDelete(false)
    setDraft(
      project
        ? {
            name: project.name,
            code: project.code,
            description: project.description,
            color: project.color,
            status: project.status,
            deadline: project.deadline ?? '',
            tags: project.tags.join(', '),
          }
        : EMPTY,
    )
  }, [open, project])

  const save = () => {
    if (!draft.name.trim()) return
    upsertProject({
      id: project?.id,
      name: draft.name.trim(),
      code: draft.code.trim(),
      description: draft.description,
      color: draft.color,
      status: draft.status,
      deadline: draft.deadline || null,
      tags: draft.tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    })
    onClose()
  }

  const taskCount = project ? tasks.filter((t) => t.projectId === project.id).length : 0

  return (
    <>
      <Modal
        open={open}
        title={project ? '编辑项目' : '新建项目'}
        subtitle="项目用来把一组任务聚合成一条可见的进度线"
        onClose={onClose}
        width="max-w-xl"
        footer={
          <>
            {project ? (
              <Button variant="danger" className="mr-auto" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} />
                删除项目
              </Button>
            ) : null}
            <Button onClick={onClose}>取消</Button>
            <Button variant="primary" onClick={save} disabled={!draft.name.trim()}>
              {project ? '保存' : '创建项目'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="项目名称" className="col-span-2">
            <TextInput
              autoFocus
              value={draft.name}
              placeholder="例如：脑电微状态分析"
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            />
          </Field>
          <Field label="简称 / 代码">
            <TextInput
              value={draft.code}
              placeholder="EEG-MS"
              onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))}
            />
          </Field>
          <Field label="状态">
            <Select
              value={draft.status}
              onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as ProjectStatus }))}
            >
              {(Object.keys(STATUS_LABEL) as ProjectStatus[]).map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABEL[status]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="截止日期">
            <TextInput
              type="date"
              value={draft.deadline}
              onChange={(e) => setDraft((d) => ({ ...d, deadline: e.target.value }))}
            />
          </Field>
          <Field label="标签（逗号分隔）">
            <TextInput
              value={draft.tags}
              placeholder="EEG, 微状态"
              onChange={(e) => setDraft((d) => ({ ...d, tags: e.target.value }))}
            />
          </Field>
          <Field label="颜色（进度环、进度条、任务标记都会用这个色）" className="col-span-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <ProjectProgressRing value={62} color={draft.color} size={34} thickness={4} showValue={false} className="mr-1.5" />
              {COLOR_KEYS.map((key) => {
                const preset = PROJECT_COLORS[key]
                const active = draft.color === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, color: key }))}
                    className={cn(
                      'h-7 w-7 rounded-full border-2 p-0.5 transition-transform',
                      active ? 'scale-105 border-navy-800 dark:border-ink-200' : 'border-transparent hover:scale-105',
                    )}
                    title={key}
                  >
                    <span className="block h-full w-full rounded-full" style={{ background: preset.hex }} />
                  </button>
                )
              })}
            </div>

            <div className="mt-2 flex items-center gap-2">
              <label
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors',
                  isHexColor(draft.color)
                    ? 'border-navy-800 text-navy-800 dark:border-ink-200 dark:text-ink-100'
                    : 'border-navy-100 text-navy-600 hover:border-navy-300 dark:border-ink-800 dark:text-ink-200',
                )}
              >
                <span
                  className="h-5 w-5 rounded-full border border-navy-200/60"
                  style={{ background: isHexColor(draft.color) ? draft.color : '#ffffff' }}
                />
                自定义颜色
                <input
                  type="color"
                  className="h-0 w-0 opacity-0"
                  value={isHexColor(draft.color) ? draft.color : '#7c5cff'}
                  onChange={(event) => setDraft((d) => ({ ...d, color: event.target.value }))}
                />
              </label>
              {isHexColor(draft.color) ? (
                <span className="font-mono text-[12px] text-navy-500 dark:text-ink-300">
                  {draft.color.toUpperCase()}
                </span>
              ) : null}
            </div>
            <p className="mt-2 text-[11px] text-navy-400">
              点预设色块，或点「自定义颜色」用系统调色板挑任意颜色（保存为 #RRGGBB，会一直保留）。
            </p>
          </Field>
          <Field label="描述" className="col-span-2">
            <TextArea
              value={draft.description}
              placeholder="研究问题、数据来源、交付物…"
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
            />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="删除项目"
        description={
          project
            ? `确认删除「${project.name}」？它下面的 ${taskCount} 条任务会保留，但会变成「未归属项目」（可用撤销回滚）。`
            : ''
        }
        danger
        confirmText="删除项目"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (project) deleteProject(project.id)
          setConfirmDelete(false)
          onClose()
        }}
      />
    </>
  )
}

