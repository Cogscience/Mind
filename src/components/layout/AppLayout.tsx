import { Outlet } from 'react-router-dom'
import { MobileBottomNav, MobileTopBar } from './MobileNav'
import { Sidebar } from './Sidebar'
import { ToastHost } from '../ui/ToastHost'
import { useCheckInReminder } from '../../hooks/useCheckInReminder'
import { useCloudSync } from '../../hooks/useCloudSync'
import { useReminderNotifications } from '../../hooks/useReminderNotifications'

export function AppLayout() {
  useCheckInReminder()
  useReminderNotifications()
  useCloudSync()

  return (
    <div className="flex min-h-screen w-full flex-col lg:flex-row">
      <MobileTopBar />
      <Sidebar />
      <main className="min-w-0 flex-1 px-3 pb-24 pt-3 lg:px-4 lg:pb-10 lg:pr-6 lg:pt-5">
        <div className="mx-auto w-full max-w-[1400px]">
          <Outlet />
        </div>
      </main>
      <MobileBottomNav />
      <ToastHost />
    </div>
  )
}
