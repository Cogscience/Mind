import { cn, resolveProjectColor } from '../../lib/utils'

/** 环形进度（纯 SVG，无额外依赖）：项目进度的主要视觉符号 */
export function ProjectProgressRing({
  value,
  size = 64,
  thickness = 6,
  color = 'navy',
  className,
  showValue = true,
}: {
  value: number
  size?: number
  thickness?: number
  /** 预设键或任意 hex 颜色 */
  color?: string
  className?: string
  showValue?: boolean
}) {
  const safe = Math.max(0, Math.min(100, Math.round(value)))
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  const dash = (safe / 100) * circumference
  const stroke = resolveProjectColor(color).hex

  return (
    <div
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={stroke} strokeOpacity={0.14} strokeWidth={thickness} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          style={{ transition: 'stroke-dasharray 400ms ease' }}
        />
      </svg>
      {showValue ? (
        <span
          className="absolute inset-0 flex items-center justify-center font-mono font-bold text-navy-900 dark:text-ink-50"
          style={{ fontSize: Math.max(11, Math.round(size * 0.26)) }}
        >
          {safe}%
        </span>
      ) : null}
    </div>
  )
}

