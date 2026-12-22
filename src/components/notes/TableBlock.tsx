import { AlignCenter, AlignLeft, AlignRight, Bold, Minus, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import type { TableCellStyle } from '../../lib/canvasNote'
import { cn } from '../../lib/utils'

const CELL_COLORS = [
  { label: '默认', value: '' },
  { label: '白色', value: '#f8fafc' },
  { label: '红色', value: '#f87171' },
  { label: '橙色', value: '#fb923c' },
  { label: '黄色', value: '#facc15' },
  { label: '绿色', value: '#4ade80' },
  { label: '蓝色', value: '#60a5fa' },
  { label: '紫色', value: '#c084fc' },
]

export function TableBlock({
  rows,
  cellStyles = {},
  onChange,
}: {
  rows: string[][]
  cellStyles?: Record<string, TableCellStyle>
  onChange: (nextRows: string[][], nextStyles: Record<string, TableCellStyle>) => void
}) {
  const [activeCell, setActiveCell] = useState<{ r: number; c: number } | null>(null)
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const colCount = Math.max(1, rows[0]?.length ?? 3)

  const cellKey = (r: number, c: number) => `${r}:${c}`
  const focusCell = (r: number, c: number) => {
    const nr = Math.max(0, Math.min(rows.length - 1, r))
    const nc = Math.max(0, Math.min(colCount - 1, c))
    setActiveCell({ r: nr, c: nc })
    const el = inputRefs.current[cellKey(nr, nc)]
    if (el) {
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }
  }
  const activeKey = activeCell ? cellKey(activeCell.r, activeCell.c) : null
  const activeStyle = activeKey ? cellStyles[activeKey] ?? {} : {}

  const setCell = (rIdx: number, cIdx: number, value: string) => {
    const next = rows.map((row, ri) =>
      ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? value : cell)) : row,
    )
    onChange(next, cellStyles)
  }

  const patchActiveCellStyle = (patch: Partial<TableCellStyle>) => {
    if (!activeKey) return
    onChange(rows, {
      ...cellStyles,
      [activeKey]: {
        ...(cellStyles[activeKey] ?? {}),
        ...patch,
      },
    })
  }

  const addRow = () => {
    onChange([...rows, Array.from({ length: colCount }, () => '')], cellStyles)
  }

  const removeRow = () => {
    if (rows.length <= 2) return
    onChange(rows.slice(0, -1), cellStyles)
  }

  const addCol = () => {
    onChange(
      rows.map((row, ri) => [...row, ri === 0 ? `列 ${row.length + 1}` : '']),
      cellStyles,
    )
  }

  const removeCol = () => {
    if (colCount <= 1) return
    onChange(
      rows.map((row) => row.slice(0, -1)),
      cellStyles,
    )
  }

  return (
    <div className="flex h-full flex-col overflow-hidden p-1.5">
      {/* 纯白清晰框线表格，无多余外框 */}
      <div className="flex-1 overflow-auto rounded-lg border border-navy-300 dark:border-white/75">
        <table className="w-full border-collapse text-[12.5px]">
          <tbody>
            {rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className={cn(
                  rIdx === 0 && 'bg-navy-100/40 font-semibold dark:bg-white/[0.08]',
                  rIdx > 0 && 'border-t border-navy-300 dark:border-white/75',
                )}
              >
                {row.map((cell, cIdx) => {
                  const st = cellStyles[cellKey(rIdx, cIdx)] ?? {}
                  const isFocused = activeCell?.r === rIdx && activeCell?.c === cIdx
                  return (
                    <td
                      key={cIdx}
                      className={cn(
                        'border-r border-navy-300 last:border-r-0 dark:border-white/75',
                        isFocused && 'bg-accent-500/15',
                      )}
                    >
                      <input
                        ref={(el) => {
                          inputRefs.current[cellKey(rIdx, cIdx)] = el
                        }}
                        value={cell}
                        onFocus={() => setActiveCell({ r: rIdx, c: cIdx })}
                        onChange={(e) => setCell(rIdx, cIdx, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp') {
                            e.preventDefault()
                            focusCell(rIdx - 1, cIdx)
                          } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
                            e.preventDefault()
                            focusCell(rIdx + 1, cIdx)
                          } else if (e.key === 'ArrowLeft') {
                            const el = e.currentTarget
                            if (el.selectionStart === 0 && el.selectionEnd === 0 && cIdx > 0) {
                              e.preventDefault()
                              focusCell(rIdx, cIdx - 1)
                            }
                          } else if (e.key === 'ArrowRight') {
                            const el = e.currentTarget
                            if (
                              el.selectionStart === el.value.length &&
                              el.selectionEnd === el.value.length &&
                              cIdx < colCount - 1
                            ) {
                              e.preventDefault()
                              focusCell(rIdx, cIdx + 1)
                            }
                          }
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        placeholder={rIdx === 0 ? `列 ${cIdx + 1}` : ''}
                        style={{
                          color: st.color || undefined,
                          textAlign: st.align || 'left',
                          fontWeight: st.bold ? 700 : undefined,
                        }}
                        className="w-full min-w-[72px] cursor-text bg-transparent px-2.5 py-1.5 text-navy-900 outline-none placeholder:text-navy-300/60 dark:text-ink-50 dark:placeholder:text-white/25"
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 悬停或选中单元格时才浮现：单元格对齐/加粗/文字颜色 + 增删行列 */}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 opacity-0 transition-opacity group-hover/blk:opacity-100 group-focus-within/blk:opacity-100">
        {/* 左侧：单元格对齐、加粗与文字颜色 */}
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="flex flex-wrap items-center gap-1 rounded-lg border border-navy-200/80 bg-white/90 px-1.5 py-0.5 text-[11px] dark:border-white/15 dark:bg-ink-900/90"
        >
          <button
            type="button"
            title="居左"
            disabled={!activeKey}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => patchActiveCellStyle({ align: 'left' })}
            className={cn(
              'rounded p-1 text-navy-500 hover:bg-navy-100 disabled:opacity-35 dark:text-ink-300 dark:hover:bg-white/10',
              activeStyle.align === 'left' && 'bg-accent-500/20 text-accent-500',
            )}
          >
            <AlignLeft size={12} />
          </button>
          <button
            type="button"
            title="居中"
            disabled={!activeKey}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => patchActiveCellStyle({ align: 'center' })}
            className={cn(
              'rounded p-1 text-navy-500 hover:bg-navy-100 disabled:opacity-35 dark:text-ink-300 dark:hover:bg-white/10',
              activeStyle.align === 'center' && 'bg-accent-500/20 text-accent-500',
            )}
          >
            <AlignCenter size={12} />
          </button>
          <button
            type="button"
            title="居右"
            disabled={!activeKey}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => patchActiveCellStyle({ align: 'right' })}
            className={cn(
              'rounded p-1 text-navy-500 hover:bg-navy-100 disabled:opacity-35 dark:text-ink-300 dark:hover:bg-white/10',
              activeStyle.align === 'right' && 'bg-accent-500/20 text-accent-500',
            )}
          >
            <AlignRight size={12} />
          </button>
          <button
            type="button"
            title="加粗"
            disabled={!activeKey}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => patchActiveCellStyle({ bold: !activeStyle.bold })}
            className={cn(
              'rounded p-1 text-navy-500 hover:bg-navy-100 disabled:opacity-35 dark:text-ink-300 dark:hover:bg-white/10',
              activeStyle.bold && 'bg-accent-500/20 text-accent-500',
            )}
          >
            <Bold size={12} />
          </button>

          <span className="mx-0.5 h-3 w-px bg-navy-200 dark:bg-white/15" />

          {CELL_COLORS.map((c) => (
            <button
              key={c.label}
              type="button"
              title={`单元格文字颜色：${c.label}`}
              disabled={!activeKey}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => patchActiveCellStyle({ color: c.value })}
              className={cn(
                'rounded-full border border-navy-200 transition-transform hover:scale-125 disabled:opacity-35 dark:border-white/30',
                (activeStyle.color ?? '') === c.value && activeKey && 'ring-2 ring-accent-400',
              )}
              style={{
                height: 13,
                width: 13,
                backgroundColor: c.value || '#94a3b8',
              }}
            />
          ))}
        </div>

        {/* 右侧：增删行列 */}
        <div className="flex items-center gap-1 rounded-lg border border-navy-200/80 bg-white/90 px-1.5 py-0.5 text-[10.5px] text-navy-500 dark:border-white/15 dark:bg-ink-900/90 dark:text-ink-300">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={addRow}
            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-navy-100 dark:hover:bg-white/10"
          >
            <Plus size={10} /> 行
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={removeRow}
            disabled={rows.length <= 2}
            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-navy-100 disabled:opacity-35 dark:hover:bg-white/10"
          >
            <Minus size={10} /> 行
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={addCol}
            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-navy-100 dark:hover:bg-white/10"
          >
            <Plus size={10} /> 列
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={removeCol}
            disabled={colCount <= 1}
            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-navy-100 disabled:opacity-35 dark:hover:bg-white/10"
          >
            <Minus size={10} /> 列
          </button>
        </div>
      </div>
    </div>
  )
}
