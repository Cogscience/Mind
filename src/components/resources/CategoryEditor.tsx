import { Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cn, mergeResourceCategories } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { toast } from '../../store/ui'
import { Button } from '../ui'
import { TextInput } from '../ui/form'

/**
 * 资源分类管理：
 * - 传入 selected / onSelect 时用于「添加资源」弹窗里挑选分类
 * - 不传时就是纯粹的分类管理面板
 * 删除时若仍有资源在用，会阻止删除并提示，避免出现「没有分类的资源」。
 */
export function CategoryEditor({
  selected,
  onSelect,
  placeholder = '新增分类，例如：数据分析工具',
  showCounts = true,
}: {
  selected?: string
  onSelect?: (category: string) => void
  placeholder?: string
  showCounts?: boolean
}) {
  const resources = useWorkspaceStore((s) => s.resources)
  const settingsCategories = useWorkspaceStore((s) => s.settings.resourceCategories)
  const updateSettings = useWorkspaceStore((s) => s.updateSettings)
  const [draft, setDraft] = useState('')

  // 注意：合并结果是新数组，必须 useMemo，不能直接当 zustand 选择器用
  const categories = useMemo(
    () => mergeResourceCategories(settingsCategories, resources),
    [settingsCategories, resources],
  )

  const usageOf = (category: string) => resources.filter((r) => r.category === category).length

  const add = (raw: string) => {
    const value = raw.trim()
    if (!value) return
    if (categories.includes(value)) {
      toast('该分类已存在', 'warning')
      return
    }
    updateSettings({ resourceCategories: [...settingsCategories, value] })
    setDraft('')
    toast(`已添加分类「${value}」`, 'success')
  }

  const remove = (category: string) => {
    const used = usageOf(category)
    if (used > 0) {
      toast(`还有 ${used} 个资源属于「${category}」，请先修改它们的分类`, 'warning')
      return
    }
    updateSettings({ resourceCategories: settingsCategories.filter((c) => c !== category) })
    if (selected === category && onSelect) {
      onSelect(categories.find((c) => c !== category) ?? '')
    }
    toast(`已删除分类「${category}」`, 'warning')
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        {categories.length === 0 ? (
          <p className="text-[12.5px] text-navy-400">还没有分类，先添加一个吧。</p>
        ) : (
          categories.map((category) => {
            const isSelected = selected === category
            return (
              <span
                key={category}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border py-1.5 pl-3 pr-2 text-[12px] font-medium transition-colors',
                  isSelected
                    ? 'border-navy-800 bg-navy-800 text-white dark:border-ink-600 dark:bg-ink-700'
                    : 'border-navy-100 bg-white text-navy-600 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect?.(category)}
                  className="flex cursor-pointer items-center gap-1.5"
                  title={`选择「${category}」`}
                >
                  {category}
                  {showCounts ? (
                    <span className={cn('font-mono text-[10.5px]', isSelected ? 'text-white/70' : 'text-navy-400')}>
                      {usageOf(category)}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => remove(category)}
                  title={`删除分类「${category}」`}
                  className={cn(
                    'rounded-full p-0.5 transition-colors',
                    isSelected
                      ? 'text-white/70 hover:bg-white/20 hover:text-white'
                      : 'text-navy-300 hover:bg-navy-50 hover:text-danger-500 dark:hover:bg-ink-800',
                  )}
                >
                  <X size={12} />
                </button>
              </span>
            )
          })
        )}
      </div>

      <div className="flex gap-2">
        <TextInput
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add(draft)
          }}
        />
        <Button variant="primary" onClick={() => add(draft)} disabled={!draft.trim()}>
          <Plus size={14} />
          添加分类
        </Button>
      </div>
    </div>
  )
}

