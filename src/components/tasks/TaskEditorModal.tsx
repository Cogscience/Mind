import { CalendarDays, CalendarOff, Clock, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Priority, SlotId, Task, TaskDraft, TaskStatus } from '../../types'
import { SLOT_LABEL, SLOT_ORDER, todayISO } from '../../lib/date'
import { STATUS_LABEL, cn } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { ConfirmDialog, Modal } from '../ui/Modal'
import { Button } from '../ui'
import { Field, Select, TextArea, TextInput } from '../ui/form'

interface Props {
  open: boolean
  task?: Task | null
  defaults?: Partial<TaskDraft>
  onClose: () => void
}

type TaskDateMode = 'scheduled' | 'deadline' | 'none'

const EMPTY_FORM = {
  title: '',
  description: '',
  projectId: '',
  stageId: '',
  priority: 'medium' as Priority,
  status: 'todo' as TaskStatus,
  dateMode: 'scheduled' as TaskDateMode,
  dueDate: '',
  scheduledDate: '',
  slot: 'morning' as SlotId,
  startTime: '',
  endTime: '',
  estimatedMinutes: 0,
  actualMinutes: 0,
  linkedRefs: '',
  learningItemId: '',
}

export function TaskEditorModal({ open, task, defaults, onClose }: Props) {
  const projects = useWorkspaceStore((s) => s.projects)
  const projectStages = useWorkspaceStore((s) => s.projectStages)
  const learningItems = useWorkspaceStore((s) => s.learningItems)
  const createTask = useWorkspaceStore((s) => s.createTask)
  const updateTask = useWorkspaceStore((s) => s.updateTask)
  const deleteTask = useWorkspaceStore((s) => s.deleteTask)
  const [form, setForm] = useState(EMPTY_FORM)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    if (task) {
      const mode: TaskDateMode = task.scheduledDate
        ? 'scheduled'
        : task.dueDate
          ? 'deadline'
          : 'none'
      setForm({
        title: task.title,
        description: task.description,
        projectId: task.projectId ?? '',
        stageId: task.stageId ?? '',
        priority: task.priority,
        status: task.status === 'done' ? 'done' : 'todo',
        dateMode: mode,
        dueDate: mode === 'deadline' ? (task.dueDate ?? '') : '',
        scheduledDate: mode === 'scheduled' ? (task.scheduledDate ?? '') : '',
        slot: task.slot,
        startTime: task.startTime ?? '',
        endTime: task.endTime ?? '',
        estimatedMinutes: task.estimatedMinutes,
        actualMinutes: task.actualMinutes,
        linkedRefs: task.linkedRefs.join(', '),
        learningItemId: task.learningItemId ?? '',
      })
      return
    }
    const defaultMode: TaskDateMode = defaults?.scheduledDate
      ? 'scheduled'
      : defaults?.dueDate
        ? 'deadline'
        : 'scheduled'
    setForm({
      ...EMPTY_FORM,
      dateMode: defaultMode,
      scheduledDate: defaultMode === 'scheduled' ? (defaults?.scheduledDate ?? todayISO()) : '',
      dueDate: defaultMode === 'deadline' ? (defaults?.dueDate ?? '') : '',
      slot: defaults?.slot ?? 'morning',
      projectId: defaults?.projectId ?? '',
      stageId: defaults?.stageId ?? '',
      startTime: defaults?.startTime ?? '',
      endTime: defaults?.endTime ?? '',
      priority: defaults?.priority ?? 'medium',
      estimatedMinutes: defaults?.estimatedMinutes ?? 0,
    })
  }, [open, task, defaults])

  const activeProjects = useMemo(() => projects.filter((p) => p.status !== 'archived'), [projects])
  const availableStages = useMemo(
    () =>
      projectStages
        .filter((st) => st.projectId === form.projectId)
        .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    [projectStages, form.projectId],
  )

  const handleDateModeChange = (mode: TaskDateMode) => {
    setForm((f) => {
      if (mode === 'scheduled') {
        return {
          ...f,
          dateMode: 'scheduled',
          scheduledDate: f.scheduledDate || todayISO(),
          dueDate: '',
        }
      }
      if (mode === 'deadline') {
        const stageEnd = projectStages.find((st) => st.id === f.stageId)?.endDate
        return {
          ...f,
          dateMode: 'deadline',
          scheduledDate: '',
          dueDate: f.dueDate || stageEnd || todayISO(),
        }
      }
      return {
        ...f,
        dateMode: 'none',
        scheduledDate: '',
        dueDate: '',
      }
    })
  }

  const missingScheduledDate = form.dateMode === 'scheduled' && !form.scheduledDate
  const missingDueDate = form.dateMode === 'deadline' && !form.dueDate
  const canSubmit = Boolean(form.title.trim()) && !missingScheduledDate && !missingDueDate

  const submit = () => {
    if (!canSubmit) return
    const payload: TaskDraft = {
      title: form.title.trim(),
      description: form.description,
      projectId: form.projectId || null,
      stageId: form.projectId && form.stageId ? form.stageId : null,
      priority: form.priority,
      status: form.status,
      scheduledDate: form.dateMode === 'scheduled' ? form.scheduledDate : null,
      dueDate: form.dateMode === 'deadline' ? form.dueDate : null,
      slot: form.slot,
      startTime: form.startTime || null,
      endTime: form.endTime || null,
      estimatedMinutes: Number(form.estimatedMinutes) || 0,
      actualMinutes: Number(form.actualMinutes) || 0,
      subtasks: task?.subtasks ?? defaults?.subtasks ?? [],
      linkedRefs: form.linkedRefs
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      learningItemId: form.learningItemId || null,
      repeat: null,
    }

    if (task) {
      updateTask(task.id, { ...payload })
    } else {
      createTask(payload)
    }
    onClose()
  }

  return (
    <>
      <Modal
        open={open}
        title={task ? '编辑任务' : '新建任务'}
        subtitle="支持排期到学习计划，或设为仅含截止日期的长期任务"
        onClose={onClose}
        width="max-w-3xl"
        footer={
          <>
            {task ? (
              <Button variant="danger" className="mr-auto" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} />
                删除任务
              </Button>
            ) : null}
            <Button onClick={onClose}>取消</Button>
            <Button variant="primary" onClick={submit} disabled={!canSubmit}>
              {task ? '保存修改' : '创建任务'}
            </Button>
          </>
        }
      >
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
        <Field label="任务标题" className="sm:col-span-2">
          <TextInput
            value={form.title}
            autoFocus
            placeholder="例如：完成 GLM 一阶分析对比设置"
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
        </Field>

        <Field label="描述 / 备注" className="sm:col-span-2">
          <TextArea
            value={form.description}
            placeholder="记录关键参数、数据路径、注意事项…"
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
        </Field>

        <Field label="所属项目">
          <Select
            value={form.projectId}
            onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value, stageId: '' }))}
          >
            <option value="">未归属项目</option>
            {activeProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.code ? `（${p.code}）` : ''}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="所属子项目">
          <Select
            value={form.stageId}
            disabled={!form.projectId || availableStages.length === 0}
            onChange={(e) => setForm((f) => ({ ...f, stageId: e.target.value }))}
          >
            <option value="">
              {!form.projectId ? '请先选择项目' : availableStages.length === 0 ? '该项目暂无子项目' : '不归属子项目'}
            </option>
            {availableStages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.title}（{stage.endDate}）
              </option>
            ))}
          </Select>
        </Field>

        <Field label="任务类型" className="sm:col-span-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(
              [
                {
                  id: 'scheduled' as TaskDateMode,
                  label: '排期任务',
                  desc: '指定日期，显示在学习计划',
                  icon: CalendarDays,
                },
                {
                  id: 'deadline' as TaskDateMode,
                  label: '截止任务',
                  desc: '长期任务，以 DDL 旗标提醒',
                  icon: Clock,
                },
                {
                  id: 'none' as TaskDateMode,
                  label: '无日期任务',
                  desc: '仅归属项目，不设日期',
                  icon: CalendarOff,
                },
              ]
            ).map((opt) => {
              const Icon = opt.icon
              const active = form.dateMode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleDateModeChange(opt.id)}
                  className={cn(
                    'flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-all',
                    active
                      ? 'border-accent-500 bg-accent-50/70 text-accent-700 shadow-xs dark:border-accent-400 dark:bg-accent-500/20 dark:text-accent-100'
                      : 'border-navy-150 bg-white text-navy-600 hover:border-navy-300 dark:border-ink-700 dark:bg-ink-900/60 dark:text-ink-200 dark:hover:border-ink-500',
                  )}
                >
                  <span className="flex items-center gap-1.5 text-[12.5px] font-bold">
                    <Icon size={14} />
                    {opt.label}
                  </span>
                  <span className="text-[11px] opacity-75">{opt.desc}</span>
                </button>
              )
            })}
          </div>
        </Field>

        <Field label="状态">
          <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TaskStatus }))}>
            {(['todo', 'done'] as TaskStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>

        {form.dateMode === 'scheduled' ? (
          <>
            <Field label="任务日期" hint="任务将出现在学习计划的这一天">
              <TextInput
                type="date"
                value={form.scheduledDate}
                onChange={(e) => setForm((f) => ({ ...f, scheduledDate: e.target.value }))}
              />
            </Field>

            <Field label="时段">
              <Select value={form.slot} onChange={(e) => setForm((f) => ({ ...f, slot: e.target.value as SlotId }))}>
                {SLOT_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {SLOT_LABEL[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        ) : form.dateMode === 'deadline' ? (
          <>
            <Field label="截止日期" hint="仅在学习计划对应截止日以红虚线旗标提醒，不占时段">
              <TextInput
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
              />
            </Field>

            <Field label="任务日期" hint="已选择截止日期，无法设置具体排期日期">
              <TextInput type="date" value="" disabled className="cursor-not-allowed opacity-50" />
            </Field>
          </>
        ) : (
          <Field label="排期说明" hint="不设具体日期与截止日期，仅在项目管理中显示">
            <TextInput value="不显示在学习计划中" disabled className="cursor-not-allowed opacity-60" />
          </Field>
        )}

        {learningItems.length > 0 ? (
          <Field label="关联学习条目">
            <Select
              value={form.learningItemId}
              onChange={(e) => setForm((f) => ({ ...f, learningItemId: e.target.value }))}
            >
              <option value="">不关联</option>
              {learningItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

      </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="删除任务"
        description={`确认删除「${task?.title ?? ''}」？可在侧边栏点「撤销」恢复。`}
        danger
        confirmText="删除"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (task) deleteTask(task.id)
          setConfirmDelete(false)
          onClose()
        }}
      />
    </>
  )
}

