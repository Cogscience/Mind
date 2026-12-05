import { CalendarRange, ChevronLeft, ChevronRight, Info, Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PlanGoal, PlanScope } from '../types'
import { ALL_SEMESTERS, MONTHS, SEMESTER_GROUPS, monthKey, semesterSubtitle } from '../lib/planning'
import { useWorkspaceStore } from '../store/workspace'
import { cn, percent } from '../lib/utils'
import { PageHeader } from '../components/layout/PageHeader'
import { GoalList } from '../components/planning/GoalList'
import { Badge, Button, Card, CardHeader, Chip, Progress } from '../components/ui'

type ViewMode = 'semester' | 'month'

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

  const [internalView, setInternalView] = useState<ViewMode>('semester')
  const view = controlledView ?? internalView
  const setView = (next: ViewMode) => setInternalView(next)
  const [year, setYear] = useState(() => new Date().getFullYear())
  const thisYear = new Date().getFullYear()
  const thisMonthKey = monthKey(thisYear, new Date().getMonth() + 1)

  const goalsOf = (scope: PlanScope, period: string): PlanGoal[] =>
    planGoals.filter((goal) => goal.scope === scope && goal.period === period)

  const statsOf = (goals: PlanGoal[]) => ({
    total: goals.length,
    done: goals.filter((goal) => goal.done).length,
    rate: percent(goals.filter((goal) => goal.done).length, goals.length),
  })

  const semesterTotal = ALL_SEMESTERS.reduce((sum, semester) => sum + goalsOf('semester', semester.key).length, 0)
  const semesterDone = planGoals.filter((goal) => goal.scope === 'semester' && goal.done).length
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
          description={`长期宏观规划 · 学期 ${semesterDone}/${semesterTotal}、${year} 年月度目标 ${monthDone}/${monthGoals.length} 已完成`}
          actions={
            <div className="flex items-center gap-1 rounded-xl border border-navy-100 bg-white p-1 dark:border-ink-800 dark:bg-ink-900">
              <Chip active={view === 'semester'} onClick={() => setView('semester')}>
                <span className="inline-flex items-center gap-1">
                  <Target size={12} />
                  学期视图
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

      <div className="mb-4 flex items-center gap-2 rounded-xl border border-navy-100 bg-white px-3 py-2 text-[12px] text-navy-500 dark:border-ink-800 dark:bg-ink-950 dark:text-ink-300">
        <Info size={13} className="shrink-0 text-accent-500" />
        这里记录的是长期目标，<strong className="font-semibold">不会参与任务管理和日历</strong>；需要执行时，再去
        「任务管理」把它拆成具体任务。
      </div>

      {view === 'semester' ? (
        <div className="space-y-4">
          {SEMESTER_GROUPS.map((group) => {
            const groupGoals = group.semesters.flatMap((semester) => goalsOf('semester', semester.key))
            const stats = statsOf(groupGoals)
            const accent = group.group === '硕士' ? 'navy' : 'violet'
            return (
              <Card key={group.group}>
                <CardHeader
                  title={group.label}
                  subtitle={`${group.semesters.length} 个学期 · ${stats.done}/${stats.total} 个目标已完成`}
                  action={
                    <div className="w-32">
                      <Progress
                        value={stats.rate}
                        barClassName={accent === 'navy' ? 'bg-navy-600' : 'bg-violet-500'}
                      />
                    </div>
                  }
                />
                <div className="space-y-2.5">
                  {group.semesters.map((semester) => {
                    const goals = goalsOf('semester', semester.key)
                    const semesterStats = statsOf(goals)
                    return (
                      <div
                        key={semester.key}
                        className={cn(
                          'rounded-2xl border border-navy-100 bg-white p-3 dark:border-ink-800 dark:bg-ink-950 md:grid md:grid-cols-[168px_minmax(0,1fr)] md:gap-4',
                          group.group === '硕士'
                            ? 'border-l-4 border-l-navy-300 dark:border-l-navy-500'
                            : 'border-l-4 border-l-violet-300 dark:border-l-violet-500',
                        )}
                      >
                        <div className="mb-3 md:mb-0">
                          <p className="text-[16px] font-black tracking-tight text-navy-900 dark:text-ink-50">
                            {semester.label}
                          </p>
                          <p className="mt-0.5 text-[11px] text-navy-400 dark:text-ink-400">{semesterSubtitle(semester)}</p>
                          <div className="mt-2 flex items-center gap-2">
                            <Progress
                              value={semesterStats.rate}
                              className="h-1 flex-1"
                              barClassName={group.group === '硕士' ? 'bg-navy-500' : 'bg-violet-500'}
                            />
                            <span className="shrink-0 font-mono text-[10.5px] text-navy-400 dark:text-ink-400">
                              {semesterStats.done}/{semesterStats.total}
                            </span>
                          </div>
                        </div>
                        <GoalList
                          goals={goals}
                          compact
                          placeholder={`给 ${semester.label} 写一条长期目标，回车添加`}
                          onAdd={(text) => addPlanGoal('semester', semester.key, text)}
                          onToggle={togglePlanGoal}
                          onUpdate={(id, text) => updatePlanGoal(id, { text })}
                          onDelete={deletePlanGoal}
                        />
                      </div>
                    )
                  })}
                </div>
              </Card>
            )
          })}
        </div>
      ) : (
        <Card>
          <CardHeader
            title={`${year} 年月度目标`}
            subtitle="每月写下这个月想达到的状态（同样不进入任务系统）"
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

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {MONTHS.map((month) => {
              const key = monthKey(year, month.month)
              const goals = goalsOf('month', key)
              const stats = statsOf(goals)
              const isCurrent = key === thisMonthKey
              return (
                <div
                  key={key}
                  className={cn(
                    'flex min-h-[184px] flex-col rounded-2xl border border-navy-100 p-3 dark:border-ink-800',
                    isCurrent
                      ? 'border-accent-300 bg-accent-50/40 ring-1 ring-accent-300/60 dark:border-accent-800 dark:bg-accent-900/10'
                      : 'bg-white dark:bg-ink-950',
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <h3 className="text-[15px] font-black text-navy-900 dark:text-ink-50">{month.label}</h3>
                      {isCurrent ? (
                        <Badge className="border-accent-200 bg-accent-100 px-1.5 text-accent-700 dark:border-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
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
                    barClassName={isCurrent ? 'bg-accent-500' : 'bg-navy-500'}
                  />
                  <div className="flex-1">
                    <GoalList
                      goals={goals}
                      compact
                      placeholder={`给 ${month.label} 写目标，回车添加`}
                      onAdd={(text) => addPlanGoal('month', key, text)}
                      onToggle={togglePlanGoal}
                      onUpdate={(id, text) => updatePlanGoal(id, { text })}
                      onDelete={deletePlanGoal}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}
    </>
  )
}
