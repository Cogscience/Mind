import { Bold, Highlighter, Italic, Underline } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TextCanvasBlock } from '../../lib/canvasNote'
import { cn } from '../../lib/utils'

const TEXT_COLORS = [
  { label: '默认', value: '' },
  { label: '白色', value: '#f8fafc' },
  { label: '红色', value: '#f87171' },
  { label: '橙色', value: '#fb923c' },
  { label: '黄色', value: '#facc15' },
  { label: '绿色', value: '#4ade80' },
  { label: '蓝色', value: '#60a5fa' },
  { label: '紫色', value: '#c084fc' },
]

const HIGHLIGHT_COLORS = [
  { label: '无高亮', value: 'transparent' },
  { label: '黄', value: 'rgba(250, 204, 21, 0.38)' },
  { label: '绿', value: 'rgba(52, 211, 153, 0.35)' },
  { label: '蓝', value: 'rgba(56, 189, 248, 0.35)' },
  { label: '粉', value: 'rgba(244, 114, 182, 0.35)' },
  { label: '紫', value: 'rgba(167, 139, 250, 0.38)' },
]

const BG_TINTS: Array<{ id: NonNullable<TextCanvasBlock['tint']>; label: string; dot: string }> = [
  { id: 'transparent', label: '无底色（融入背景）', dot: 'transparent' },
  { id: 'default', label: '磨砂灰', dot: '#64748b' },
  { id: 'violet', label: '淡紫', dot: '#8b5cf6' },
  { id: 'sky', label: '淡蓝', dot: '#38bdf8' },
  { id: 'emerald', label: '淡绿', dot: '#34d399' },
  { id: 'amber', label: '淡黄', dot: '#fbbf24' },
  { id: 'rose', label: '淡红', dot: '#fb7185' },
]

const LINE_HEIGHTS = [1.2, 1.5, 1.8, 2.2]

function escapePlainTextToHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
}

export function RichCanvasTextBlock({
  block,
  onChange,
}: {
  block: TextCanvasBlock
  onChange: (patch: Partial<TextCanvasBlock>) => void
}) {
  const editorRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const lastHtmlRef = useRef<string>('')
  const [popupPos, setPopupPos] = useState<{ left: number; top: number } | null>(null)
  const [openSubmenu, setOpenSubmenu] = useState<'textColor' | 'highlight' | 'bg' | null>(null)

  const initialHtml = block.html !== undefined ? block.html : escapePlainTextToHtml(block.text || '')

  // 仅在切换块或外部变化时同步 DOM，避免打断光标
  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (el.innerHTML !== initialHtml && lastHtmlRef.current !== initialHtml) {
      el.innerHTML = initialHtml
      lastHtmlRef.current = initialHtml
    }
  }, [block.id, initialHtml])

  const syncFromDom = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const nextHtml = el.innerHTML
    const nextText = el.innerText || ''
    lastHtmlRef.current = nextHtml
    onChange({ html: nextHtml, text: nextText })
  }, [onChange])

  const refreshSelectionPopup = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPopupPos(null)
      setOpenSubmenu(null)
      return
    }
    const range = sel.getRangeAt(0)
    if (!el.contains(range.commonAncestorContainer)) {
      setPopupPos(null)
      setOpenSubmenu(null)
      return
    }
    const rect = range.getBoundingClientRect()
    if (rect.width < 1 && rect.height < 1) {
      setPopupPos(null)
      return
    }
    const left = Math.min(window.innerWidth - 220, Math.max(220, rect.left + rect.width / 2))
    const top = Math.min(window.innerHeight - 64, rect.bottom + 10)
    setPopupPos({ left, top })
  }, [])

  useEffect(() => {
    const onSelectionChange = () => refreshSelectionPopup()
    document.addEventListener('selectionchange', onSelectionChange)
    return () => document.removeEventListener('selectionchange', onSelectionChange)
  }, [refreshSelectionPopup])

  const execFormat = (command: string, value?: string) => {
    editorRef.current?.focus()
    try {
      document.execCommand(command, false, value)
    } catch {
      // ignore
    }
    syncFromDom()
    window.setTimeout(refreshSelectionPopup, 10)
  }

  const applyHeading = (tag: 'P' | 'H1' | 'H2' | 'H3') => {
    editorRef.current?.focus()
    try {
      document.execCommand('formatBlock', false, tag)
    } catch {
      // ignore
    }
    syncFromDom()
  }

  const applyTextColor = (color: string) => {
    if (!color) {
      execFormat('removeFormat')
    } else {
      execFormat('foreColor', color)
    }
    setOpenSubmenu(null)
  }

  const applyHighlight = (color: string) => {
    execFormat('hiliteColor', color)
    setOpenSubmenu(null)
  }

  const lineHeight = block.lineHeight ?? 1.6
  const currentTint = block.tint ?? 'transparent'

  return (
    <div className="relative h-full w-full cursor-text overflow-auto">
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onPointerDown={(e) => e.stopPropagation()}
        onInput={syncFromDom}
        onMouseUp={refreshSelectionPopup}
        onKeyUp={refreshSelectionPopup}
        onBlur={(e) => {
          syncFromDom()
          const related = e.relatedTarget as Node | null
          if (related && toolbarRef.current?.contains(related)) return
          window.setTimeout(() => {
            const sel = window.getSelection()
            if (!sel || sel.isCollapsed || !editorRef.current?.contains(sel.anchorNode)) {
              setPopupPos(null)
              setOpenSubmenu(null)
            }
          }, 120)
        }}
        data-placeholder="在这里自由输入文字..."
        style={{
          fontSize: `${block.fontSize ?? 15}px`,
          lineHeight,
        }}
        className="mind-canvas-richtext h-full w-full cursor-text select-text break-words p-3 text-navy-900 outline-none empty:before:pointer-events-none empty:before:text-navy-300 empty:before:content-[attr(data-placeholder)] dark:text-ink-50 dark:empty:before:text-ink-500 [&_h1]:text-[1.65em] [&_h1]:font-black [&_h1]:leading-tight [&_h2]:text-[1.35em] [&_h2]:font-bold [&_h2]:leading-snug [&_h3]:text-[1.15em] [&_h3]:font-semibold"
      />

      {/* 选中文本后在文本正下方弹出的浮动格式设置条 */}
      {popupPos
        ? createPortal(
            <div
              ref={toolbarRef}
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                left: popupPos.left,
                top: popupPos.top,
              }}
              className="fixed z-[9999] -translate-x-1/2 rounded-xl border border-navy-200/90 bg-white/95 px-2 py-1.5 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#1e2028]/95"
            >
              <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
                {/* 标题级别 */}
                <div className="flex items-center gap-0.5 border-r border-navy-100 pr-1.5 dark:border-white/10">
                  {(['P', 'H1', 'H2', 'H3'] as const).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => applyHeading(tag)}
                      title={tag === 'P' ? '正文' : `标题 ${tag.slice(1)}`}
                      className="rounded-md px-1.5 py-1 font-semibold text-navy-600 hover:bg-navy-100 hover:text-navy-950 dark:text-ink-200 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      {tag === 'P' ? '正文' : tag}
                    </button>
                  ))}
                </div>

                {/* 加粗 / 斜体 / 下划线 */}
                <div className="flex items-center gap-0.5 border-r border-navy-100 pr-1.5 dark:border-white/10">
                  <button
                    type="button"
                    title="加粗"
                    onClick={() => execFormat('bold')}
                    className="rounded-md p-1.5 text-navy-600 hover:bg-navy-100 hover:text-navy-950 dark:text-ink-200 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <Bold size={13} />
                  </button>
                  <button
                    type="button"
                    title="斜体"
                    onClick={() => execFormat('italic')}
                    className="rounded-md p-1.5 text-navy-600 hover:bg-navy-100 hover:text-navy-950 dark:text-ink-200 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <Italic size={13} />
                  </button>
                  <button
                    type="button"
                    title="下划线"
                    onClick={() => execFormat('underline')}
                    className="rounded-md p-1.5 text-navy-600 hover:bg-navy-100 hover:text-navy-950 dark:text-ink-200 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <Underline size={13} />
                  </button>
                </div>

                {/* 文字颜色 */}
                <button
                  type="button"
                  title="文字颜色"
                  onClick={() => setOpenSubmenu((m) => (m === 'textColor' ? null : 'textColor'))}
                  className={cn(
                    'rounded-md px-1.5 py-1 font-bold text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10',
                    openSubmenu === 'textColor' && 'bg-navy-100 dark:bg-white/15',
                  )}
                >
                  <span className="border-b-2 border-rose-400">A</span>
                </button>

                {/* 高亮 */}
                <button
                  type="button"
                  title="文字高亮"
                  onClick={() => setOpenSubmenu((m) => (m === 'highlight' ? null : 'highlight'))}
                  className={cn(
                    'rounded-md p-1.5 text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10',
                    openSubmenu === 'highlight' && 'bg-navy-100 dark:bg-white/15',
                  )}
                >
                  <Highlighter size={13} />
                </button>

                {/* 背景底色 */}
                <button
                  type="button"
                  title="背景颜色"
                  onClick={() => setOpenSubmenu((m) => (m === 'bg' ? null : 'bg'))}
                  className={cn(
                    'rounded-md px-1.5 py-1 text-navy-600 hover:bg-navy-100 dark:text-ink-200 dark:hover:bg-white/10',
                    openSubmenu === 'bg' && 'bg-navy-100 dark:bg-white/15',
                  )}
                >
                  底色
                </button>

                {/* 行距 */}
                <div className="flex items-center gap-0.5 border-l border-navy-100 pl-1.5 dark:border-white/10">
                  {LINE_HEIGHTS.map((lh) => (
                    <button
                      key={lh}
                      type="button"
                      title={`行距 ${lh}`}
                      onClick={() => onChange({ lineHeight: lh })}
                      className={cn(
                        'rounded-md px-1 py-0.5 font-mono text-[10.5px] transition-colors',
                        Math.abs(lineHeight - lh) < 0.05
                          ? 'bg-accent-500 text-white'
                          : 'text-navy-500 hover:bg-navy-100 dark:text-ink-300 dark:hover:bg-white/10',
                      )}
                    >
                      {lh}
                    </button>
                  ))}
                </div>
              </div>

              {/* 展开的颜色子面板 */}
              {openSubmenu === 'textColor' ? (
                <div className="mt-1.5 flex items-center gap-1.5 border-t border-navy-100 pt-1.5 dark:border-white/10">
                  <span className="text-[10.5px] text-navy-400">字色</span>
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      title={c.label}
                      onClick={() => applyTextColor(c.value)}
                      className="h-4.5 w-4.5 rounded-full border border-navy-200 transition-transform hover:scale-125 dark:border-white/25"
                      style={{
                        height: 18,
                        width: 18,
                        backgroundColor: c.value || '#94a3b8',
                      }}
                    />
                  ))}
                </div>
              ) : null}

              {openSubmenu === 'highlight' ? (
                <div className="mt-1.5 flex items-center gap-1.5 border-t border-navy-100 pt-1.5 dark:border-white/10">
                  <span className="text-[10.5px] text-navy-400">高亮</span>
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      title={c.label}
                      onClick={() => applyHighlight(c.value)}
                      className="flex items-center justify-center rounded-full border border-navy-200 text-[9px] transition-transform hover:scale-125 dark:border-white/25"
                      style={{
                        height: 18,
                        width: 18,
                        backgroundColor: c.value === 'transparent' ? 'transparent' : c.value,
                      }}
                    >
                      {c.value === 'transparent' ? '×' : ''}
                    </button>
                  ))}
                </div>
              ) : null}

              {openSubmenu === 'bg' ? (
                <div className="mt-1.5 flex items-center gap-1.5 border-t border-navy-100 pt-1.5 dark:border-white/10">
                  <span className="text-[10.5px] text-navy-400">背景</span>
                  {BG_TINTS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      title={t.label}
                      onClick={() => {
                        onChange({ tint: t.id })
                        setOpenSubmenu(null)
                      }}
                      className={cn(
                        'flex items-center justify-center rounded-full border border-navy-200 text-[9px] transition-transform hover:scale-125 dark:border-white/25',
                        currentTint === t.id && 'ring-2 ring-accent-400',
                      )}
                      style={{
                        height: 18,
                        width: 18,
                        backgroundColor: t.dot,
                      }}
                    >
                      {t.id === 'transparent' ? '无' : ''}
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
