import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Code2,
  Crosshair,
  Database,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitBranch,
  GripHorizontal,
  Image as ImageIcon,
  Link2,
  Minus,
  Paperclip,
  Plus,
  Presentation,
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
  type CanvasArrowStyle,
  type CanvasBlock,
  type CanvasBlockType,
  type CanvasNoteDoc,
  type TextCanvasBlock,
} from '../../lib/canvasNote'
import { formatTimeFromISO } from '../../lib/date'
import { isDesktopHost } from '../../lib/desktopBridge'
import { cn, uid } from '../../lib/utils'
import { toast } from '../../store/ui'
import { Badge, Button, IconButton } from '../ui'
import { CanvasConnectionsLayer } from './CanvasConnectionsLayer'
import { MindMapBlock } from './MindMapBlock'
import { RichCanvasTextBlock } from './RichCanvasTextBlock'
import { TableBlock } from './TableBlock'

const TINT_BG_CLASSES: Record<NonNullable<TextCanvasBlock['tint']>, string> = {
  transparent: 'bg-transparent',
  default: 'bg-white/80 dark:bg-[#1e2028]/80',
  violet: 'bg-violet-50/85 dark:bg-violet-950/65',
  sky: 'bg-sky-50/85 dark:bg-sky-950/65',
  emerald: 'bg-emerald-50/85 dark:bg-emerald-950/65',
  amber: 'bg-amber-50/85 dark:bg-amber-950/65',
  rose: 'bg-rose-50/85 dark:bg-rose-950/65',
}

const TOOL_ITEMS: Array<{
  type: CanvasBlockType
  label: string
  icon: typeof Type
  hint: string
}> = [
  { type: 'text', label: '文本框', icon: Type, hint: '拖到画布任意位置添加文本' },
  { type: 'image', label: '图片', icon: ImageIcon, hint: '拖到画布任意位置添加图片（也支持 Ctrl+V 粘贴截图）' },
  { type: 'file', label: '文件', icon: Paperclip, hint: '拖到画布任意位置导入任意格式文件（双击用系统默认程序打开）' },
  { type: 'mindmap', label: '思维导图', icon: GitBranch, hint: '拖到画布任意位置添加可编辑思维导图' },
  { type: 'table', label: '表格', icon: Table2, hint: '拖到画布任意位置添加可编辑表格' },
]

function getCanvasFileVisual(ext: string): { icon: typeof FileText; colorClass: string } {
  const e = (ext || '').toLowerCase()
  if (e === '.py' || e === '.ipynb') return { icon: Code2, colorClass: 'text-blue-400' }
  if (e === '.m') return { icon: Code2, colorClass: 'text-orange-400' }
  if (e === '.mat' || e === '.edf' || e === '.fif' || e === '.set' || e === '.nii' || e === '.gz') {
    return { icon: Database, colorClass: 'text-cyan-400' }
  }
  if (e === '.doc' || e === '.docx') return { icon: FileText, colorClass: 'text-sky-400' }
  if (e === '.xls' || e === '.xlsx' || e === '.csv' || e === '.tsv') {
    return { icon: FileSpreadsheet, colorClass: 'text-emerald-400' }
  }
  if (e === '.ppt' || e === '.pptx') return { icon: Presentation, colorClass: 'text-amber-400' }
  if (e === '.pdf') return { icon: FileText, colorClass: 'text-rose-400' }
  if (e === '.zip' || e === '.rar' || e === '.7z') return { icon: FileArchive, colorClass: 'text-purple-400' }
  if (e === '.txt' || e === '.md') return { icon: FileText, colorClass: 'text-slate-300' }
  return { icon: File, colorClass: 'text-accent-400' }
}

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
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null)
  const [editingConnId, setEditingConnId] = useState<string | null>(null)
  const [showConnectMenu, setShowConnectMenu] = useState(false)
  const [connectStyle, setConnectStyle] = useState<CanvasArrowStyle | null>(null)
  const [connectFromId, setConnectFromId] = useState<string | null>(null)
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

  const pickAttachmentForBlock = useCallback(
    async (blockId: string, originX: number, originY: number) => {
      if (!isDesktopHost() || !window.mindDesktop?.canvas?.importCanvasAttachment) {
        toast('在画布中直接导入本地文件并双击打开需要在桌面端 Mind 中使用', 'warning')
        return
      }
      const res = await window.mindDesktop.canvas.importCanvasAttachment({ folderName })
      if (res.canceled) return
      if (!res.ok || res.files.length === 0) {
        toast(res.error || '导入文件失败', 'danger')
        return
      }
      const [first, ...rest] = res.files
      mutateDoc((prev) => {
        let maxZ = prev.blocks.reduce((m, b) => Math.max(m, b.zIndex || 1), 1)
        const updated = prev.blocks.map((b) =>
          b.id === blockId && b.type === 'file'
            ? {
                ...b,
                fileName: first.name,
                filePath: first.path,
                ext: first.ext,
                size: first.size,
              }
            : b,
        )
        const extras = rest.map((f, idx) => {
          maxZ += 1
          return createBlockAt('file', originX, originY + (idx + 1) * 92, maxZ, {
            fileName: f.name,
            filePath: f.path,
            ext: f.ext,
            size: f.size,
          })
        })
        return { ...prev, blocks: [...updated, ...extras] }
      })
    },
    [folderName, mutateDoc],
  )

  const spawnBlock = useCallback(
    (
      type: CanvasBlockType,
      worldX: number,
      worldY: number,
      extra?: { src?: string; text?: string; fileName?: string; filePath?: string; ext?: string; size?: number },
    ) => {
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
      } else if (type === 'file' && !extra?.filePath) {
        window.setTimeout(() => void pickAttachmentForBlock(block.id, worldX, worldY), 20)
      }
      return block
    },
    [mutateDoc, pickAttachmentForBlock],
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
        connections: prev.connections.filter((c) => c.fromId !== blockId && c.toId !== blockId),
      }))
      setSelectedId((cur) => (cur === blockId ? null : cur))
    },
    [mutateDoc],
  )

  const handleConnectBlockClick = useCallback(
    (blockId: string) => {
      if (!connectStyle) return false
      if (!connectFromId) {
        setConnectFromId(blockId)
        return true
      }
      if (connectFromId === blockId) {
        setConnectFromId(null)
        return true
      }
      const newConnId = uid('conn')
      mutateDoc((prev) => ({
        ...prev,
        connections: [
          ...prev.connections,
          {
            id: newConnId,
            fromId: connectFromId,
            toId: blockId,
            style: connectStyle,
            labelHtml: '',
            labelText: '',
          },
        ],
      }))
      setConnectFromId(null)
      setConnectStyle(null)
      setSelectedConnId(newConnId)
      return true
    },
    [connectStyle, connectFromId, mutateDoc],
  )

  // 全局键盘支持：选中连线时按空格输入文字、按 Delete 删除连线；连接模式下按 Esc 退出
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Keep-Alive 隐藏时不响应全局按键
      if (!canvasRef.current || canvasRef.current.offsetParent === null) return
      if (e.key === 'Escape') {
        if (connectStyle || showConnectMenu) {
          setConnectStyle(null)
          setConnectFromId(null)
          setShowConnectMenu(false)
          return
        }
        if (selectedConnId && !editingConnId) {
          setSelectedConnId(null)
          return
        }
      }
      if (!selectedConnId || editingConnId) return
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName
      const isEditingInput =
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable
      if (isEditingInput) return

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault()
        setEditingConnId(selectedConnId)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        mutateDoc((prev) => ({
          ...prev,
          connections: prev.connections.filter((c) => c.id !== selectedConnId),
        }))
        setSelectedConnId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [connectStyle, showConnectMenu, selectedConnId, editingConnId, mutateDoc])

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
      // Keep-Alive 隐藏时不拦截其他页面的粘贴事件
      if (!canvasRef.current || canvasRef.current.offsetParent === null) return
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
    if (isLeftOnBg) {
      setSelectedId(null)
      setSelectedConnId(null)
      setEditingConnId(null)
      setShowConnectMenu(false)
    }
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
      const minW = block.type === 'file' ? 140 : 180
      const minH = block.type === 'file' ? 56 : 110
      const nw = Math.max(minW, Math.round(origW + (ev.clientX - startX) / z))
      const nh = Math.max(minH, Math.round(origH + (ev.clientY - startY) / z))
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

    // 1. 拖入本地文件（图片生成图片块，其他任意格式如 .py / .m / .mat / Word / Excel / PPT / PDF 生成文件块）
    const allDropped = Array.from(event.dataTransfer.files ?? [])
    if (allDropped.length > 0) {
      const imageFiles = allDropped.filter((f) => f.type.startsWith('image/'))
      const otherFiles = allDropped.filter((f) => !f.type.startsWith('image/'))

      for (let i = 0; i < imageFiles.length; i += 1) {
        const src = await readFileAsDataUrl(imageFiles[i]).catch(() => '')
        if (src) spawnBlock('image', world.x + i * 32, world.y + i * 32, { src })
      }

      if (otherFiles.length > 0 && isDesktopHost() && window.mindDesktop?.canvas?.importCanvasAttachment && window.mindDesktop?.notebook?.getPathForFile) {
        const paths = otherFiles
          .map((f) => window.mindDesktop!.notebook!.getPathForFile(f))
          .filter((p) => Boolean(p))
        if (paths.length > 0) {
          const res = await window.mindDesktop.canvas.importCanvasAttachment({ folderName, filePaths: paths })
          if (res.ok && res.files.length > 0) {
            res.files.forEach((f, idx) => {
              spawnBlock('file', world.x, world.y + (imageFiles.length + idx) * 92, {
                fileName: f.name,
                filePath: f.path,
                ext: f.ext,
                size: f.size,
              })
            })
          }
        }
      }
      return
    }

    // 2. 从顶部工具栏拖入组件按钮
    const toolType = event.dataTransfer.getData('application/x-mind-canvas-tool') as CanvasBlockType
    if (toolType === 'text' || toolType === 'image' || toolType === 'file' || toolType === 'mindmap' || toolType === 'table') {
      spawnBlock(toolType, world.x - 140, world.y - 45)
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
            placeholder="未命名画布"
            className="w-[150px] min-w-[100px] border-0 bg-transparent text-[15px] font-bold text-navy-900 outline-none placeholder:text-navy-300 sm:w-[210px] dark:text-ink-50"
          />
          <span className="hidden text-[11px] text-navy-400 md:inline dark:text-ink-500">
            {savedAt ? `已保存 ${formatTimeFromISO(savedAt)}` : '自动保存'}
          </span>
        </div>

        {/* 中：可拖拽到画布任意位置的 4 个万能组件按钮 + 智能连接按钮 */}
        <div className="relative flex flex-wrap items-center gap-1.5 rounded-xl border border-navy-100/90 bg-navy-50/70 p-1 dark:border-white/10 dark:bg-white/[0.04]">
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

          <span className="mx-0.5 h-4 w-px bg-navy-200/80 dark:bg-white/15" />

          {/* 连接按钮：点击选择 无箭头 / 单箭头 / 双箭头，再依次点击两个模块连线 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (connectStyle) {
                  setConnectStyle(null)
                  setConnectFromId(null)
                  setShowConnectMenu(false)
                } else {
                  setShowConnectMenu((v) => !v)
                }
              }}
              style={connectStyle ? { backgroundColor: 'var(--accent-fill)', color: '#ffffff' } : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-colors',
                !connectStyle &&
                  'text-navy-700 hover:bg-white hover:text-navy-950 dark:text-ink-200 dark:hover:bg-white/10 dark:hover:text-white',
              )}
            >
              <Link2 size={14} style={connectStyle ? undefined : { color: 'var(--accent-strong)' }} />
              {connectStyle ? '取消连接' : '连接'}
            </button>

            {showConnectMenu ? (
              <div className="absolute right-0 top-full z-40 mt-2 w-40 rounded-xl border border-navy-200/90 bg-white/95 p-1.5 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#1e2028]/95">
                {(
                  [
                    { style: 'none', label: '无箭头连线', icon: Minus },
                    { style: 'single', label: '单箭头连线', icon: ArrowRight },
                    { style: 'double', label: '双箭头连线', icon: ArrowLeftRight },
                  ] as const
                ).map(({ style, label, icon: ArrowIcon }) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => {
                      setConnectStyle(style)
                      setConnectFromId(null)
                      setShowConnectMenu(false)
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-navy-700 hover:bg-navy-100 dark:text-ink-100 dark:hover:bg-white/10"
                  >
                    <ArrowIcon size={14} style={{ color: 'var(--accent-strong)' }} />
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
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
            title="删除这个画布"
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

        {/* 连接模式操作提示横幅 */}
        {connectStyle ? (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-accent-400/70 bg-white/95 px-4 py-1.5 text-[12px] font-semibold text-navy-800 shadow-lg backdrop-blur-md dark:bg-[#1e2028]/95 dark:text-ink-50">
            {connectFromId
              ? '已选中起点，请点击第二个模块完成连接（Esc 取消）'
              : `连接模式（${connectStyle === 'none' ? '无箭头' : connectStyle === 'single' ? '单箭头' : '双箭头'}）：请依次点击两个模块（Esc 取消）`}
          </div>
        ) : null}

        {/* 世界坐标系图层 */}
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            transform: `translate3d(${vpX}px, ${vpY}px, 0) scale(${zoom})`,
          }}
        >
          {/* 智能弯曲避障连接线层 */}
          <CanvasConnectionsLayer
            blocks={doc.blocks}
            connections={doc.connections}
            selectedConnId={selectedConnId}
            editingConnId={editingConnId}
            onSelectConn={(id) => {
              setSelectedConnId(id)
              setSelectedId(null)
            }}
            onStartEditConn={(id) => {
              setSelectedConnId(id)
              setEditingConnId(id)
            }}
            onEndEditConn={() => setEditingConnId(null)}
            onUpdateConnLabel={(id, html, text) =>
              mutateDoc((prev) => ({
                ...prev,
                connections: prev.connections.map((c) =>
                  c.id === id ? { ...c, labelHtml: html, labelText: text } : c,
                ),
              }))
            }
            onDeleteConn={(id) => {
              mutateDoc((prev) => ({
                ...prev,
                connections: prev.connections.filter((c) => c.id !== id),
              }))
              setSelectedConnId((cur) => (cur === id ? null : cur))
              setEditingConnId((cur) => (cur === id ? null : cur))
            }}
          />

          {doc.blocks.map((block) => {
            const isSelected = selectedId === block.id
            const isConnectSource = connectFromId === block.id
            const textTint = block.type === 'text' ? (block.tint ?? 'transparent') : 'transparent'
            const hasExplicitBg = block.type === 'text' && textTint !== 'transparent'

            return (
              <div
                key={block.id}
                data-canvas-block={block.id}
                onPointerDownCapture={(e) => {
                  if (connectStyle) {
                    e.preventDefault()
                    e.stopPropagation()
                    handleConnectBlockClick(block.id)
                  }
                }}
                onPointerDown={() => {
                  if (!connectStyle) {
                    bringToFront(block.id)
                    setSelectedConnId(null)
                    setEditingConnId(null)
                  }
                }}
                style={{
                  left: block.x,
                  top: block.y,
                  width: block.width,
                  height: block.height,
                  zIndex: block.zIndex || 1,
                }}
                className={cn(
                  // 平时完全无框融入画布背景，仅当鼠标悬停时在背景浮现轻柔轮廓；文本块保持默认光标不继承抓手
                  'group/blk absolute flex cursor-default select-text flex-col rounded-2xl border border-transparent transition-colors duration-150',
                  hasExplicitBg
                    ? TINT_BG_CLASSES[textTint]
                    : 'bg-transparent hover:border-navy-300/60 hover:bg-white/35 dark:hover:border-white/20 dark:hover:bg-white/[0.04]',
                  hasExplicitBg && 'hover:border-navy-300/70 dark:hover:border-white/25',
                  isSelected && 'hover:border-accent-400/70',
                  connectStyle && 'cursor-crosshair hover:border-accent-400 hover:bg-accent-500/10',
                  isConnectSource && 'border-accent-400 ring-2 ring-accent-400/70',
                )}
              >
                {/* 悬停才出现的顶部悬浮拖动手柄（平时完全隐身，不占任何内容空间） */}
                <div
                  onPointerDown={(e) => startDragBlock(block, e)}
                  className="pointer-events-none absolute -top-7 left-0 right-0 flex h-7 cursor-move items-center justify-between px-1 opacity-0 transition-opacity duration-150 group-hover/blk:pointer-events-auto group-hover/blk:opacity-100"
                >
                  <div className="inline-flex items-center gap-1 rounded-lg border border-navy-200/80 bg-white/90 px-2 py-0.5 text-[10.5px] font-semibold text-navy-500 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-[#1e2028]/90 dark:text-ink-300">
                    <GripHorizontal size={12} />
                    <span>
                      {block.type === 'text'
                        ? '拖动文本'
                        : block.type === 'image'
                          ? '拖动图片'
                          : block.type === 'file'
                            ? '拖动文件'
                            : block.type === 'mindmap'
                              ? '拖动思维导图'
                              : '拖动表格'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 rounded-lg border border-navy-200/80 bg-white/90 px-1 py-0.5 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-[#1e2028]/90">
                    {block.type === 'image' ? (
                      <button
                        type="button"
                        title="更换图片"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          setPendingImageBlockId(block.id)
                          fileInputRef.current?.click()
                        }}
                        className="rounded p-1 text-navy-500 hover:bg-navy-100 hover:text-navy-900 dark:text-ink-300 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <Upload size={11} />
                      </button>
                    ) : null}

                    {block.type === 'file' ? (
                      <>
                        <button
                          type="button"
                          title="更换文件"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => void pickAttachmentForBlock(block.id, block.x, block.y)}
                          className="rounded p-1 text-navy-500 hover:bg-navy-100 hover:text-navy-900 dark:text-ink-300 dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          <Upload size={11} />
                        </button>
                        {block.filePath ? (
                          <button
                            type="button"
                            title="在文件夹中定位"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => void window.mindDesktop?.canvas?.revealFile(block.filePath)}
                            className="rounded p-1 text-navy-500 hover:bg-navy-100 hover:text-navy-900 dark:text-ink-300 dark:hover:bg-white/10 dark:hover:text-white"
                          >
                            <FolderOpen size={11} />
                          </button>
                        ) : null}
                      </>
                    ) : null}

                    <button
                      type="button"
                      title="删除此模块"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => removeBlock(block.id)}
                      className="rounded p-1 text-navy-500 hover:bg-danger-500/15 hover:text-danger-500 dark:text-ink-300"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                {/* 块主体内容（无框纯粹呈现） */}
                <div className="min-h-0 flex-1 overflow-visible">
                  {block.type === 'text' ? (
                    <RichCanvasTextBlock
                      block={block}
                      onChange={(patch) =>
                        updateBlock(block.id, (b) => (b.type === 'text' ? { ...b, ...patch } : b))
                      }
                    />
                  ) : null}

                  {block.type === 'image' ? (
                    <div className="flex h-full flex-col">
                      {block.src ? (
                        <img
                          src={block.src}
                          alt={block.caption || '画布图片'}
                          draggable={false}
                          onPointerDown={(e) => startDragBlock(block, e)}
                          className="min-h-0 w-full flex-1 cursor-move rounded-xl object-contain"
                        />
                      ) : (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => {
                            setPendingImageBlockId(block.id)
                            fileInputRef.current?.click()
                          }}
                          className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-navy-200 text-[12px] text-navy-400 hover:border-accent-400 hover:text-accent-500 dark:border-white/20 dark:text-ink-400"
                        >
                          <ImageIcon size={24} />
                          <span>点击选择图片，或直接拖图进来</span>
                        </button>
                      )}
                      {block.caption ? (
                        <input
                          value={block.caption}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => (b.type === 'image' ? { ...b, caption: e.target.value } : b))
                          }
                          onPointerDown={(e) => e.stopPropagation()}
                          className="mt-1 w-full bg-transparent text-center text-[11.5px] text-navy-500 outline-none dark:text-ink-300"
                        />
                      ) : (
                        <input
                          value=""
                          onChange={(e) =>
                            updateBlock(block.id, (b) => (b.type === 'image' ? { ...b, caption: e.target.value } : b))
                          }
                          onPointerDown={(e) => e.stopPropagation()}
                          placeholder="添加备注…"
                          className="mt-1 w-full bg-transparent text-center text-[11px] text-navy-400 opacity-0 outline-none transition-opacity placeholder:text-navy-400/70 focus:opacity-100 group-hover/blk:opacity-80 dark:text-ink-400"
                        />
                      )}
                    </div>
                  ) : null}

                  {block.type === 'file' ? (
                    block.filePath ? (
                      (() => {
                        const vis = getCanvasFileVisual(block.ext)
                        const FileIcon = vis.icon
                        return (
                          <div
                            title={`双击用系统默认程序打开：${block.fileName}`}
                            onPointerDown={(e) => startDragBlock(block, e)}
                            onDoubleClick={(e) => {
                              e.stopPropagation()
                              if (!isDesktopHost() || !window.mindDesktop?.canvas?.openFile) {
                                toast('双击使用系统默认程序打开需要在桌面端 Mind 中使用', 'warning')
                                return
                              }
                              void window.mindDesktop.canvas.openFile(block.filePath).then((res) => {
                                if (!res.ok) toast(res.error || '打开文件失败', 'danger')
                              })
                            }}
                            className="flex h-full w-full cursor-pointer select-none items-center gap-3 rounded-2xl px-3.5 py-2.5 transition-colors"
                          >
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 dark:bg-white/[0.07]">
                              <FileIcon size={20} className={vis.colorClass} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13.5px] font-semibold text-navy-900 dark:text-ink-50">
                                {block.fileName}
                              </p>
                              <p className="mt-0.5 truncate font-mono text-[11px] text-navy-400 dark:text-ink-400">
                                {(block.ext || '').replace(/^\./, '').toUpperCase() || 'FILE'} · 双击打开
                              </p>
                            </div>
                          </div>
                        )
                      })()
                    ) : (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => void pickAttachmentForBlock(block.id, block.x, block.y)}
                        className="flex h-full w-full items-center justify-center gap-2 rounded-xl border border-dashed border-navy-200 px-3 text-[12px] text-navy-400 hover:border-accent-400 hover:text-accent-500 dark:border-white/20 dark:text-ink-400"
                      >
                        <Paperclip size={16} />
                        <span>点击选择文件，或直接拖文件进来</span>
                      </button>
                    )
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
                      cellStyles={block.cellStyles}
                      onChange={(nextRows, nextStyles) =>
                        updateBlock(block.id, (b) =>
                          b.type === 'table' ? { ...b, rows: nextRows, cellStyles: nextStyles } : b,
                        )
                      }
                    />
                  ) : null}
                </div>

                {/* 右下角自由缩放手柄（平时完全隐身，仅悬停浮现） */}
                <div
                  onPointerDown={(e) => startResizeBlock(block, e)}
                  title="拖动调整大小"
                  className="pointer-events-none absolute bottom-0.5 right-0.5 h-3.5 w-3.5 cursor-nwse-resize rounded-br-lg opacity-0 transition-opacity group-hover/blk:pointer-events-auto group-hover/blk:opacity-75 hover:!opacity-100"
                  style={{
                    background: 'linear-gradient(135deg, transparent 50%, var(--accent-strong) 50%)',
                  }}
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
