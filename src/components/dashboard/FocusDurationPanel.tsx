import { TimerReset, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { todayISO } from '../../lib/date'
import { buildFocusSummaries, formatFocusDuration } from '../../lib/focus'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Card, CardHeader } from '../ui'

const SIZE = 208
const STROKE = 22
const RADIUS = 72
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function FocusDurationPanel({ now }: { now: Date }) {
  const tasks = useWorkspaceStore((s) => s.tasks)
  const projects = useWorkspaceStore((s) => s.projects)
  const taskFocusSessions = useWorkspaceStore((s) => s.taskFocusSessions)
  const taskFocusTimer = useWorkspaceStore((s) => s.taskFocusTimer)
  const deleteTaskFocus = useWorkspaceStore((s) => s.deleteTaskFocus)
  const date = todayISO()
  const summaries = useMemo(
    () => buildFocusSummaries(tasks, taskFocusSessions, taskFocusTimer, projects, date, now.getTime()),
    [tasks, taskFocusSessions, taskFocusTimer, projects, date, now],
  )
  const total = summaries.reduce((sum, item) => sum + item.seconds, 0)
  let offset = 0

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="专注时长"
        action={
          <Badge className="border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-100">
            <TimerReset size={11} />
            今日 {formatFocusDuration(total)}
          </Badge>
        }
      />

      <div className="flex flex-1 flex-col items-center justify-center gap-5 md:flex-row md:items-center">
        <div className="focus-chart relative shrink-0" data-focus-chart>
          <svg
            width={SIZE}
            height={SIZE}
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            role="img"
            aria-label={`今日专注时长 ${formatFocusDuration(total)}`}
          >
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth={STROKE}
              className="focus-track text-navy-100 dark:text-ink-800"
            />
            <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
              {summaries.map((summary) => {
                const length = total > 0 ? (summary.seconds / total) * CIRCUMFERENCE : 0
                const dashOffset = -offset
                offset += length
                return (
                  <circle
                    key={summary.taskId}
                    data-focus-slice={summary.taskId}
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={RADIUS}
                    fill="none"
                    stroke={summary.color}
                    strokeWidth={STROKE}
                    strokeDasharray={`${Math.max(0, length - 2)} ${CIRCUMFERENCE}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    strokeOpacity={0.9}
                    className="focus-slice"
                  />
                )
              })}
            </g>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[11px] font-medium text-navy-400">今日专注</span>
            <span className="mt-1 max-w-[126px] text-[18px] font-black leading-tight text-navy-900 dark:text-ink-50">
              {formatFocusDuration(total)}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 self-stretch">
          {summaries.length === 0 ? (
            <div className="flex h-full min-h-[136px] flex-col items-center justify-center rounded-xl border border-dashed border-navy-100 px-4 text-center dark:border-ink-800">
              <p className="text-[13px] font-semibold text-navy-600 dark:text-ink-200">今天还没有专注记录</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-navy-400">
                在下方今日任务中点击「开始」，完成后停止计时即可记录。
              </p>
            </div>
          ) : (
            <div className="grid max-h-[180px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">
              {summaries.map((summary) => (
                <div
                  key={summary.taskId}
                  className="flex min-w-0 items-center gap-2 rounded-xl border border-navy-100 bg-white px-2.5 py-2 dark:border-ink-800 dark:bg-ink-900/70"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: summary.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-semibold text-navy-700 dark:text-ink-100">
                      {summary.taskTitle}
                    </p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-navy-400">
                      {formatFocusDuration(summary.seconds)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-navy-300">
                    {total > 0 ? Math.round((summary.seconds / total) * 100) : 0}%
                  </span>
                  <button
                    type="button"
                    title={`清空「${summary.taskTitle}」的专注记录`}
                    aria-label={`清空「${summary.taskTitle}」的专注记录`}
                    onClick={() => deleteTaskFocus(summary.taskId)}
                    className="shrink-0 rounded p-1 text-navy-300 transition-colors hover:bg-danger-50 hover:text-danger-500 dark:hover:bg-danger-900/25 dark:hover:text-danger-300"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
