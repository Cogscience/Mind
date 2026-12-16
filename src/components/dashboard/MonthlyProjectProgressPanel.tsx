import { CheckCircle2, ChevronLeft, ChevronRight, Circle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { addMonths, diffDays, formatDateShort, todayISO, toLocalDate } from '../../lib/date'
import { cn, percent, resolveProjectColor } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Button, Card, CardHeader, Dot, IconButton, Progress } from '../ui'

const UPCOMING_WINDOW_DAYS = 14

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-')
  return `${y}年${Number(m)}月`
}

function formatCountdown(remain: number): string {
  if (remain < 0) return `逾期${Math.abs(remain)}天`
  if (remain === 0) return '今天截止'
  return `剩 ${remain}天`
}

function countdownClass(remain: number): string {
  if (remain <= 0) return 'bg-rose-600 text-white dark:bg-rose-500'
  if (remain <= 3) return 'bg-rose-100 text-rose-700 dark:bg-rose-500/30 dark:text-rose-200'
  return 'bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'
}

export function MonthlyProjectProgressPanel() {
  const projects = useWorkspaceStore((s) => s.projects)
  const projectStages = useWorkspaceStore((s) => s.projectStages)
  const tasks = useWorkspaceStore((s) => s.tasks)
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const monthlyProjectNotes = useWorkspaceStore((s) => s.monthlyProjectNotes)
  const setMonthlyProjectNote = useWorkspaceStore((s) => s.setMonthlyProjectNote)

  const today = todayISO()
  const currentMonthKey = today.slice(0, 7)
  const [monthCursor, setMonthCursor] = useState(() => `${currentMonthKey}-01`)

  const monthKey = monthCursor.slice(0, 7)
  const isCurrentMonth = monthKey === currentMonthKey

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== 'archived'),
    [projects],
  )

  const rows = useMemo(() => {
    return activeProjects.map((project) => {
      const pTasks = tasks.filter((t) => t.projectId === project.id && t.status !== 'skipped')
      const done = pTasks.filter((t) => t.status === 'done').length
      const monthDone = pTasks.filter(
        (t) => t.status === 'done' && (toLocalDate(t.completedAt) || t.scheduledDate || '').startsWith(monthKey),
      ).length
      const rate = percent(done, pTasks.length)
      const palette = resolveProjectColor(project.color)

      const stagesDue = projectStages
        .filter((stage) => {
          if (stage.projectId !== project.id || !stage.endDate) return false
          const stageTasks = pTasks.filter((t) => t.stageId === stage.id)
          const allDone = stageTasks.length > 0 && stageTasks.every((t) => t.status === 'done')
          if (allDone) return false
          if (isCurrentMonth) {
            const remain = diffDays(stage.endDate, today)
            return stage.endDate.startsWith(monthKey) || remain <= UPCOMING_WINDOW_DAYS
          }
          return stage.endDate.startsWith(monthKey)
        })
        .map((stage) => ({
          stage,
          remain: diffDays(stage.endDate, today),
        }))
        .sort((a, b) => a.stage.endDate.localeCompare(b.stage.endDate))

      const tasksDue = pTasks
        .filter((task) => {
          if (task.status === 'done' || task.scheduledDate || !task.dueDate) return false
          if (isCurrentMonth) {
            const remain = diffDays(task.dueDate, today)
            return task.dueDate.startsWith(monthKey) || remain <= UPCOMING_WINDOW_DAYS
          }
          return task.dueDate.startsWith(monthKey)
        })
        .map((task) => ({
          task,
          remain: diffDays(task.dueDate as string, today),
        }))
        .sort((a, b) => (a.task.dueDate ?? '').localeCompare(b.task.dueDate ?? ''))

      return {
        project,
        total: pTasks.length,
        done,
        monthDone,
        rate,
        palette,
        stagesDue,
        tasksDue,
        noteKey: `${monthKey}::${project.id}`,
      }
    })
  }, [activeProjects, tasks, projectStages, isCurrentMonth, monthKey, today])

  const totalMonthDone = rows.reduce((sum, r) => sum + r.monthDone, 0)

  return (
    <Card>
      <CardHeader
        title={
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span>项目进展</span>
            <span className="font-mono text-[14px] font-bold text-navy-800 dark:text-ink-100">
              {formatMonthLabel(monthKey)}
            </span>
            <Badge className="border-accent-200 bg-accent-50 font-mono text-[11px] font-semibold text-accent-700 dark:border-accent-400/50 dark:bg-accent-500/20 dark:text-accent-200">
              本月推进 +{totalMonthDone} 项
            </Badge>
          </div>
        }
        action={
          <div className="flex items-center gap-1.5">
            {!isCurrentMonth ? (
              <Button variant="ghost" size="xs" onClick={() => setMonthCursor(`${currentMonthKey}-01`)}>
                回到本月
              </Button>
            ) : null}
            <IconButton title="上个月" onClick={() => setMonthCursor((m) => addMonths(m, -1))}>
              <ChevronLeft size={16} />
            </IconButton>
            <IconButton title="下个月" onClick={() => setMonthCursor((m) => addMonths(m, 1))}>
              <ChevronRight size={16} />
            </IconButton>
          </div>
        }
      />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-navy-200/80 py-10 text-center text-[12.5px] text-navy-400 dark:border-ink-700 dark:text-ink-400">
          暂无进行中的项目，去「项目管理」创建一个吧
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-navy-100 dark:border-ink-800">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-navy-100 bg-navy-50/60 text-[11.5px] font-semibold text-navy-500 dark:border-ink-800 dark:bg-ink-900/60 dark:text-ink-300">
                <th className="w-[17%] px-3.5 py-2.5">项目</th>
                <th className="w-[19%] px-3.5 py-2.5">项目进展</th>
                <th className="w-[20%] px-3.5 py-2.5">快截止的子项目</th>
                <th className="w-[20%] px-3.5 py-2.5">快截止的任务</th>
                <th className="w-[24%] px-3.5 py-2.5">
                  <span>本月进展记录</span>
                  <span className="ml-1.5 font-normal text-[10.5px] text-navy-400 dark:text-ink-400">可编辑</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100 bg-white dark:divide-ink-800 dark:bg-ink-950/60">
              {rows.map(({ project, total, done, monthDone, rate, palette, stagesDue, tasksDue, noteKey }) => (
                <tr
                  key={project.id}
                  className="align-top transition-colors hover:bg-navy-50/35 dark:hover:bg-ink-900/40"
                >
                  {/* 1. 项目 */}
                  <td className="px-3.5 py-3">
                    <div className="flex items-center gap-2">
                      <Dot style={{ background: palette.hex }} />
                      <span className="text-[13px] font-bold text-navy-900 dark:text-ink-50">{project.name}</span>
                    </div>
                    {project.code ? (
                      <span className="mt-1 inline-block rounded-md bg-navy-100/70 px-1.5 py-0.5 text-[10.5px] font-medium text-navy-500 dark:bg-ink-800 dark:text-ink-300">
                        {project.code}
                      </span>
                    ) : null}
                  </td>

                  {/* 2. 项目进展 */}
                  <td className="px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="font-mono font-semibold text-navy-700 dark:text-ink-100">
                        {done}/{total} ({rate}%)
                      </span>
                      <span
                        className={cn(
                          'font-mono text-[11px] font-semibold',
                          monthDone > 0
                            ? 'text-accent-600 dark:text-accent-300'
                            : 'text-navy-400 dark:text-ink-400',
                        )}
                      >
                        本月 +{monthDone}
                      </span>
                    </div>
                    <Progress
                      value={rate}
                      className="mt-2 h-1.5"
                      barClassName={palette.barClass || undefined}
                      barStyle={palette.custom ? { background: palette.hex } : undefined}
                    />
                  </td>

                  {/* 3. 快截止的子项目 */}
                  <td className="px-3.5 py-3">
                    {stagesDue.length === 0 ? (
                      <span className="text-[12px] text-navy-300 dark:text-ink-500">—</span>
                    ) : (
                      <div className="space-y-1.5">
                        {stagesDue.map(({ stage, remain }) => (
                          <div key={stage.id} className="flex items-center justify-between gap-1.5 text-[12px]">
                            <span className="truncate font-medium text-navy-700 dark:text-ink-100" title={stage.title}>
                              {stage.title}
                            </span>
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-bold',
                                countdownClass(remain),
                              )}
                            >
                              {formatDateShort(stage.endDate)} · {formatCountdown(remain)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>

                  {/* 4. 快截止的任务 */}
                  <td className="px-3.5 py-3">
                    {tasksDue.length === 0 ? (
                      <span className="text-[12px] text-navy-300 dark:text-ink-500">—</span>
                    ) : (
                      <div className="space-y-1.5">
                        {tasksDue.map(({ task, remain }) => (
                          <div key={task.id} className="flex items-center justify-between gap-1.5 text-[12px]">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <button
                                type="button"
                                title="勾选完成"
                                onClick={() => toggleTaskDone(task.id)}
                                className="shrink-0 text-rose-400 transition-colors hover:text-accent-500 dark:text-rose-300"
                              >
                                {task.status === 'done' ? (
                                  <CheckCircle2 size={13} className="text-accent-500" />
                                ) : (
                                  <Circle size={13} />
                                )}
                              </button>
                              <span className="truncate font-medium text-navy-700 dark:text-ink-100" title={task.title}>
                                {task.title}
                              </span>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-bold',
                                countdownClass(remain),
                              )}
                            >
                              {formatDateShort(task.dueDate as string)} · {formatCountdown(remain)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>

                  {/* 5. 本月进展记录（可编辑） */}
                  <td className="px-3.5 py-2.5">
                    <textarea
                      rows={2}
                      value={monthlyProjectNotes[noteKey] ?? ''}
                      onChange={(event) => setMonthlyProjectNote(noteKey, event.target.value)}
                      placeholder="记录本月进展、卡点或计划..."
                      className="w-full resize-y rounded-lg border border-navy-100 bg-navy-50/35 px-2.5 py-1.5 text-[12px] leading-relaxed text-navy-800 outline-none transition-colors placeholder:text-navy-300 focus:border-accent-400 focus:bg-white dark:border-ink-800 dark:bg-ink-900/60 dark:text-ink-100 dark:placeholder:text-ink-500 dark:focus:border-accent-500 dark:focus:bg-ink-950"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
