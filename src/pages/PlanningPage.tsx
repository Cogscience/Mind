import { CalendarRange, ChevronLeft, ChevronRight, Target } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { PlanGoal, PlanScope } from '../types'
import { MONTHS, YEAR_HALVES, monthKey, yearHalfKey } from '../lib/planning'
import { useWorkspaceStore } from '../store/workspace'
import { cn, percent } from '../lib/utils'
import { PageHeader } from '../components/layout/PageHeader'
import { TrashDropZone } from '../components/calendar/TrashDropZone'
import { GoalList } from '../components/planning/GoalList'
import { ConfirmDialog } from '../components/ui/Modal'
import { Badge, Button, Card, CardHeader, Chip, Progress } from '../components/ui'

type ViewMode = 'year' | 'month'

/** 学习计划：长期宏观目标（不进入任务 / 日历） */
export function PlanningPage({
  embedded = false,
  view: controlledView,
}: {
  embedded?: boolean
  view?: ViewMode
}) {
  const planGoals = useWorkspaceStore((s) => s.planGoals)
  const addPlanGoal = useWorkspaceStore((s) => s.addPlanGoal)
  const updatePlanGoal = useWorkspaceStore((s) => s.updatePlanGoal)
  const deletePlanGoal = useWorkspaceStore((s) => s.deletePlanGoal)
  const togglePlanGoal = useWorkspaceStore((s) => s.togglePlanGoal)

  const [internalView, setInternalView] = useState<ViewMode>('year')
  const view = controlledView ?? internalView
  const setView = (next: ViewMode) => setInternalView(next)
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [dragging, setDragging] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<PlanGoal | null>(null)

  useEffect(() => {
    if (!dragging) return
    const finishDrag = () => setDragging(false)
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
  }, [dragging])
  const now = new Date()
  const thisYear = now.getFullYear()
  const thisMonthKey = monthKey(thisYear, now.getMonth() + 1)
  const thisHalfKey = yearHalfKey(thisYear, now.getMonth() < 6 ? 'H1' : 'H2')

  const goalsOf = (scope: PlanScope, period: string): PlanGoal[] =>
    planGoals.filter((goal) => goal.scope === scope && goal.period === period)

  const statsOf = (goals: PlanGoal[]) => ({
    total: goals.length,
    done: goals.filter((goal) => goal.done).length,
    rate: percent(goals.filter((goal) => goal.done).length, goals.length),
  })

  const yearGoals = useMemo(
    () => YEAR_HALVES.flatMap((item) => goalsOf('year', yearHalfKey(year, item.half))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planGoals, year],
  )
  const yearDone = yearGoals.filter((goal) => goal.done).length
  const monthGoals = useMemo(
    () => MONTHS.flatMap((month) => goalsOf('month', monthKey(year, month.month))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planGoals, year],
  )
  const monthDone = monthGoals.filter((goal) => goal.done).length

  return (
    <>
      {!embedded ? (
        <PageHeader
          title="学习计划"
          description={`长期宏观规划 · ${year} 年目标 ${yearDone}/${yearGoals.length}、月度目标 ${monthDone}/${monthGoals.length} 已完成`}
          actions={
            <div className="flex items-center gap-1 rounded-xl border border-navy-100 bg-white p-1 dark:border-ink-800 dark:bg-ink-900">
              <Chip active={view === 'year'} onClick={() => setView('year')}>
                <span className="inline-flex items-center gap-1">
                  <Target size={12} />
                  年视图
                </span>
              </Chip>
              <Chip active={view === 'month'} onClick={() => setView('month')}>
                <span className="inline-flex items-center gap-1">
                  <CalendarRange size={12} />
                  月视图
                </span>
              </Chip>
            </div>
          }
        />
      ) : null}

      {view === 'year' ? (
        <Card>
          <CardHeader
            title={`${year} 年度目标`}
            action={
              <div className="flex items-center gap-1.5">
                <Badge className="border-navy-100 bg-white font-mono text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                  {yearDone}/{yearGoals.length} 完成
                </Badge>
                <Button size="sm" onClick={() => setYear((value) => value - 1)}>
                  <ChevronLeft size={14} />
                </Button>
                <Button size="sm" onClick={() => setYear(thisYear)}>
                  今年
                </Button>
                <Button size="sm" onClick={() => setYear((value) => value + 1)}>
                  <ChevronRight size={14} />
                </Button>
              </div>
            }
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {YEAR_HALVES.map((item) => {
              const key = yearHalfKey(year, item.half)
              const goals = goalsOf('year', key)
              const stats = statsOf(goals)
              const isCurrent = key === thisHalfKey
              return (
                <div
                  key={key}
                  className={cn(
                    'flex min-h-[360px] flex-col rounded-2xl bg-white p-4 dark:bg-ink-950',
                    isCurrent
                      ? 'aurora-border-card border border-transparent'
                      : 'border border-navy-100 dark:border-ink-800',
                  )}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <h3 className="text-[17px] font-black text-navy-900 dark:text-ink-50">{item.label}</h3>
                      <span className="font-mono text-[11.5px] text-navy-400 dark:text-ink-400">{item.range}</span>
                      {isCurrent ? (
                        <Badge className="border-accent-500 bg-accent-500 px-1.5 text-white dark:border-white/40 dark:bg-white/20 dark:text-white">
                          当前
                        </Badge>
                      ) : null}
                    </div>
                    <span className="font-mono text-[11.5px] text-navy-400 dark:text-ink-400">
                      {stats.done}/{stats.total}
                    </span>
                  </div>
                  <Progress
                    value={stats.rate}
                    className="mb-3 h-1.5"
                    barClassName="progress-aurora"
                  />
                  <div className="flex-1">
                    <GoalList
                      goals={goals}
                      placeholder={`给 ${year} 年${item.label}写目标，回车添加`}
                      onAdd={(text) => addPlanGoal('year', key, text)}
                      onToggle={togglePlanGoal}
                      onUpdate={(id, text) => updatePlanGoal(id, { text })}
                      onDragStart={() => setDragging(true)}
                      onDragEnd={() => setDragging(false)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title={`${year} 年月度目标`}
            action={
              <div className="flex items-center gap-1.5">
                <Badge className="border-navy-100 bg-white font-mono text-navy-500 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">
                  {monthDone}/{monthGoals.length} 完成
                </Badge>
                <Button size="sm" onClick={() => setYear((value) => value - 1)}>
                  <ChevronLeft size={14} />
                </Button>
                <Button size="sm" onClick={() => setYear(thisYear)}>
                  今年
                </Button>
                <Button size="sm" onClick={() => setYear((value) => value + 1)}>
                  <ChevronRight size={14} />
                </Button>
              </div>
            }
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MONTHS.map((month) => {
              const key = monthKey(year, month.month)
              const goals = goalsOf('month', key)
              const stats = statsOf(goals)
              const isCurrent = key === thisMonthKey
              return (
                <div
                  key={key}
                  className={cn(
                    'flex min-h-[148px] flex-col rounded-2xl bg-white p-2.5 dark:bg-ink-950',
                    isCurrent
                      ? 'aurora-border-card border border-transparent'
                      : 'border border-navy-100 dark:border-ink-800',
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <h3 className="text-[15px] font-black text-navy-900 dark:text-ink-50">{month.label}</h3>
                      {isCurrent ? (
                        <Badge className="border-accent-500 bg-accent-500 px-1.5 text-white dark:border-white/40 dark:bg-white/20 dark:text-white">
                          本月
                        </Badge>
                      ) : null}
                    </div>
                    <span className="font-mono text-[10.5px] text-navy-400 dark:text-ink-400">
                      {stats.done}/{stats.total}
                    </span>
                  </div>
                  <Progress
                    value={stats.rate}
                    className="mb-2 h-1"
                    barClassName="progress-aurora"
                  />
                  <div className="flex-1">
                    <GoalList
                      goals={goals}
                      compact
                      placeholder={`给 ${month.label} 写目标，回车添加`}
                      onAdd={(text) => addPlanGoal('month', key, text)}
                      onToggle={togglePlanGoal}
                      onUpdate={(id, text) => updatePlanGoal(id, { text })}
                      onDragStart={() => setDragging(true)}
                      onDragEnd={() => setDragging(false)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {/* 拖拽到屏幕底部删除（与周视图一致） */}
      <TrashDropZone
        active={dragging}
        onDrop={(goalId) => {
          setDragging(false)
          const goal = planGoals.find((item) => item.id === goalId)
          if (goal) setPendingDelete(goal)
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="确定要删除该目标吗？"
        description={`「${pendingDelete?.text ?? ''}」删除后可在侧边栏点「撤销」找回。`}
        confirmText="确定"
        cancelText="取消"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deletePlanGoal(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </>
  )
}
