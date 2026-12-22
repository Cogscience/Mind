import {
  ArrowLeft,
  Crosshair,
  GitBranch,
  GripHorizontal,
  Image as ImageIcon,
  Minus,
  Plus,
  Table2,
  Trash2,
  Type,
  Upload,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Note } from '../../types'
import {
  createBlockAt,
  parseCanvasDocument,
  serializeCanvasDocument,
  type CanvasBlock,
  type CanvasBlockType,
  type CanvasNoteDoc,
  type TextCanvasBlock,
} from '../../lib/canvasNote'
import { formatTimeFromISO } from '../../lib/date'
import { cn } from '../../lib/utils'
import { Badge, Button, IconButton } from '../ui'
import { MindMapBlock } from './MindMapBlock'
import { TableBlock } from './TableBlock'

const TINT_STYLES: Record<NonNullable<TextCanvasBlock['tint']>, { dot: string; card: string }> = {
  default: {
    dot: '#94a3b8',
    card: 'border-navy-200/90 bg-white/95 dark:border-white/15 dark:bg-[#1e2028]/95',
  },
  violet: {
    dot: '#8b5cf6',
    card: 'border-violet-400/50 bg-violet-50/90 dark:border-violet-400/40 dark:bg-violet-950/75',
  },
  sky: {
    dot: '#38bdf8',
    card: 'border-sky-400/50 bg-sky-50/90 dark:border-sky-400/40 dark:bg-sky-950/75',
  },
  emerald: {
    dot: '#34d399',
    card: 'border-emerald-400/50 bg-emerald-50/90 dark:border-emerald-400/40 dark:bg-emerald-950/75',
  },
  amber: {
    dot: '#fbbf24',
    card: 'border-amber-400/50 bg-amber-50/90 dark:border-amber-400/40 dark:bg-amber-950/75',
  },
  rose: {
    dot: '#fb7185',
    card: 'border-rose-400/50 bg-rose-50/90 dark:border-rose-400/40 dark:bg-rose-950/75',
  },
}

const TOOL_ITEMS: Array<{
  type: CanvasBlockType
  label: string
  icon: typeof Type
  hint: string
}> = [
  { type: 'text', label: '文本框', icon: Type, hint: '拖到画布任意位置添加文本' },
  { type: 'image', label: '图片', icon: ImageIcon, hint: '拖到画布任意位置添加图片（也支持 Ctrl+V 粘贴截图）' },
  { type: 'mindmap', label: '思维导图', icon: GitBranch, hint: '拖到画布任意位置添加可编辑思维导图' },
  { type: 'table', label: '表格', icon: Table2, hint: '拖到画布任意位置添加可编辑表格' },
]

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

export function UniversalCanvasEditor({
  note,
  folderName,
  savedAt,
  onBack,
  onChangeTitle,
  onSave,
  onDeleteNote,
}: {
  note: Note
  folderName: string
  savedAt: string | null
  onBack: () => void
  onChangeTitle: (title: string) => void
  onSave: (noteId: string, serialized: string) => void
  onDeleteNote: () => void
}) {
  const [doc, setDoc] = useState<CanvasNoteDoc>(() => parseCanvasDocument(note.contentHtml))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [panning, setPanning] = useState(false)
  const [dragOverCanvas, setDragOverCanvas] = useState(false)
  const [pendingImageBlockId, setPendingImageBlockId] = useState<string | null>(null)

  const canvasRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const docRef = useRef(doc)
  const noteIdRef = useRef(note.id)
  const dirtyRef = useRef(false)
  const saveTimerRef = useRef<number | null>(null)

  docRef.current = doc

  // 切换笔记时重新解析文档
  useEffect(() => {
    if (noteIdRef.current !== note.id) {
      if (dirtyRef.current) {
        onSave(noteIdRef.current, serializeCanvasDocument(docRef.current))
        dirtyRef.current = false
      }
      noteIdRef.current = note.id
      setDoc(parseCanvasDocument(note.contentHtml))
      setSelectedId(null)
    }
  }, [note.id, note.contentHtml, onSave])

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      if (dirtyRef.current) {
        onSave(noteIdRef.current, serializeCanvasDocument(docRef.current))
        dirtyRef.current = false
      }
    }, 450)
  }, [onSave])

  // 卸载前强制落盘
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      if (dirtyRef.current) {
        onSave(noteIdRef.current, serializeCanvasDocument(docRef.current))
        dirtyRef.current = false
      }
    }
  }, [onSave])

  const mutateDoc = useCallback(
    (updater: (prev: CanvasNoteDoc) => CanvasNoteDoc) => {
      setDoc((prev) => {
        const next = updater(prev)
        docRef.current = next
        return next
      })
      scheduleSave()
    },
    [scheduleSave],
  )

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return { x: 120, y: 120 }
    const vp = docRef.current.viewport
    return {
      x: Math.round((clientX - rect.left - vp.x) / vp.zoom),
      y: Math.round((clientY - rect.top - vp.y) / vp.zoom),
    }
  }, [])

  const getViewportCenterWorld = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect()
    const vp = docRef.current.viewport
    const cx = rect ? rect.width / 2 : 480
    const cy = rect ? rect.height / 2 : 300
    // 轻微错开，避免连续点击完全重叠
    const jitter = (docRef.current.blocks.length % 5) * 24
    return {
      x: Math.round((cx - vp.x) / vp.zoom - 170 + jitter),
      y: Math.round((cy - vp.y) / vp.zoom - 110 + jitter),
    }
  }, [])

  const spawnBlock = useCallback(
    (type: CanvasBlockType, worldX: number, worldY: number, extra?: { src?: string; text?: string }) => {
      const maxZ = docRef.current.blocks.reduce((m, b) => Math.max(m, b.zIndex || 1), 1)
      const block = createBlockAt(type, worldX, worldY, maxZ + 1, extra)
      mutateDoc((prev) => ({
        ...prev,
        blocks: [...prev.blocks, block],
      }))
      setSelectedId(block.id)
      if (type === 'image' && !extra?.src) {
        setPendingImageBlockId(block.id)
        window.setTimeout(() => fileInputRef.current?.click(), 20)
      }
      return block
    },
    [mutateDoc],
  )

  const bringToFront = useCallback(
    (blockId: string) => {
      setSelectedId(blockId)
      const maxZ = docRef.current.blocks.reduce((m, b) => Math.max(m, b.zIndex || 1), 1)
      const target = docRef.current.blocks.find((b) => b.id === blockId)
      if (!target || target.zIndex >= maxZ) return
      mutateDoc((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, zIndex: maxZ + 1 } : b)),
      }))
    },
    [mutateDoc],
  )

  const updateBlock = useCallback(
    (blockId: string, updater: (block: CanvasBlock) => CanvasBlock) => {
      mutateDoc((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => (b.id === blockId ? updater(b) : b)),
      }))
    },
    [mutateDoc],
  )

  const removeBlock = useCallback(
    (blockId: string) => {
      mutateDoc((prev) => ({
        ...prev,
        blocks: prev.blocks.filter((b) => b.id !== blockId),
      }))
      setSelectedId((cur) => (cur === blockId ? null : cur))
    },
    [mutateDoc],
  )

  // Ctrl + 鼠标滚轮无限制缩放（以鼠标指针为中心）；普通滚轮自由平移画布
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault()
        const rect = el.getBoundingClientRect()
        const pointerX = event.clientX - rect.left
        const pointerY = event.clientY - rect.top
        const factor = Math.exp(-event.deltaY * 0.0018)
        mutateDoc((prev) => {
          const oldZoom = prev.viewport.zoom
          const nextZoom = Math.min(10, Math.max(0.05, Number((oldZoom * factor).toFixed(4))))
          const worldX = (pointerX - prev.viewport.x) / oldZoom
          const worldY = (pointerY - prev.viewport.y) / oldZoom
          return {
            ...prev,
            viewport: {
              zoom: nextZoom,
              x: pointerX - worldX * nextZoom,
              y: pointerY - worldY * nextZoom,
            },
          }
        })
        return
      }

      // 若鼠标不在可滚动的块内部（如多行文本框、表格、思维导图内部），普通滚轮直接平移画布
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-canvas-block]')) return
      event.preventDefault()
      mutateDoc((prev) => ({
        ...prev,
        viewport: {
          ...prev.viewport,
          x: prev.viewport.x - event.deltaX,
          y: prev.viewport.y - event.deltaY,
        },
      }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [mutateDoc])

  // 全局粘贴截图 Ctrl+V 直接生成图片块
  useEffect(() => {
    const onPaste = async (event: ClipboardEvent) => {
      const items = Array.from(event.clipboardData?.items ?? [])
      const imgItem = items.find((i) => i.type.startsWith('image/'))
      if (!imgItem) return
      const file = imgItem.getAsFile()
      if (!file) return
      event.preventDefault()
      const dataUrl = await readFileAsDataUrl(file).catch(() => '')
      if (!dataUrl) return
      const center = getViewportCenterWorld()
      spawnBlock('image', center.x, center.y, { src: dataUrl })
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [getViewportCenterWorld, spawnBlock])

  // 平移画布（空白处左键拖动 / 任意位置中键拖动）
  const panStateRef = useRef<{ startX: number; startY: number; vpX: number; vpY: number } | null>(null)

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const isMiddle = event.button === 1
    const isLeftOnBg =
      event.button === 0 && !(event.target as HTMLElement | null)?.closest('[data-canvas-block]')
    if (!isMiddle && !isLeftOnBg) return
    event.preventDefault()
    if (isLeftOnBg) setSelectedId(null)
    panStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      vpX: docRef.current.viewport.x,
      vpY: docRef.current.viewport.y,
    }
    setPanning(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handleCanvasPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current
    if (!pan) return
    const dx = event.clientX - pan.startX
    const dy = event.clientY - pan.startY
    mutateDoc((prev) => ({
      ...prev,
      viewport: {
        ...prev.viewport,
        x: pan.vpX + dx,
        y: pan.vpY + dy,
      },
    }))
  }

  const handleCanvasPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current) return
    panStateRef.current = null
    setPanning(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  // 拖动单个块
  const startDragBlock = (block: CanvasBlock, event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    bringToFront(block.id)
    const startX = event.clientX
    const startY = event.clientY
    const origX = block.x
    const origY = block.y

    const onMove = (ev: PointerEvent) => {
      const z = docRef.current.viewport.zoom || 1
      const nx = Math.round(origX + (ev.clientX - startX) / z)
      const ny = Math.round(origY + (ev.clientY - startY) / z)
      updateBlock(block.id, (b) => ({ ...b, x: nx, y: ny }))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // 右下角自由缩放单个块尺寸
  const startResizeBlock = (block: CanvasBlock, event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    bringToFront(block.id)
    const startX = event.clientX
    const startY = event.clientY
    const origW = block.width
    const origH = block.height

    const onMove = (ev: PointerEvent) => {
      const z = docRef.current.viewport.zoom || 1
      const nw = Math.max(180, Math.round(origW + (ev.clientX - startX) / z))
      const nh = Math.max(110, Math.round(origH + (ev.clientY - startY) / z))
      updateBlock(block.id, (b) => ({ ...b, width: nw, height: nh }))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const handleZoomStep = (deltaMultiplier: number) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    const cx = rect ? rect.width / 2 : 480
    const cy = rect ? rect.height / 2 : 300
    mutateDoc((prev) => {
      const oldZoom = prev.viewport.zoom
      const nextZoom = Math.min(10, Math.max(0.05, Number((oldZoom * deltaMultiplier).toFixed(3))))
      const wx = (cx - prev.viewport.x) / oldZoom
      const wy = (cy - prev.viewport.y) / oldZoom
      return {
        ...prev,
        viewport: {
          zoom: nextZoom,
          x: cx - wx * nextZoom,
          y: cy - wy * nextZoom,
        },
      }
    })
  }

  const handleResetView = () => {
    if (docRef.current.blocks.length === 0) {
      mutateDoc((prev) => ({ ...prev, viewport: { x: 0, y: 0, zoom: 1 } }))
      return
    }
    const rect = canvasRef.current?.getBoundingClientRect()
    const first = docRef.current.blocks[0]
    const cx = rect ? rect.width / 2 : 480
    const cy = rect ? rect.height / 2 : 300
    mutateDoc((prev) => ({
      ...prev,
      viewport: {
        zoom: 1,
        x: Math.round(cx - (first.x + first.width / 2)),
        y: Math.round(cy - (first.y + first.height / 2)),
      },
    }))
  }

  const handlePickImageFile = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    const dataUrl = await readFileAsDataUrl(file).catch(() => '')
    if (!dataUrl) return
    if (pendingImageBlockId && docRef.current.blocks.some((b) => b.id === pendingImageBlockId)) {
      updateBlock(pendingImageBlockId, (b) => (b.type === 'image' ? { ...b, src: dataUrl } : b))
      setPendingImageBlockId(null)
    } else {
      const center = getViewportCenterWorld()
      spawnBlock('image', center.x, center.y, { src: dataUrl })
    }
  }

  const handleDropOnCanvas = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOverCanvas(false)
    const world = screenToWorld(event.clientX, event.clientY)

    // 1. 拖入本地图片文件
    const droppedFiles = Array.from(event.dataTransfer.files ?? []).filter((f) => f.type.startsWith('image/'))
    if (droppedFiles.length > 0) {
      for (let i = 0; i < droppedFiles.length; i += 1) {
        const src = await readFileAsDataUrl(droppedFiles[i]).catch(() => '')
        if (src) spawnBlock('image', world.x + i * 32, world.y + i * 32, { src })
      }
      return
    }

    // 2. 从顶部工具栏拖入组件按钮
    const toolType = event.dataTransfer.getData('application/x-mind-canvas-tool') as CanvasBlockType
    if (toolType === 'text' || toolType === 'image' || toolType === 'mindmap' || toolType === 'table') {
      spawnBlock(toolType, world.x - 160, world.y - 60)
    }
  }

  const { x: vpX, y: vpY, zoom } = doc.viewport
  const gridGap = Math.max(12, 24 * zoom)

  return (
    <div className="flex h-[calc(100vh-3.2rem)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-navy-200/80 bg-white/80 shadow-sm dark:border-white/15 dark:bg-ink-950/75">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handlePickImageFile(e.target.files)
          e.target.value = ''
        }}
      />

      {/* 顶部万能画布工具栏：返回 + 标题 + 可拖拽添加按钮（文本框/图片/思维导图/表格） + 缩放控制 */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-navy-100 px-3.5 py-2.5 dark:border-white/10">
        {/* 左：返回文件夹 & 标题 */}
        <div className="flex min-w-0 items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              if (dirtyRef.current) {
                onSave(noteIdRef.current, serializeCanvasDocument(docRef.current))
                dirtyRef.current = false
              }
              onBack()
            }}
            className="shrink-0"
          >
            <ArrowLeft size={14} />
            返回
          </Button>
          <Badge className="hidden shrink-0 border-navy-100 bg-white text-navy-500 sm:inline-flex dark:border-white/10 dark:bg-white/5 dark:text-ink-300">
            {folderName}
          </Badge>
          <input
            value={note.title}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="未命名画布笔记"
            className="w-[150px] min-w-[100px] border-0 bg-transparent text-[15px] font-bold text-navy-900 outline-none placeholder:text-navy-300 sm:w-[210px] dark:text-ink-50"
          />
          <span className="hidden text-[11px] text-navy-400 md:inline dark:text-ink-500">
            {savedAt ? `已保存 ${formatTimeFromISO(savedAt)}` : '自动保存'}
          </span>
        </div>

        {/* 中：可拖拽到画布任意位置的 4 个万能组件按钮 */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-navy-100/90 bg-navy-50/70 p-1 dark:border-white/10 dark:bg-white/[0.04]">
          {TOOL_ITEMS.map(({ type, label, icon: Icon, hint }) => (
            <button
              key={type}
              type="button"
              draggable
              title={`${hint}（也可直接点击添加到画布中央）`}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-mind-canvas-tool', type)
                e.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={() => {
                const center = getViewportCenterWorld()
                spawnBlock(type, center.x, center.y)
              }}
              className="inline-flex cursor-grab items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-navy-700 transition-colors hover:bg-white hover:text-navy-950 active:cursor-grabbing dark:text-ink-200 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Icon size={14} style={{ color: 'var(--accent-strong)' }} />
              {label}
            </button>
          ))}
        </div>

        {/* 右：缩放控制 + 删除 */}
        <div className="flex shrink-0 items-center gap-1">
          <div className="flex items-center gap-0.5 rounded-lg border border-navy-100 bg-white/80 px-1 py-0.5 dark:border-white/10 dark:bg-white/[0.04]">
            <IconButton title="缩小 (Ctrl + 滚轮向下)" className="h-6 w-6" onClick={() => handleZoomStep(0.85)}>
              <Minus size={12} />
            </IconButton>
            <button
              type="button"
              title="点击重置为 100%"
              onClick={() => mutateDoc((prev) => ({ ...prev, viewport: { ...prev.viewport, zoom: 1 } }))}
              className="min-w-[44px] text-center font-mono text-[11px] font-semibold text-navy-600 hover:text-navy-900 dark:text-ink-200 dark:hover:text-white"
            >
              {Math.round(zoom * 100)}%
            </button>
            <IconButton title="放大 (Ctrl + 滚轮向上)" className="h-6 w-6" onClick={() => handleZoomStep(1.18)}>
              <Plus size={12} />
            </IconButton>
          </div>
          <IconButton title="视角归位" className="h-7 w-7" onClick={handleResetView}>
            <Crosshair size={14} />
          </IconButton>
          <IconButton
            title="删除这篇笔记"
            className="h-7 w-7 text-navy-400 hover:bg-danger-50 hover:text-danger-500 dark:hover:bg-danger-900/30"
            onClick={onDeleteNote}
          >
            <Trash2 size={14} />
          </IconButton>
        </div>
      </header>

      {/* 无限自由画布区域 */}
      <div
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement | null)?.closest('[data-canvas-block]')) return
          const w = screenToWorld(e.clientX, e.clientY)
          spawnBlock('text', w.x - 160, w.y - 40)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          setDragOverCanvas(true)
        }}
        onDragLeave={() => setDragOverCanvas(false)}
        onDrop={(e) => void handleDropOnCanvas(e)}
        className={cn(
          'relative flex-1 select-none overflow-hidden',
          panning ? 'cursor-grabbing' : 'cursor-grab',
          dragOverCanvas && 'ring-2 ring-inset ring-accent-400/70',
        )}
        style={{
          backgroundImage: 'radial-gradient(circle, rgba(148, 163, 184, 0.28) 1.2px, transparent 1.2px)',
          backgroundSize: `${gridGap}px ${gridGap}px`,
          backgroundPosition: `${vpX}px ${vpY}px`,
        }}
      >
        {/* 空画布轻提示（不遮挡操作，拖入任意组件即消失） */}
        {doc.blocks.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
            <p className="text-[15px] font-bold text-navy-500/80 dark:text-ink-300/80">
              无限自由画布 · 无空间限制
            </p>
            <p className="max-w-md text-[12px] leading-relaxed text-navy-400/80 dark:text-ink-500">
              把上方「文本框 / 图片 / 思维导图 / 表格」拖到画布任意位置即可创建；也可双击空白处快速添加文本、Ctrl+V 粘贴截图。按住 Ctrl + 滚轮自由放大缩小，拖动空白处无限平移。
            </p>
          </div>
        ) : null}

        {/* 世界坐标系图层 */}
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            transform: `translate3d(${vpX}px, ${vpY}px, 0) scale(${zoom})`,
          }}
        >
          {doc.blocks.map((block) => {
            const isSelected = selectedId === block.id
            const tintClass =
              block.type === 'text'
                ? TINT_STYLES[block.tint ?? 'default'].card
                : 'border-navy-200/90 bg-white/95 dark:border-white/15 dark:bg-[#1e2028]/95'

            return (
              <div
                key={block.id}
                data-canvas-block={block.id}
                onPointerDown={() => bringToFront(block.id)}
                style={{
                  left: block.x,
                  top: block.y,
                  width: block.width,
                  height: block.height,
                  zIndex: block.zIndex || 1,
                  borderColor: isSelected ? 'var(--accent-strong)' : undefined,
                }}
                className={cn(
                  'group/blk absolute flex select-text flex-col overflow-hidden rounded-2xl border shadow-lg backdrop-blur-md transition-shadow',
                  tintClass,
                  isSelected && 'ring-2 ring-accent-400/40',
                )}
              >
                {/* 块顶部拖拽条 */}
                <div
                  onPointerDown={(e) => startDragBlock(block, e)}
                  className="flex h-8 shrink-0 cursor-move items-center justify-between gap-2 border-b border-navy-100/80 px-2.5 dark:border-white/10"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-navy-400 dark:text-ink-400">
                    <GripHorizontal size={13} />
                    <span>
                      {block.type === 'text'
                        ? '文本'
                        : block.type === 'image'
                          ? '图片'
                          : block.type === 'mindmap'
                            ? '思维导图'
                            : '表格'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {/* 文本块专属：字号与底色快捷切换 */}
                    {block.type === 'text' ? (
                      <>
                        <button
                          type="button"
                          title="减小字号"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() =>
                            updateBlock(block.id, (b) =>
                              b.type === 'text'
                                ? { ...b, fontSize: Math.max(11, (b.fontSize ?? 14) - 2) }
                                : b,
                            )
                          }
                          className="rounded px-1 text-[10.5px] font-bold text-navy-400 hover:bg-navy-100 hover:text-navy-800 dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          title="增大字号"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() =>
                            updateBlock(block.id, (b) =>
                              b.type === 'text'
                                ? { ...b, fontSize: Math.min(36, (b.fontSize ?? 14) + 2) }
                                : b,
                            )
                          }
                          className="rounded px-1 text-[10.5px] font-bold text-navy-400 hover:bg-navy-100 hover:text-navy-800 dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          A+
                        </button>
                        <div className="mx-1 flex items-center gap-1">
                          {(Object.keys(TINT_STYLES) as Array<NonNullable<TextCanvasBlock['tint']>>).map((t) => (
                            <button
                              key={t}
                              type="button"
                              title="切换卡片底色"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() =>
                                updateBlock(block.id, (b) => (b.type === 'text' ? { ...b, tint: t } : b))
                              }
                              className={cn(
                                'h-3 w-3 rounded-full border border-white/50 transition-transform hover:scale-125',
                                (block.tint ?? 'default') === t && 'ring-2 ring-navy-400 dark:ring-white',
                              )}
                              style={{ backgroundColor: TINT_STYLES[t].dot }}
                            />
                          ))}
                        </div>
                      </>
                    ) : null}

                    {/* 图片块更换图片按钮 */}
                    {block.type === 'image' ? (
                      <button
                        type="button"
                        title="更换图片"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setPendingImageBlockId(block.id)
                          fileInputRef.current?.click()
                        }}
                        className="rounded p-1 text-navy-400 hover:bg-navy-100 hover:text-navy-800 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <Upload size={12} />
                      </button>
                    ) : null}

                    <button
                      type="button"
                      title="删除此模块"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => removeBlock(block.id)}
                      className="rounded p-1 text-navy-400 hover:bg-danger-500/15 hover:text-danger-500"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* 块主体内容 */}
                <div className="min-h-0 flex-1 overflow-hidden">
                  {block.type === 'text' ? (
                    <textarea
                      value={block.text}
                      onChange={(e) =>
                        updateBlock(block.id, (b) => (b.type === 'text' ? { ...b, text: e.target.value } : b))
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      placeholder="在这里自由输入文字..."
                      style={{ fontSize: `${block.fontSize ?? 14}px` }}
                      className="h-full w-full resize-none bg-transparent p-3 leading-relaxed text-navy-900 outline-none placeholder:text-navy-300 dark:text-ink-50 dark:placeholder:text-ink-600"
                    />
                  ) : null}

                  {block.type === 'image' ? (
                    <div className="flex h-full flex-col p-2">
                      {block.src ? (
                        <img
                          src={block.src}
                          alt={block.caption || '画布图片'}
                          draggable={false}
                          className="min-h-0 w-full flex-1 rounded-lg object-contain"
                        />
                      ) : (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => {
                            setPendingImageBlockId(block.id)
                            fileInputRef.current?.click()
                          }}
                          className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-navy-200 text-[12px] text-navy-400 hover:border-accent-400 hover:text-accent-500 dark:border-white/15 dark:text-ink-400"
                        >
                          <ImageIcon size={24} />
                          <span>点击选择图片，或直接拖图进来</span>
                        </button>
                      )}
                      <input
                        value={block.caption ?? ''}
                        onChange={(e) =>
                          updateBlock(block.id, (b) => (b.type === 'image' ? { ...b, caption: e.target.value } : b))
                        }
                        onPointerDown={(e) => e.stopPropagation()}
                        placeholder="图片备注（可选）"
                        className="mt-1.5 w-full bg-transparent text-center text-[11.5px] text-navy-500 outline-none placeholder:text-navy-300 dark:text-ink-400 dark:placeholder:text-ink-600"
                      />
                    </div>
                  ) : null}

                  {block.type === 'mindmap' ? (
                    <MindMapBlock
                      root={block.root}
                      onChange={(nextRoot) =>
                        updateBlock(block.id, (b) => (b.type === 'mindmap' ? { ...b, root: nextRoot } : b))
                      }
                    />
                  ) : null}

                  {block.type === 'table' ? (
                    <TableBlock
                      rows={block.rows}
                      onChange={(nextRows) =>
                        updateBlock(block.id, (b) => (b.type === 'table' ? { ...b, rows: nextRows } : b))
                      }
                    />
                  ) : null}
                </div>

                {/* 右下角自由缩放手柄 */}
                <div
                  onPointerDown={(e) => startResizeBlock(block, e)}
                  title="拖动调整大小"
                  className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize opacity-40 transition-opacity hover:opacity-100"
                  style={{
                    background:
                      'linear-gradient(135deg, transparent 50%, var(--accent-strong) 50%)',
                  }}
                />
              </div>
            )
          })}
        </div>

        {/* 左下角轻提示：缩放与平移说明 */}
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-navy-200/70 bg-white/80 px-2.5 py-1 text-[10.5px] text-navy-500 backdrop-blur-md dark:border-white/10 dark:bg-ink-900/80 dark:text-ink-400">
          Ctrl + 滚轮缩放 · 拖动空白处平移 · 顶部按钮拖到任意位置添加 · 双击空白处新建文本
        </div>
      </div>
    </div>
  )
}
