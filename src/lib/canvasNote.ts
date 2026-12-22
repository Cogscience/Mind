import { uid } from './utils'

export const CANVAS_MARKER = '<!--MIND_CANVAS_V1-->'

export type CanvasBlockType = 'text' | 'image' | 'mindmap' | 'table' | 'file'

export interface MindMapNode {
  id: string
  label: string
  color?: string
  children: MindMapNode[]
}

export interface CanvasBlockBase {
  id: string
  type: CanvasBlockType
  x: number
  y: number
  width: number
  height: number
  zIndex: number
}

export interface TextCanvasBlock extends CanvasBlockBase {
  type: 'text'
  title?: string
  text: string
  /** 富文本 HTML（加粗/斜体/下划线/标题/文字颜色/高亮） */
  html?: string
  fontSize?: number
  lineHeight?: number
  tint?: 'transparent' | 'default' | 'violet' | 'sky' | 'emerald' | 'amber' | 'rose'
}

export interface ImageCanvasBlock extends CanvasBlockBase {
  type: 'image'
  src: string
  caption?: string
}

export interface MindMapCanvasBlock extends CanvasBlockBase {
  type: 'mindmap'
  root: MindMapNode
}

export interface TableCellStyle {
  color?: string
  align?: 'left' | 'center' | 'right'
  bold?: boolean
}

export interface TableCanvasBlock extends CanvasBlockBase {
  type: 'table'
  rows: string[][]
  /** 单元格样式，键为 `${rowIndex}:${colIndex}` */
  cellStyles?: Record<string, TableCellStyle>
}

export interface FileCanvasBlock extends CanvasBlockBase {
  type: 'file'
  fileName: string
  filePath: string
  ext: string
  size?: number
}

export type CanvasBlock =
  | TextCanvasBlock
  | ImageCanvasBlock
  | MindMapCanvasBlock
  | TableCanvasBlock
  | FileCanvasBlock

export interface CanvasViewport {
  x: number
  y: number
  zoom: number
}

export type CanvasArrowStyle = 'none' | 'single' | 'double'

export interface CanvasConnection {
  id: string
  fromId: string
  toId: string
  style: CanvasArrowStyle
  labelHtml?: string
  labelText?: string
}

export interface CanvasNoteDoc {
  version: 1
  viewport: CanvasViewport
  blocks: CanvasBlock[]
  connections: CanvasConnection[]
}

export function createEmptyCanvasDoc(): CanvasNoteDoc {
  return {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    blocks: [],
    connections: [],
  }
}

export function createDefaultMindMapRoot(): MindMapNode {
  return {
    id: uid('mm'),
    label: '中心主题',
    children: [
      {
        id: uid('mm'),
        label: '分支 1',
        color: '#8b5cf6',
        children: [{ id: uid('mm'), label: '子节点 1.1', children: [] }],
      },
      {
        id: uid('mm'),
        label: '分支 2',
        color: '#38bdf8',
        children: [{ id: uid('mm'), label: '子节点 2.1', children: [] }],
      },
      {
        id: uid('mm'),
        label: '分支 3',
        color: '#34d399',
        children: [],
      },
    ],
  }
}

export function createBlockAt(
  type: CanvasBlockType,
  x: number,
  y: number,
  zIndex: number,
  extra?: { src?: string; text?: string; fileName?: string; filePath?: string; ext?: string; size?: number },
): CanvasBlock {
  const id = uid('blk')
  if (type === 'text') {
    return {
      id,
      type: 'text',
      x,
      y,
      width: 360,
      height: 180,
      zIndex,
      text: extra?.text ?? '',
      html: extra?.text ? extra.text.replace(/\n/g, '<br>') : '',
      fontSize: 15,
      lineHeight: 1.6,
      tint: 'transparent',
    }
  }
  if (type === 'image') {
    return {
      id,
      type: 'image',
      x,
      y,
      width: 380,
      height: 280,
      zIndex,
      src: extra?.src ?? '',
      caption: '',
    }
  }
  if (type === 'mindmap') {
    return {
      id,
      type: 'mindmap',
      x,
      y,
      width: 560,
      height: 340,
      zIndex,
      root: createDefaultMindMapRoot(),
    }
  }
  if (type === 'file') {
    return {
      id,
      type: 'file',
      x,
      y,
      width: 240,
      height: 76,
      zIndex,
      fileName: extra?.fileName ?? '',
      filePath: extra?.filePath ?? '',
      ext: extra?.ext ?? '',
      size: extra?.size,
    }
  }
  return {
    id,
    type: 'table',
    x,
    y,
    width: 480,
    height: 240,
    zIndex,
    rows: [
      ['列 1', '列 2', '列 3'],
      ['', '', ''],
      ['', '', ''],
    ],
    cellStyles: {},
  }
}

function htmlToPlainText(html: string): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractImageSrcs(html: string): string[] {
  const results: string[] = []
  const re = /<img[^>]+src=["']([^"']+)["']/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) !== null) {
    if (m[1]) results.push(m[1])
  }
  return results
}

/** 解析笔记内容：兼容全新无限画布 JSON 与旧版富文本 HTML（自动转成画布块，零数据丢失） */
export function parseCanvasDocument(contentHtml: string): CanvasNoteDoc {
  const raw = (contentHtml || '').trim()
  if (!raw) return createEmptyCanvasDoc()

  if (raw.startsWith(CANVAS_MARKER)) {
    try {
      const parsed = JSON.parse(raw.slice(CANVAS_MARKER.length)) as Partial<CanvasNoteDoc>
      return {
        version: 1,
        viewport: {
          x: typeof parsed.viewport?.x === 'number' ? parsed.viewport.x : 0,
          y: typeof parsed.viewport?.y === 'number' ? parsed.viewport.y : 0,
          zoom: typeof parsed.viewport?.zoom === 'number' ? parsed.viewport.zoom : 1,
        },
        blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
        connections: Array.isArray(parsed.connections) ? parsed.connections : [],
      }
    } catch {
      return createEmptyCanvasDoc()
    }
  }

  // 旧版富文本笔记无缝迁移为画布块
  const blocks: CanvasBlock[] = []
  const text = htmlToPlainText(raw)
  let nextY = 80
  if (text) {
    const lines = text.split('\n').length
    const h = Math.min(520, Math.max(200, lines * 26 + 72))
    blocks.push({
      id: uid('blk'),
      type: 'text',
      x: 100,
      y: nextY,
      width: 520,
      height: h,
      zIndex: 1,
      text,
      html: text.replace(/\n/g, '<br>'),
      fontSize: 15,
      lineHeight: 1.6,
      tint: 'transparent',
    })
    nextY += h + 32
  }
  const imgs = extractImageSrcs(raw)
  imgs.forEach((src, idx) => {
    blocks.push({
      id: uid('blk'),
      type: 'image',
      x: 100 + idx * 40,
      y: nextY,
      width: 420,
      height: 300,
      zIndex: blocks.length + 1,
      src,
      caption: '',
    })
    nextY += 320
  })

  return {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    blocks,
    connections: [],
  }
}

export function serializeCanvasDocument(doc: CanvasNoteDoc): string {
  return `${CANVAS_MARKER}${JSON.stringify(doc)}`
}

export function summarizeCanvasNote(contentHtml: string): {
  blockCount: number
  previewText: string
  counts: Record<CanvasBlockType, number>
} {
  const doc = parseCanvasDocument(contentHtml)
  const counts: Record<CanvasBlockType, number> = { text: 0, image: 0, mindmap: 0, table: 0, file: 0 }
  let previewText = ''
  for (const blk of doc.blocks) {
    counts[blk.type] += 1
    if (!previewText) {
      if (blk.type === 'text' && blk.text.trim()) {
        previewText = blk.text.trim().replace(/\s+/g, ' ').slice(0, 90)
      } else if (blk.type === 'mindmap' && blk.root?.label) {
        previewText = `思维导图：${blk.root.label}`
      } else if (blk.type === 'table') {
        const firstRow = blk.rows[0]?.filter(Boolean).join(' · ')
        previewText = firstRow ? `表格：${firstRow}` : '表格模块'
      } else if (blk.type === 'image') {
        previewText = blk.caption ? `图片：${blk.caption}` : '包含图片模块'
      } else if (blk.type === 'file') {
        previewText = blk.fileName ? `文件：${blk.fileName}` : '包含文件模块'
      }
    }
  }
  return {
    blockCount: doc.blocks.length,
    previewText,
    counts,
  }
}
