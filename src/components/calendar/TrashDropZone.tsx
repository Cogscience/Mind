import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { cn } from '../../lib/utils'

/**
 * 拖拽删除区（类似微信朋友圈删图）：
 * 只有拖动任务时才出现，拖到附近变红，松手后由上层弹确认框。
 */
export function TrashDropZone({ active, onDrop }: { active: boolean; onDrop: (taskId: string) => void }) {
  const [hovering, setHovering] = useState(false)
  if (!active) return null

  return (
    <div
      data-trash-zone
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setHovering(true)
      }}
      onDragLeave={() => setHovering(false)}
      onDrop={(event) => {
        event.preventDefault()
        setHovering(false)
        const taskId = event.dataTransfer.getData('text/plain')
        if (taskId) onDrop(taskId)
      }}
      className={cn(
        'fixed bottom-6 left-1/2 z-40 flex w-[min(560px,92vw)] -translate-x-1/2 flex-col items-center gap-1 rounded-2xl border px-6 py-4 text-[13px] font-semibold shadow-pop transition-all duration-150',
        hovering
          ? 'scale-[1.02] border-danger-600 bg-danger-500 text-white'
          : 'border-navy-200 bg-white/95 text-navy-500 dark:border-ink-700 dark:bg-ink-900/95 dark:text-ink-200',
      )}
    >
      <Trash2 size={20} className="pointer-events-none" />
      <span className="pointer-events-none">{hovering ? '松手即可删除' : '拖到这里删除'}</span>
    </div>
  )
}

