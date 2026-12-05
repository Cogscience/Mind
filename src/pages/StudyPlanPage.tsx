import { CalendarDays, CalendarRange, Target } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { Chip } from '../components/ui'
import { CalendarPage } from './CalendarPage'
import { PlanningPage } from './PlanningPage'

export type StudyPlanView = 'week' | 'month' | 'semester'

const VIEW_OPTIONS: Array<{
  key: StudyPlanView
  label: string
  icon: typeof CalendarDays
}> = [
  { key: 'week', label: '周视图', icon: CalendarDays },
  { key: 'month', label: '月视图', icon: CalendarRange },
  { key: 'semester', label: '学期视图', icon: Target },
]

export function StudyPlanPage({ initialView = 'week' }: { initialView?: StudyPlanView }) {
  const [view, setView] = useState<StudyPlanView>(initialView)

  return (
    <>
      <PageHeader
        title="学习计划"
        description="周视图用于安排任务与打卡；月视图和学期视图用于记录长期目标。"
        actions={
          <div
            data-study-plan-tabs
            className="flex items-center gap-1 rounded-xl border border-navy-100 bg-white p-1 dark:border-ink-800 dark:bg-ink-900"
          >
            {VIEW_OPTIONS.map(({ key, label, icon: Icon }) => (
              <Chip key={key} active={view === key} onClick={() => setView(key)}>
                <span className="inline-flex items-center gap-1.5">
                  <Icon size={12} />
                  {label}
                </span>
              </Chip>
            ))}
          </div>
        }
      />

      {view === 'week' ? (
        <CalendarPage embedded />
      ) : (
        <PlanningPage embedded view={view} />
      )}
    </>
  )
}
