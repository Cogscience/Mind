import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Priority, RepeatFrequency, SlotId, Task, TaskDraft, TaskStatus } from '../../types'
import { SLOT_LABEL, SLOT_ORDER, WEEKDAY_CN, todayISO } from '../../lib/date'
import { STATUS_LABEL, uid } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { ConfirmDialog, Modal } from '../ui/Modal'
import { Button, IconButton, Chip } from '../ui'
import { Field, Select, TextArea, TextInput } from '../ui/form'
import { RepeatDatePicker } from './RepeatDatePicker'

interface Props {
  open: boolean
  task?: Task | null
  defaults?: Partial<TaskDraft>
  onClose: () => void
}

const EMPTY_FORM = {
  title: '',
  description: '',
  projectId: '',
  stageId: '',
  priority: 'medium' as Priority,
  status: 'todo' as TaskStatus,
  dueDate: '',
  scheduledDate: '',
  slot: 'morning' as SlotId,
  startTime: '',
  endTime: '',
  estimatedMinutes: 0,
  actualMinutes: 0,
  repeatFrequency: 'none' as RepeatFrequency,
  intervalDays: 2,
  daysOfWeek: [] as number[],
  dates: [] as string[],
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
  const [subtasks, setSubtasks] = useState<Task['subtasks']>([])
  const [newSubtask, setNewSubtask] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    if (task) {
      setForm({
        title: task.title,
        description: task.description,
        projectId: task.projectId ?? '',
        stageId: task.stageId ?? '',
        priority: task.priority,
        status: task.status,
        dueDate: task.repeat && task.repeat.frequency !== 'none' ? (task.dueDate ?? '') : '',
        scheduledDate: task.scheduledDate ?? task.dueDate ?? '',
        slot: task.slot,
        startTime: task.startTime ?? '',
        endTime: task.endTime ?? '',
        estimatedMinutes: task.estimatedMinutes,
        actualMinutes: task.actualMinutes,
        repeatFrequency: task.repeat?.frequency ?? 'none',
        intervalDays: task.repeat?.intervalDays ?? 2,
        daysOfWeek: task.repeat?.daysOfWeek ?? [],
        dates: task.repeat?.dates ?? [],
        linkedRefs: task.linkedRefs.join(', '),
        learningItemId: task.learningItemId ?? '',
      })
      setSubtasks(task.subtasks)
      return
    }
    setForm({
      ...EMPTY_FORM,
      scheduledDate: defaults?.scheduledDate ?? todayISO(),
      slot: defaults?.slot ?? 'morning',
      projectId: defaults?.projectId ?? '',
      stageId: defaults?.stageId ?? '',
      dueDate: '',
      startTime: defaults?.startTime ?? '',
      endTime: defaults?.endTime ?? '',
      priority: defaults?.priority ?? 'medium',
      estimatedMinutes: defaults?.estimatedMinutes ?? 0,
    })
    setSubtasks(defaults?.subtasks ?? [])
  }, [open, task, defaults])

  const activeProjects = useMemo(() => projects.filter((p) => p.status !== 'archived'), [projects])
  const availableStages = useMemo(
    () =>
      projectStages
        .filter((st) => st.projectId === form.projectId)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.order - b.order),
    [projectStages, form.projectId],
  )

  const isRepeating = form.repeatFrequency !== 'none'
  // 重复任务时，重复截止日期不能早于任务日期；选了「指定日期」时至少要选一天
  const invalidRange = isRepeating && Boolean(form.scheduledDate && form.dueDate && form.dueDate < form.scheduledDate)
  const datesMissing = form.repeatFrequency === 'dates' && form.dates.length === 0
  const canSubmit = Boolean(form.title.trim()) && !invalidRange && !datesMissing

  const submit = () => {
    if (!canSubmit) return
    const repeat =
      form.repeatFrequency === 'none'
        ? null
        : form.repeatFrequency === 'dates'
          ? { frequency: 'dates' as RepeatFrequency, dates: [...form.dates].sort() }
        : form.repeatFrequency === 'custom'
          ? { frequency: 'custom' as RepeatFrequency, intervalDays: Math.max(1, form.intervalDays) }
          : form.repeatFrequency === 'weekly'
            ? { frequency: 'weekly' as RepeatFrequency, daysOfWeek: form.daysOfWeek }
            : { frequency: 'daily' as RepeatFrequency }

    const payload: TaskDraft = {
      title: form.title.trim(),
      description: form.description,
      projectId: form.projectId || null,
      stageId: form.projectId && form.stageId ? form.stageId : null,
      priority: form.priority,
      status: form.status,
      dueDate: isRepeating ? (form.dueDate || null) : (form.scheduledDate || null),
      scheduledDate: form.scheduledDate || null,
      slot: form.slot,
      startTime: form.startTime || null,
      endTime: form.endTime || null,
      estimatedMinutes: Number(form.estimatedMinutes) || 0,
      actualMinutes: Number(form.actualMinutes) || 0,
      subtasks,
      linkedRefs: form.linkedRefs
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      learningItemId: form.learningItemId || null,
      repeat,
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
        subtitle="任务可归属于项目、精确到时段，并支持重复与子任务"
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
      <div className="grid grid-cols-2 gap-4">
        <Field label="任务标题" className="col-span-2">
          <TextInput
            value={form.title}
            autoFocus
            placeholder="例如：完成 GLM 一阶分析对比设置"
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
        </Field>

        <Field label="描述 / 备注" className="col-span-2">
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
                {stage.title}（{stage.startDate} ~ {stage.endDate}）
              </option>
            ))}
          </Select>
        </Field>

        <Field label="状态">
          <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TaskStatus }))}>
            {(['todo', 'in_progress', 'done', 'skipped'] as TaskStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="日期" hint="决定任务出现在日历的哪一天，留空则不排期">
          <TextInput
            type="date"
            value={form.scheduledDate}
            onChange={(e) => {
              const value = e.target.value
              setForm((f) => ({
                ...f,
                scheduledDate: value,
                dates: f.dates.filter((date) => date >= value && (!f.dueDate || date <= f.dueDate)),
              }))
            }}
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

        <Field label="重复">
          <Select
            value={form.repeatFrequency}
            onChange={(e) => {
              const value = e.target.value as RepeatFrequency
              setForm((f) => ({
                ...f,
                repeatFrequency: value,
                // 切到「选择具体日期」时，默认先选中当天
                dates: value === 'dates' && f.dates.length === 0 && f.scheduledDate ? [f.scheduledDate] : f.dates,
              }))
            }}
          >
            <option value="none">不重复</option>
            <option value="daily">每天</option>
            <option value="weekly">每周</option>
            <option value="custom">自定义间隔</option>
            <option value="dates">选择具体日期</option>
          </Select>
        </Field>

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

        {isRepeating ? (
          <Field label="重复截止日期" hint={invalidRange ? '截止日期不能早于任务日期' : '留空则默认往后 30 天'}>
            <TextInput
              type="date"
              value={form.dueDate}
              onChange={(e) => {
                const value = e.target.value
                setForm((f) => ({
                  ...f,
                  dueDate: value,
                  dates: f.dates.filter((date) => date >= f.scheduledDate && (!value || date <= value)),
                }))
              }}
            />
          </Field>
        ) : null}

        {form.repeatFrequency === 'dates' ? (
          <div className="col-span-2">
            <RepeatDatePicker
              startDate={form.scheduledDate}
              endDate={form.dueDate}
              selected={form.dates}
              onChange={(dates) => setForm((f) => ({ ...f, dates }))}
            />
            {datesMissing ? (
              <p className="mt-1 text-[11px] text-danger-500">
                请至少选择一个重复日期（只有开始～结束区间内的日期可以点）
              </p>
            ) : null}
          </div>
        ) : null}

        {form.repeatFrequency === 'custom' ? (
          <Field label="间隔天数">
            <TextInput
              type="number"
              min={1}
              value={form.intervalDays}
              onChange={(e) => setForm((f) => ({ ...f, intervalDays: Number(e.target.value) }))}
            />
          </Field>
        ) : null}

        {form.repeatFrequency === 'weekly' ? (
          <div className="col-span-2">
            <span className="field-label">每周重复的星期（不选则默认每周同一天）</span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_CN.map((label, index) => (
                <Chip
                  key={label}
                  active={form.daysOfWeek.includes(index)}
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      daysOfWeek: f.daysOfWeek.includes(index)
                        ? f.daysOfWeek.filter((d) => d !== index)
                        : [...f.daysOfWeek, index],
                    }))
                  }
                >
                  {label}
                </Chip>
              ))}
            </div>
          </div>
        ) : null}

        <div className="col-span-2">
          <span className="field-label">子任务</span>
          <div className="space-y-1.5">
            {subtasks.map((st) => (
              <div key={st.id} className="flex items-center gap-2 rounded-xl border border-navy-100 px-3 py-1.5 dark:border-ink-800">
                <input
                  type="checkbox"
                  checked={st.done}
                  onChange={() => setSubtasks((list) => list.map((x) => (x.id === st.id ? { ...x, done: !x.done } : x)))}
                  className="h-3.5 w-3.5 accent-navy-700"
                />
                <input
                  value={st.title}
                  onChange={(e) => setSubtasks((list) => list.map((x) => (x.id === st.id ? { ...x, title: e.target.value } : x)))}
                  className="flex-1 bg-transparent text-[13px] text-navy-700 outline-none dark:text-ink-100"
                />
                <IconButton title="删除子任务" onClick={() => setSubtasks((list) => list.filter((x) => x.id !== st.id))}>
                  <Trash2 size={13} />
                </IconButton>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <TextInput
                value={newSubtask}
                placeholder="添加子任务后回车"
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newSubtask.trim()) {
                    setSubtasks((list) => [...list, { id: uid('st'), title: newSubtask.trim(), done: false }])
                    setNewSubtask('')
                  }
                }}
              />
              <Button
                onClick={() => {
                  if (!newSubtask.trim()) return
                  setSubtasks((list) => [...list, { id: uid('st'), title: newSubtask.trim(), done: false }])
                  setNewSubtask('')
                }}
              >
                <Plus size={13} />
                添加
              </Button>
            </div>
          </div>
        </div>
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

