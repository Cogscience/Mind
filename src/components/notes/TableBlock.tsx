import { Minus, Plus } from 'lucide-react'

export function TableBlock({
  rows,
  onChange,
}: {
  rows: string[][]
  onChange: (next: string[][]) => void
}) {
  const colCount = Math.max(1, rows[0]?.length ?? 3)

  const setCell = (rIdx: number, cIdx: number, value: string) => {
    const next = rows.map((row, ri) =>
      ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? value : cell)) : row,
    )
    onChange(next)
  }

  const addRow = () => {
    onChange([...rows, Array.from({ length: colCount }, () => '')])
  }

  const removeRow = () => {
    if (rows.length <= 2) return
    onChange(rows.slice(0, -1))
  }

  const addCol = () => {
    onChange(rows.map((row, ri) => [...row, ri === 0 ? `列 ${row.length + 1}` : '']))
  }

  const removeCol = () => {
    if (colCount <= 1) return
    onChange(rows.map((row) => row.slice(0, -1)))
  }

  return (
    <div className="flex h-full flex-col overflow-hidden p-2.5">
      <div className="flex-1 overflow-auto rounded-lg border border-navy-200/80 dark:border-white/10">
        <table className="w-full border-collapse text-[12px]">
          <tbody>
            {rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className={
                  rIdx === 0
                    ? 'bg-navy-100/80 font-semibold dark:bg-white/[0.08]'
                    : 'border-t border-navy-100 dark:border-white/10'
                }
              >
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className="border-r border-navy-100 last:border-r-0 dark:border-white/10"
                  >
                    <input
                      value={cell}
                      onChange={(e) => setCell(rIdx, cIdx, e.target.value)}
                      onPointerDown={(e) => e.stopPropagation()}
                      placeholder={rIdx === 0 ? `列 ${cIdx + 1}` : ''}
                      className="w-full min-w-[72px] bg-transparent px-2.5 py-1.5 text-navy-800 outline-none placeholder:text-navy-300 focus:bg-accent-50/40 dark:text-ink-100 dark:placeholder:text-ink-600 dark:focus:bg-white/[0.06]"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 底部快捷增删行列工具条 */}
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-navy-400 dark:text-ink-400">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={addRow}
            className="inline-flex items-center gap-0.5 rounded-md border border-navy-200/80 px-1.5 py-0.5 hover:bg-navy-100 hover:text-navy-800 dark:border-white/10 dark:hover:bg-white/10 dark:hover:text-ink-100"
          >
            <Plus size={11} /> 行
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={removeRow}
            disabled={rows.length <= 2}
            className="inline-flex items-center gap-0.5 rounded-md border border-navy-200/80 px-1.5 py-0.5 hover:bg-navy-100 disabled:opacity-35 dark:border-white/10 dark:hover:bg-white/10"
          >
            <Minus size={11} /> 行
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={addCol}
            className="inline-flex items-center gap-0.5 rounded-md border border-navy-200/80 px-1.5 py-0.5 hover:bg-navy-100 hover:text-navy-800 dark:border-white/10 dark:hover:bg-white/10 dark:hover:text-ink-100"
          >
            <Plus size={11} /> 列
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={removeCol}
            disabled={colCount <= 1}
            className="inline-flex items-center gap-0.5 rounded-md border border-navy-200/80 px-1.5 py-0.5 hover:bg-navy-100 disabled:opacity-35 dark:border-white/10 dark:hover:bg-white/10"
          >
            <Minus size={11} /> 列
          </button>
        </div>
        <span className="font-mono text-[10.5px]">
          {rows.length} × {colCount}
        </span>
      </div>
    </div>
  )
}
