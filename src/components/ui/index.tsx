import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'
import { cn } from '../../lib/utils'

/* ------------------------------ 卡片 ------------------------------ */

export function Card({
  className,
  padded = true,
  children,
}: {
  className?: string
  padded?: boolean
  children: ReactNode
}) {
  return <section className={cn('card', padded && 'card-pad', className)}>{children}</section>
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('mb-4 flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="card-title">{title}</h2>
        {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </header>
  )
}

/* ------------------------------ 按钮 ------------------------------ */

type ButtonVariant = 'primary' | 'soft' | 'ghost' | 'danger' | 'accent'
type ButtonSize = 'md' | 'sm' | 'xs'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  soft: 'btn-soft',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  accent: 'btn-accent',
}

const SIZES: Record<ButtonSize, string> = {
  md: '',
  sm: 'btn-sm',
  xs: 'btn-xs',
}

export function Button({
  variant = 'soft',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button type="button" className={cn('btn', VARIANTS[variant], SIZES[size], className)} {...rest}>
      {children}
    </button>
  )
}

export function IconButton({
  className,
  title,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-navy-400 transition-colors hover:bg-navy-50 hover:text-navy-700 dark:hover:bg-ink-900 dark:hover:text-ink-100',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

/* ------------------------------ 徽标 / 进度 ------------------------------ */

export function Badge({
  className,
  children,
  title,
  style,
}: {
  className?: string
  children: ReactNode
  title?: string
  style?: CSSProperties
}) {
  return (
    <span className={cn('badge', className)} title={title} style={style}>
      {children}
    </span>
  )
}

export function Dot({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={cn('inline-block h-1.5 w-1.5 shrink-0 rounded-full', className)} style={style} />
}

export function Progress({
  value,
  className,
  barClassName,
  barStyle,
}: {
  value: number
  className?: string
  barClassName?: string
  barStyle?: CSSProperties
}) {
  const safe = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-navy-100 dark:bg-canvas-dark/90', className)}
      role="progressbar"
      aria-valuenow={safe}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-300',
          barClassName ?? 'progress-accent',
        )}
        style={{ width: `${safe}%`, ...barStyle }}
      />
    </div>
  )
}

/* ------------------------------ 统计卡 ------------------------------ */

export function StatCard({
  label,
  value,
  hint,
  tone = 'navy',
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'navy' | 'accent' | 'gold' | 'danger'
}) {
  const toneClass = {
    navy: 'text-navy-900 dark:text-ink-50',
    accent: 'text-accent-600 dark:text-accent-300',
    gold: 'text-gold-600 dark:text-gold-300',
    danger: 'text-danger-500 dark:text-danger-300',
  }[tone]
  return (
    <div className="stat-card">
      <div className="text-[12.5px] text-navy-400 dark:text-ink-300">{label}</div>
      <div className={cn('stat-value mt-2', toneClass)}>{value}</div>
      {hint ? <div className="mt-1.5 text-[11.5px] text-navy-400">{hint}</div> : null}
    </div>
  )
}

/* ------------------------------ 空状态 ------------------------------ */

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-navy-100 px-6 py-10 text-center dark:border-ink-800">
      {icon ? <div className="mb-3 text-navy-300 dark:text-ink-600">{icon}</div> : null}
      <p className="text-[13.5px] font-semibold text-navy-700 dark:text-ink-100">{title}</p>
      {description ? <p className="mt-1 max-w-md text-[12.5px] text-navy-400">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

/* ------------------------------ 段落标题 ------------------------------ */

export function SectionHeading({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <div className="flex items-baseline gap-2">
        <span className="text-[13px] font-bold text-navy-800 dark:text-ink-100">{title}</span>
        {hint ? <span className="text-[11.5px] text-navy-400">{hint}</span> : null}
      </div>
      {action}
    </div>
  )
}

export function Chip({
  active,
  onClick,
  children,
  className,
}: {
  active?: boolean
  onClick?: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors',
        active
          ? 'chip-active'
          : 'border-navy-100 bg-white text-navy-600 hover:border-navy-300 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200',
        className,
      )}
    >
      {children}
    </button>
  )
}

