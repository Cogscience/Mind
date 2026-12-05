import {
  Bell,
  BellRing,
  BookOpen,
  CalendarCheck,
  Clock,
  Dumbbell,
  FlaskConical,
  PartyPopper,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Reminder, ReminderMode, ReminderType } from '../../types'
import { diffDays, endOfWeek, relativeDayLabel, todayISO } from '../../lib/date'
import { sendSystemNotification } from '../../lib/desktopBridge'
import { cn, reminderTone } from '../../lib/utils'
import { formatIntervalCN, getNextIntervalTriggerMs } from '../../hooks/useReminderNotifications'
import { useWorkspaceStore } from '../../store/workspace'
import { toast } from '../../store/ui'
import { Modal, ConfirmDialog } from '../ui/Modal'
import { Badge, Button, Card, CardHeader, IconButton } from '../ui'
import { Field, Select, TextInput } from '../ui/form'

/** 提醒类型：学习（红）/ 科研（紫）/ 活动（蓝）/ 运动（黄） */
const TYPE_META: Record<ReminderType, { label: string; icon: typeof BookOpen; dot: string }> = {
  study: { label: '学习', icon: BookOpen, dot: 'bg-danger-400' },
  research: { label: '科研', icon: FlaskConical, dot: 'bg-violet-400' },
  activity: { label: '活动', icon: PartyPopper, dot: 'bg-sky-400' },
  sport: { label: '运动', icon: Dumbbell, dot: 'bg-gold-400' },
}

const TYPE_ORDER: ReminderType[] = ['study', 'research', 'activity', 'sport']
const TYPE_ACTIVE: Record<ReminderType, string> = {
  study: 'border-danger-500 bg-danger-500 text-white',
  research: 'border-violet-500 bg-violet-500 text-white',
  activity: 'border-sky-500 bg-sky-500 text-white',
  sport: 'border-gold-500 bg-gold-500 text-white',
}

const INTERVAL_PRESETS = [
  { label: '30 分钟', value: 30, unit: 'minute' as const },
  { label: '1 小时', value: 1, unit: 'hour' as const },
  { label: '2 小时', value: 2, unit: 'hour' as const },
  { label: '3 小时', value: 3, unit: 'hour' as const },
]

function defaultNextTime(): string {
  const d = new Date(Date.now() + 10 * 60_000)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function formatNextIntervalTime(reminder: Reminder): string {
  const nextMs = getNextIntervalTriggerMs(reminder, Date.now())
  if (nextMs === null) return ''
  const next = new Date(nextMs)
  const hhmm = `${String(next.getHours()).padStart(2, '0')}:${String(next.getMinutes()).padStart(2, '0')}`
  const nextIso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
  if (nextIso === todayISO()) return hhmm
  return `${next.getMonth() + 1}/${next.getDate()} ${hhmm}`
}

export function RemindersPanel() {
  const reminders = useWorkspaceStore((s) => s.reminders)
  const projects = useWorkspaceStore((s) => s.projects)
  const createReminder = useWorkspaceStore((s) => s.createReminder)
  const updateReminder = useWorkspaceStore((s) => s.updateReminder)
  const toggleReminderDone = useWorkspaceStore((s) => s.toggleReminderDone)
  const toggleReminderEnabled = useWorkspaceStore((s) => s.toggleReminderEnabled)
  const deleteReminder = useWorkspaceStore((s) => s.deleteReminder)

  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Reminder | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Reminder | null>(null)
  const [form, setForm] = useState<{
    title: string
    type: ReminderType
    mode: ReminderMode
    date: string
    time: string
    intervalValue: number
    intervalUnit: 'minute' | 'hour'
    projectId: string
    note: string
  }>({
    title: '',
    type: 'research',
    mode: 'scheduled',
    date: todayISO(),
    time: defaultNextTime(),
    intervalValue: 1,
    intervalUnit: 'hour',
    projectId: '',
    note: '',
  })

  const upcoming = useMemo(
    () =>
      reminders
        .filter((r) => !r.done)
        .sort((a, b) => {
          const aInterval = (a.mode ?? 'scheduled') === 'interval' ? 0 : 1
          const bInterval = (b.mode ?? 'scheduled') === 'interval' ? 0 : 1
          if (aInterval !== bInterval) return aInterval - bInterval
          return `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`)
        }),
    [reminders],
  )

  const intervalCount = reminders.filter((r) => !r.done && (r.mode ?? 'scheduled') === 'interval' && r.enabled !== false).length
  const pendingCount = reminders.filter((r) => !r.done).length
  const overdueCount = reminders.filter(
    (r) => !r.done && (r.mode ?? 'scheduled') !== 'interval' && r.date < todayISO(),
  ).length
  const weekEnd = endOfWeek(todayISO())
  const thisWeekCount = reminders.filter(
    (r) => !r.done && (r.mode ?? 'scheduled') !== 'interval' && r.date >= todayISO() && r.date <= weekEnd,
  ).length
  const doneCount = reminders.length - pendingCount

  const computedIntervalMinutes =
    form.intervalUnit === 'hour'
      ? Math.max(1, Math.round(form.intervalValue * 60))
      : Math.max(1, Math.round(form.intervalValue))

  const submit = () => {
    if (!form.title.trim()) return
    const payload = {
      title: form.title.trim(),
      type: form.type,
      mode: form.mode,
      date: form.date || todayISO(),
      time: form.time || '09:00',
      intervalMinutes: form.mode === 'interval' ? computedIntervalMinutes : null,
      enabled: true,
      projectId: form.projectId || null,
      note: form.note,
    }
    if (editing) {
      updateReminder(editing.id, payload)
    } else {
      createReminder(payload)
    }
    setEditing(null)
    setOpen(false)
  }

  const openCreate = () => {
    setEditing(null)
    setForm({
      title: '',
      type: 'research',
      mode: 'scheduled',
      date: todayISO(),
      time: defaultNextTime(),
      intervalValue: 1,
      intervalUnit: 'hour',
      projectId: '',
      note: '',
    })
    setOpen(true)
  }

  const openEdit = (reminder: Reminder) => {
    const mode: ReminderMode = reminder.mode ?? 'scheduled'
    const mins = reminder.intervalMinutes ?? 60
    const isHour = mins >= 60 && mins % 60 === 0
    setEditing(reminder)
    setForm({
      title: reminder.title,
      type: reminder.type,
      mode,
      date: reminder.date || todayISO(),
      time: reminder.time ?? '09:00',
      intervalValue: isHour ? mins / 60 : mins,
      intervalUnit: isHour ? 'hour' : 'minute',
      projectId: reminder.projectId ?? '',
      note: reminder.note,
    })
    setOpen(true)
  }

  const testNotification = () => {
    sendSystemNotification('Mind 提醒通知测试', '系统通知已开启，定时和循环提醒都会推送到这里。')
    toast('已发送一条测试系统通知', 'info')
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="提醒通知"
        action={
          <div className="flex items-center gap-1.5">
            <IconButton title="测试电脑系统通知" onClick={testNotification}>
              <BellRing size={14} />
            </IconButton>
            <Button variant="soft" size="sm" onClick={openCreate}>
              <Plus size={13} />
              添加
            </Button>
          </div>
        }
      />

      <div className="flex max-h-[215px] flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
        {upcoming.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-navy-100 px-4 py-8 text-center text-[12.5px] text-navy-400 dark:border-ink-800">
            暂无提醒通知，点击「添加」创建定时或循环电脑通知。
          </p>
        ) : (
          upcoming.map((reminder) => {
            const meta = TYPE_META[reminder.type] ?? TYPE_META.research
            const Icon = meta.icon
            const isInterval = (reminder.mode ?? 'scheduled') === 'interval'
            const isPaused = isInterval && reminder.enabled === false
            const project = projects.find((p) => p.id === reminder.projectId)
            const overdue = !isInterval && diffDays(reminder.date, todayISO()) < 0
            const isToday = !isInterval && diffDays(reminder.date, todayISO()) === 0

            return (
              <div
                key={reminder.id}
                className={cn(
                  'group rounded-2xl border px-4 py-3 transition-opacity',
                  isPaused && 'opacity-60',
                  overdue
                    ? 'border-danger-200 bg-danger-50/60 dark:border-danger-900 dark:bg-danger-900/20'
                    : 'border-navy-100 bg-white dark:border-ink-800 dark:bg-ink-950',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-navy-800 dark:text-ink-100">
                      {reminder.title}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-navy-400">
                      <Badge className={reminderTone(reminder.type)}>
                        <Icon size={10} />
                        {meta.label}
                      </Badge>

                      {isInterval ? (
                        <>
                          <Badge className="border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200">
                            <Repeat size={10} />
                            每 {formatIntervalCN(reminder.intervalMinutes ?? 60)}
                          </Badge>
                          <span>·</span>
                          <span>{isPaused ? '已暂停' : `下次 ${formatNextIntervalTime(reminder)}`}</span>
                        </>
                      ) : (
                        <>
                          <span>·</span>
                          <span className={overdue || isToday ? 'font-semibold text-danger-500' : ''}>
                            {relativeDayLabel(reminder.date)}
                            {reminder.time ? ` ${reminder.time}` : ''}
                          </span>
                          {reminder.lastNotifiedAt ? (
                            <Badge className="border-mint-200 bg-mint-50 text-mint-700 dark:border-mint-800 dark:bg-mint-900/30 dark:text-mint-200">
                              <Bell size={10} />
                              已通知
                            </Badge>
                          ) : null}
                        </>
                      )}

                      {project ? (
                        <>
                          <span>·</span>
                          <span className="truncate">{project.name}</span>
                        </>
                      ) : null}
                    </p>
                    {reminder.note ? (
                      <p className="mt-1 line-clamp-2 text-[11.5px] text-navy-400">{reminder.note}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {isInterval ? (
                      <IconButton
                        title={isPaused ? '恢复循环通知' : '暂停循环通知'}
                        onClick={() => toggleReminderEnabled(reminder.id)}
                      >
                        {isPaused ? <Play size={14} /> : <Pause size={14} />}
                      </IconButton>
                    ) : (
                      <IconButton
                        title="标记完成"
                        onClick={() => toggleReminderDone(reminder.id)}
                        className="opacity-0 group-hover:opacity-100"
                      >
                        <CalendarCheck size={14} />
                      </IconButton>
                    )}
                    <IconButton
                      title="修改通知"
                      onClick={() => openEdit(reminder)}
                      className="opacity-0 group-hover:opacity-100"
                    >
                      <Pencil size={14} />
                    </IconButton>
                    <IconButton
                      title="删除通知"
                      onClick={() => setPendingDelete(reminder)}
                      className="opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-navy-50 pt-3 text-[11.5px] text-navy-400 dark:border-ink-800">
        <span>
          待办 {pendingCount} 条 · 循环中 {intervalCount} 条{overdueCount > 0 ? ` · 逾期 ${overdueCount} 条` : ''}
        </span>
        <span>
          本周定时 {thisWeekCount} 条 · 已完成 {doneCount} 条
        </span>
      </div>

      <Modal
        open={open}
        title={editing ? '修改提醒通知' : '新建提醒通知'}
        subtitle="到点将通过电脑系统通知弹窗提醒你"
        onClose={() => {
          setOpen(false)
          setEditing(null)
        }}
        width="max-w-lg"
        footer={
          <>
            <Button
              onClick={() => {
                setOpen(false)
                setEditing(null)
              }}
            >
              取消
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              disabled={!form.title.trim() || (form.mode === 'interval' && computedIntervalMinutes < 1)}
            >
              {editing ? '保存修改' : '创建通知'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          {/* 通知方式切换：定时通知 / 循环通知 */}
          <div className="col-span-2">
            <span className="field-label">通知方式</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, mode: 'scheduled' }))}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-[13px] font-semibold transition-colors',
                  form.mode === 'scheduled'
                    ? 'border-navy-800 bg-navy-800 text-white dark:border-accent-500 dark:bg-accent-500'
                    : 'border-navy-100 bg-white text-navy-600 hover:border-navy-300 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200',
                )}
              >
                <Clock size={14} />
                定时通知
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, mode: 'interval' }))}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-[13px] font-semibold transition-colors',
                  form.mode === 'interval'
                    ? 'border-navy-800 bg-navy-800 text-white dark:border-accent-500 dark:bg-accent-500'
                    : 'border-navy-100 bg-white text-navy-600 hover:border-navy-300 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200',
                )}
              >
                <Repeat size={14} />
                循环通知
              </button>
            </div>
          </div>

          <Field label="事项名称" className="col-span-2">
            <TextInput
              autoFocus
              value={form.title}
              placeholder={form.mode === 'interval' ? '例如：喝水、起身活动一下、远眺护眼' : '例如：组会汇报、提交论文返修'}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </Field>

          {form.mode === 'scheduled' ? (
            <>
              <Field label="通知日期">
                <TextInput
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                />
              </Field>
              <Field label="通知时间">
                <TextInput
                  type="time"
                  value={form.time}
                  onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))}
                />
              </Field>
            </>
          ) : (
            <>
              <Field label="首次通知日期">
                <TextInput
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                />
              </Field>
              <Field label="首次通知时间">
                <TextInput
                  type="time"
                  value={form.time}
                  onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))}
                />
              </Field>
              <div className="col-span-2 space-y-2.5">
                <span className="field-label">之后循环间隔</span>
                <div className="flex flex-wrap gap-2">
                  {INTERVAL_PRESETS.map((preset) => {
                    const active = form.intervalValue === preset.value && form.intervalUnit === preset.unit
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({ ...f, intervalValue: preset.value, intervalUnit: preset.unit }))
                        }
                        className={cn(
                          'rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
                          active
                            ? 'border-accent-500 bg-accent-500 text-white'
                            : 'border-navy-100 bg-white text-navy-600 hover:border-navy-300 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200',
                        )}
                      >
                        每 {preset.label}
                      </button>
                    )
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[12.5px] text-navy-500 dark:text-ink-300">每隔</span>
                  <TextInput
                    type="number"
                    min={1}
                    max={1440}
                    value={form.intervalValue}
                    onChange={(e) => setForm((f) => ({ ...f, intervalValue: Math.max(1, Number(e.target.value) || 1) }))}
                    className="w-24"
                  />
                  <Select
                    value={form.intervalUnit}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, intervalUnit: e.target.value === 'hour' ? 'hour' : 'minute' }))
                    }
                    className="w-28"
                  >
                    <option value="minute">分钟</option>
                    <option value="hour">小时</option>
                  </Select>
                  <span className="text-[12.5px] text-navy-500 dark:text-ink-300">通知一次</span>
                </div>
              </div>
            </>
          )}

          <div className="col-span-2">
            <span className="field-label">分类</span>
            <div className="flex flex-wrap gap-2">
              {TYPE_ORDER.map((type) => {
                const meta = TYPE_META[type]
                const Icon = meta.icon
                const active = form.type === type
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, type }))}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors',
                      active
                        ? TYPE_ACTIVE[type]
                        : 'border-navy-100 bg-white text-navy-600 hover:border-navy-300 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200',
                    )}
                  >
                    <Icon size={13} />
                    {meta.label}
                  </button>
                )
              })}
            </div>
          </div>

          <Field label="关联项目" className="col-span-2">
            <Select value={form.projectId} onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}>
              <option value="">不关联</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="通知备注（可选）" className="col-span-2">
            <TextInput
              value={form.note}
              placeholder="弹窗中展示的补充提示内容…"
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="删除提醒通知"
        description={`确认删除「${pendingDelete?.title ?? ''}」？删除后可通过「撤销」找回。`}
        danger
        confirmText="删除"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteReminder(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </Card>
  )
}
