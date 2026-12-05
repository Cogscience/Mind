import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { useUiStore } from '../../store/ui'
import { cn } from '../../lib/utils'

const TONE_STYLE = {
  info: 'border-navy-200 bg-white text-navy-700',
  success: 'border-accent-200 bg-accent-50 text-accent-800',
  warning: 'border-gold-200 bg-gold-50 text-gold-800',
  danger: 'border-danger-200 bg-danger-50 text-danger-700',
} as const

const TONE_ICON = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
} as const

export function ToastHost() {
  const toasts = useUiStore((s) => s.toasts)
  const dismiss = useUiStore((s) => s.dismissToast)

  if (toasts.length === 0) return null

  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => {
        const Icon = TONE_ICON[t.tone]
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => dismiss(t.id)}
            className={cn(
              'toast-item pointer-events-auto flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] font-medium shadow-pop',
              TONE_STYLE[t.tone],
            )}
          >
            <Icon size={15} />
            {t.message}
          </button>
        )
      })}
    </div>
  )
}
