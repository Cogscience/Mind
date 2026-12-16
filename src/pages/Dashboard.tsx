import { FocusDurationPanel } from '../components/dashboard/FocusDurationPanel'
import { MonthlyProjectProgressPanel } from '../components/dashboard/MonthlyProjectProgressPanel'
import { RemindersPanel } from '../components/dashboard/RemindersPanel'
import { TodayTasksPanel } from '../components/dashboard/TodayTasksPanel'
import { WeeklySummaryPanel } from '../components/dashboard/WeeklySummaryPanel'
import { useClock } from '../hooks/useClock'

export function Dashboard() {
  const now = useClock()

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <div className="xl:col-span-5">
        <RemindersPanel />
      </div>
      <div className="xl:col-span-7">
        <FocusDurationPanel now={now} />
      </div>

      <div className="xl:col-span-12">
        <TodayTasksPanel now={now} />
      </div>

      <div className="xl:col-span-12">
        <WeeklySummaryPanel now={now} />
      </div>

      <div className="xl:col-span-12">
        <MonthlyProjectProgressPanel />
      </div>
    </div>
  )
}
