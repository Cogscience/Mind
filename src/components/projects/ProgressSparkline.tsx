import { useId } from 'react'
import { resolveProjectColor } from '../../lib/utils'

/**
 * 进度曲线（手写 SVG 折线 + 渐变面积）：
 * 展示项目「近 N 周累计完成任务数」的走势，越往上说明这段时间推进得越多。
 */
export function ProgressSparkline({
  points,
  color = 'navy',
  height = 56,
  className,
}: {
  points: number[]
  /** 预设键或任意 hex 颜色 */
  color?: string
  height?: number
  className?: string
}) {
  const gradientId = useId()
  if (points.length === 0) return null

  const width = 160
  const padding = 4
  const max = Math.max(...points, 1)
  const stepX = points.length > 1 ? (width - padding * 2) / (points.length - 1) : 0

  const coords = points.map((value, index) => ({
    x: padding + index * stepX,
    y: height - padding - (value / max) * (height - padding * 2),
  }))

  const line = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
  const area = `${padding},${height - padding} ${line} ${(padding + (points.length - 1) * stepX).toFixed(1)},${
    height - padding
  }`
  const stroke = resolveProjectColor(color).hex
  const last = coords[coords.length - 1]

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={className}
      style={{ width: '100%', height }}
      role="img"
      aria-label="项目进度曲线"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gradientId})`} />
      <polyline
        points={line}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last.x} cy={last.y} r="2.6" fill={stroke} />
    </svg>
  )
}
