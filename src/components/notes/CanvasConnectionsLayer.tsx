import { Bold, Highlighter, Italic, Trash2, Underline } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CanvasBlock, CanvasConnection } from '../../lib/canvasNote'
import { cn } from '../../lib/utils'

interface Point {
  x: number
  y: number
}

interface ComputedRoute {
  d: string
  mid: Point
}

function cubicPoint(p0: Point, c1: Point, c2: Point, p3: Point, t: number): Point {
  const mt = 1 - t
  const mt2 = mt * mt
  const t2 = t * t
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * c1.x + 3 * mt * t2 * c2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * c1.y + 3 * mt * t2 * c2.y + t2 * t * p3.y,
  }
}

function pointInBlock(pt: Point, blk: CanvasBlock, pad = 22): boolean {
  return (
    pt.x >= blk.x - pad &&
    pt.x <= blk.x + blk.width + pad &&
    pt.y >= blk.y - pad &&
    pt.y <= blk.y + blk.height + pad
  )
}

function computeSmartRoute(
  from: CanvasBlock,
  to: CanvasBlock,
  allBlocks: CanvasBlock[],
): ComputedRoute {
  const ax = from.x + from.width / 2
  const ay = from.y + from.height / 2
  const bx = to.x + to.width / 2
  const by = to.y + to.height / 2
  const dx = bx - ax
  const dy = by - ay

  let p0: Point
  let p3: Point
  let n0: Point
  let n3: Point

  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) {
      p0 = { x: from.x + from.width, y: ay }
      p3 = { x: to.x, y: by }
      n0 = { x: 1, y: 0 }
      n3 = { x: -1, y: 0 }
    } else {
      p0 = { x: from.x, y: ay }
      p3 = { x: to.x + to.width, y: by }
      n0 = { x: -1, y: 0 }
      n3 = { x: 1, y: 0 }
    }
  } else if (dy >= 0) {
    p0 = { x: ax, y: from.y + from.height }
    p3 = { x: bx, y: to.y }
    n0 = { x: 0, y: 1 }
    n3 = { x: 0, y: -1 }
  } else {
    p0 = { x: ax, y: from.y }
    p3 = { x: bx, y: to.y + to.height }
    n0 = { x: 0, y: -1 }
    n3 = { x: 0, y: 1 }
  }

  const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y)
  const bend = Math.max(56, Math.min(220, dist * 0.42))
  let c1: Point = { x: p0.x + n0.x * bend, y: p0.y + n0.y * bend }
  let c2: Point = { x: p3.x + n3.x * bend, y: p3.y + n3.y * bend }

  // 智能绕开中间阻挡的其他模块
  const obstacles = allBlocks.filter((b) => b.id !== from.id && b.id !== to.id)
  if (obstacles.length > 0 && dist > 1) {
    const ux = (p3.x - p0.x) / dist
    const uy = (p3.y - p0.y) / dist
    const perpX = -uy
    const perpY = ux

    for (let iter = 0; iter < 4; iter += 1) {
      let blocker: CanvasBlock | null = null
      for (const obs of obstacles) {
        for (let s = 1; s <= 9; s += 1) {
          const pt = cubicPoint(p0, c1, c2, p3, s / 10)
          if (pointInBlock(pt, obs, 20)) {
            blocker = obs
            break
          }
        }
        if (blocker) break
      }
      if (!blocker) break

      const ox = blocker.x + blocker.width / 2
      const oy = blocker.y + blocker.height / 2
      const midLineX = (p0.x + p3.x) / 2
      const midLineY = (p0.y + p3.y) / 2
      const side = (ox - midLineX) * perpX + (oy - midLineY) * perpY >= 0 ? -1 : 1
      const push = Math.max(blocker.width, blocker.height) * 0.48 + 48
      c1 = { x: c1.x + perpX * side * push, y: c1.y + perpY * side * push }
      c2 = { x: c2.x + perpX * side * push, y: c2.y + perpY * side * push }
    }
  }

  const mid = cubicPoint(p0, c1, c2, p3, 0.5)
  const d = `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p3.x} ${p3.y}`
  return { d, mid }
}

const LABEL_COLORS = ['#f8fafc', '#f87171', '#fb923c', '#facc15', '#4ade80', '#60a5fa', '#c084fc']
const LABEL_HIGHLIGHTS = [
  { label: '无', value: 'transparent' },
  { label: '黄', value: 'rgba(250, 204, 21, 0.4)' },
  { label: '绿', value: 'rgba(52, 211, 153, 0.36)' },
  { label: '蓝', value: 'rgba(56, 189, 248, 0.36)' },
  { label: '粉', value: 'rgba(244, 114, 182, 0.36)' },
]

function ConnectionLabelEditor({
  conn,
  pos,
  editing,
  selected,
  onStartEdit,
  onEndEdit,
  onChangeLabel,
  onDelete,
}: {
  conn: CanvasConnection
  pos: Point
  editing: boolean
  selected: boolean
  onStartEdit: () => void
  onEndEdit: () => void
  onChangeLabel: (html: string, text: string) => void
  onDelete: () => void
}) {
  const editorRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [popupPos, setPopupPos] = useState<{ left: number; top: number } | null>(null)
  const [openMenu, setOpenMenu] = useState<'color' | 'hl' | null>(null)
  const lastHtmlRef = useRef<string>('')

  const html = conn.labelHtml ?? conn.labelText ?? ''

  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (el.innerHTML !== html && lastHtmlRef.current !== html) {
      el.innerHTML = html
      lastHtmlRef.current = html
    }
  }, [conn.id, html])

  useEffect(() => {
    if (editing && editorRef.current) {
      const el = editorRef.current
      el.focus()
      const range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
  }, [editing])

  const syncDom = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const nextHtml = el.innerHTML
    const nextText = el.innerText || ''
    lastHtmlRef.current = nextHtml
    onChangeLabel(nextHtml, nextText)
  }, [onChangeLabel])

  const refreshSelectionPopup = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPopupPos(null)
      setOpenMenu(null)
      return
    }
    const range = sel.getRangeAt(0)
    if (!el.contains(range.commonAncestorContainer)) {
      setPopupPos(null)
      setOpenMenu(null)
      return
    }
    const rect = range.getBoundingClientRect()
    const left = Math.min(window.innerWidth - 180, Math.max(180, rect.left + rect.width / 2))
    const top = Math.min(window.innerHeight - 60, rect.bottom + 10)
    setPopupPos({ left, top })
  }, [])

  useEffect(() => {
    const onSel = () => refreshSelectionPopup()
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [refreshSelectionPopup])

  const execFormat = (cmd: string, val?: string) => {
    editorRef.current?.focus()
    try {
      document.execCommand(cmd, false, val)
    } catch {
      // ignore
    }
    syncDom()
    window.setTimeout(refreshSelectionPopup, 10)
  }

  const hasLabel = Boolean((conn.labelText || '').trim() || (conn.labelHtml || '').replace(/<[^>]+>/g, '').trim())
  if (!hasLabel && !editing && !selected) return null

  return (
    <div
      data-canvas-conn-label={conn.id}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        left: pos.x,
        top: pos.y,
        zIndex: 45,
      }}
      className="absolute -translate-x-1/2 -translate-y-1/2"
    >
      <div className="flex items-center gap-1">
        {hasLabel || editing ? (
          <div
            ref={editorRef}
            contentEditable={editing}
            suppressContentEditableWarning
            onClick={(e) => {
              e.stopPropagation()
              if (!editing) onStartEdit()
            }}
            onInput={syncDom}
            onMouseUp={refreshSelectionPopup}
            onKeyUp={refreshSelectionPopup}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                syncDom()
                onEndEdit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                syncDom()
                onEndEdit()
              }
            }}
            onBlur={(e) => {
              syncDom()
              const related = e.relatedTarget as Node | null
              if (related && toolbarRef.current?.contains(related)) return
              window.setTimeout(() => {
                const sel = window.getSelection()
                if (!sel || sel.isCollapsed || !editorRef.current?.contains(sel.anchorNode)) {
                  setPopupPos(null)
                  setOpenMenu(null)
                  onEndEdit()
                }
              }, 120)
            }}
            data-placeholder="输入连线文字…"
            className={cn(
              'w-max min-w-[40px] max-w-[260px] cursor-text select-text whitespace-pre-wrap break-words rounded-lg px-2 py-0.5 text-center text-[12.5px] font-medium text-navy-900 outline-none dark:text-ink-50',
              editing
                ? 'border border-accent-400 bg-white/95 shadow-md dark:bg-[#1e2028]/95'
                : 'bg-white/75 backdrop-blur-sm dark:bg-[#191b22]/80',
              'empty:before:pointer-events-none empty:before:text-navy-400 empty:before:content-[attr(data-placeholder)]',
            )}
          />
        ) : (
          <span className="rounded-md bg-white/85 px-1.5 py-0.5 text-[10px] text-navy-500 shadow-sm dark:bg-[#1e2028]/90 dark:text-ink-300">
            按空格输入文字
          </span>
        )}

        {selected && !editing ? (
          <button
            type="button"
            title="删除连线 (Delete)"
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
            className="flex h-5 w-5 items-center justify-center rounded-full bg-danger-500 text-white shadow hover:bg-danger-600"
          >
            <Trash2 size={10} />
          </button>
        ) : null}
      </div>

      {/* 选中连线文字后在正下方弹出的浮动格式条（加粗/斜体/下划线/字色/高亮） */}
      {popupPos
        ? createPortal(
            <div
              ref={toolbarRef}
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ left: popupPos.left, top: popupPos.top }}
              className="fixed z-[9999] -translate-x-1/2 rounded-xl border border-navy-200/90 bg-white/95 px-2 py-1.5 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#1e2028]/95"
            >
              <div className="flex items-center gap-1 text-[11.5px]">
                <button
                  type="button"
                  title="加粗"
                  onClick={() => execFormat('bold')}
                  className="rounded-md p-1 text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10"
                >
                  <Bold size={13} />
                </button>
                <button
                  type="button"
                  title="斜体"
                  onClick={() => execFormat('italic')}
                  className="rounded-md p-1 text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10"
                >
                  <Italic size={13} />
                </button>
                <button
                  type="button"
                  title="下划线"
                  onClick={() => execFormat('underline')}
                  className="rounded-md p-1 text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10"
                >
                  <Underline size={13} />
                </button>
                <button
                  type="button"
                  title="文字颜色"
                  onClick={() => setOpenMenu((m) => (m === 'color' ? null : 'color'))}
                  className="rounded-md px-1.5 py-0.5 font-bold text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10"
                >
                  <span className="border-b-2 border-rose-400">A</span>
                </button>
                <button
                  type="button"
                  title="文字高亮"
                  onClick={() => setOpenMenu((m) => (m === 'hl' ? null : 'hl'))}
                  className="rounded-md p-1 text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10"
                >
                  <Highlighter size={13} />
                </button>
              </div>
              {openMenu === 'color' ? (
                <div className="mt-1.5 flex items-center gap-1.5 border-t border-navy-100 pt-1.5 dark:border-white/10">
                  {LABEL_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        execFormat('foreColor', c)
                        setOpenMenu(null)
                      }}
                      className="rounded-full border border-navy-200 transition-transform hover:scale-125 dark:border-white/25"
                      style={{ height: 16, width: 16, backgroundColor: c }}
                    />
                  ))}
                </div>
              ) : null}
              {openMenu === 'hl' ? (
                <div className="mt-1.5 flex items-center gap-1.5 border-t border-navy-100 pt-1.5 dark:border-white/10">
                  {LABEL_HIGHLIGHTS.map((h) => (
                    <button
                      key={h.label}
                      type="button"
                      onClick={() => {
                        execFormat('hiliteColor', h.value)
                        setOpenMenu(null)
                      }}
                      className="flex items-center justify-center rounded-full border border-navy-200 text-[9px] transition-transform hover:scale-125 dark:border-white/25"
                      style={{ height: 16, width: 16, backgroundColor: h.value === 'transparent' ? 'transparent' : h.value }}
                    >
                      {h.value === 'transparent' ? '×' : ''}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

export function CanvasConnectionsLayer({
  blocks,
  connections,
  selectedConnId,
  editingConnId,
  onSelectConn,
  onStartEditConn,
  onEndEditConn,
  onUpdateConnLabel,
  onDeleteConn,
}: {
  blocks: CanvasBlock[]
  connections: CanvasConnection[]
  selectedConnId: string | null
  editingConnId: string | null
  onSelectConn: (id: string) => void
  onStartEditConn: (id: string) => void
  onEndEditConn: () => void
  onUpdateConnLabel: (id: string, html: string, text: string) => void
  onDeleteConn: (id: string) => void
}) {
  const blockMap = new Map(blocks.map((b) => [b.id, b]))
  const rendered = connections
    .map((conn) => {
      const from = blockMap.get(conn.fromId)
      const to = blockMap.get(conn.toId)
      if (!from || !to) return null
      const route = computeSmartRoute(from, to, blocks)
      return { conn, route }
    })
    .filter((item): item is { conn: CanvasConnection; route: ComputedRoute } => Boolean(item))

  if (rendered.length === 0) return null

  return (
    <>
      <svg
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width={1}
        height={1}
        style={{ zIndex: 0 }}
      >
        <defs>
          <marker
            id="mind-arrow-end"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="rgba(226, 232, 240, 0.9)" />
          </marker>
          <marker
            id="mind-arrow-start"
            viewBox="0 0 10 10"
            refX="1.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 10 1.2 L 1 5 L 10 8.8 z" fill="rgba(226, 232, 240, 0.9)" />
          </marker>
          <marker
            id="mind-arrow-end-active"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="var(--accent-strong)" />
          </marker>
          <marker
            id="mind-arrow-start-active"
            viewBox="0 0 10 10"
            refX="1.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 10 1.2 L 1 5 L 10 8.8 z" fill="var(--accent-strong)" />
          </marker>
        </defs>

        {rendered.map(({ conn, route }) => {
          const isSel = selectedConnId === conn.id
          const markerEnd =
            conn.style === 'single' || conn.style === 'double'
              ? isSel
                ? 'url(#mind-arrow-end-active)'
                : 'url(#mind-arrow-end)'
              : undefined
          const markerStart =
            conn.style === 'double'
              ? isSel
                ? 'url(#mind-arrow-start-active)'
                : 'url(#mind-arrow-start)'
              : undefined

          return (
            <g key={conn.id}>
              {/* 宽点击热区，轻松点中连线 */}
              <path
                d={route.d}
                fill="none"
                stroke="transparent"
                strokeWidth={18}
                className="pointer-events-auto cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation()
                  onSelectConn(conn.id)
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  onSelectConn(conn.id)
                  onStartEditConn(conn.id)
                }}
              />
              {/* 可见智能弯曲连线 */}
              <path
                d={route.d}
                fill="none"
                stroke={isSel ? 'var(--accent-strong)' : 'rgba(226, 232, 240, 0.85)'}
                strokeWidth={isSel ? 2.8 : 2}
                strokeLinecap="round"
                markerStart={markerStart}
                markerEnd={markerEnd}
                className="pointer-events-none transition-colors"
              />
            </g>
          )
        })}
      </svg>

      {/* 连线中间的可编辑富文本标签 */}
      {rendered.map(({ conn, route }) => (
        <ConnectionLabelEditor
          key={conn.id}
          conn={conn}
          pos={route.mid}
          editing={editingConnId === conn.id}
          selected={selectedConnId === conn.id}
          onStartEdit={() => onStartEditConn(conn.id)}
          onEndEdit={onEndEditConn}
          onChangeLabel={(html, text) => onUpdateConnLabel(conn.id, html, text)}
          onDelete={() => onDeleteConn(conn.id)}
        />
      ))}
    </>
  )
}
