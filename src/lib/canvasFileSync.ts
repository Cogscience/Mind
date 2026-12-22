import type { Note, Notebook } from '../types'
import {
  createEmptyCanvasDoc,
  parseCanvasDocument,
  serializeCanvasDocument,
  type CanvasArrowStyle,
  type CanvasBlock,
  type CanvasConnection,
  type CanvasNoteDoc,
} from './canvasNote'
import { uid } from './utils'

/** 将单篇画布同步写入 E:\software\Mind\画布\<文件夹>\<画布名>.canvas（仅桌面端生效） */
export function syncCanvasFileToDisk(note: Note, folders: Notebook[]): void {
  const bridge = typeof window !== 'undefined' ? window.mindDesktop?.canvas : undefined
  if (!bridge) return
  const folder = folders.find((nb) => nb.id === note.notebookId)
  const doc = parseCanvasDocument(note.contentHtml)
  void bridge.saveFile({
    id: note.id,
    folderId: note.notebookId,
    folderName: folder?.name ?? '未分类',
    title: note.title || '未命名画布',
    updatedAt: note.updatedAt,
    doc,
  })
}

/** 将全部文件夹与画布同步到 E:\software\Mind\画布 */
export function syncAllCanvasesToDisk(folders: Notebook[], notes: Note[]): void {
  const bridge = typeof window !== 'undefined' ? window.mindDesktop?.canvas : undefined
  if (!bridge) return
  const folderMap = new Map(folders.map((nb) => [nb.id, nb.name]))
  void bridge.syncAll({
    folders: folders.map((nb) => ({ id: nb.id, name: nb.name })),
    canvases: notes.map((note) => ({
      id: note.id,
      folderId: note.notebookId,
      folderName: folderMap.get(note.notebookId) ?? '未分类',
      title: note.title || '未命名画布',
      updatedAt: note.updatedAt,
      doc: parseCanvasDocument(note.contentHtml),
    })),
  })
}

export function deleteCanvasFileFromDisk(noteId: string): void {
  const bridge = typeof window !== 'undefined' ? window.mindDesktop?.canvas : undefined
  if (!bridge) return
  void bridge.deleteFile({ id: noteId })
}

export function renameCanvasFolderOnDisk(folderId: string, folderName: string): void {
  const bridge = typeof window !== 'undefined' ? window.mindDesktop?.canvas : undefined
  if (!bridge) return
  void bridge.renameFolder({ folderId, folderName })
}

export function deleteCanvasFolderOnDisk(folderId: string, folderName?: string): void {
  const bridge = typeof window !== 'undefined' ? window.mindDesktop?.canvas : undefined
  if (!bridge) return
  void bridge.deleteFolder({ folderId, folderName })
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br>')
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').trim() || '导入画布'
}

/** 解析 Obsidian .canvas 格式（{ nodes, edges }）为 Mind CanvasNoteDoc */
function parseObsidianCanvasJson(parsed: { nodes?: unknown[]; edges?: unknown[] }): CanvasNoteDoc {
  const rawNodes = Array.isArray(parsed.nodes) ? parsed.nodes : []
  const rawEdges = Array.isArray(parsed.edges) ? parsed.edges : []
  const idMap = new Map<string, string>()
  const blocks: CanvasBlock[] = []

  rawNodes.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return
    const n = raw as Record<string, unknown>
    const origId = typeof n.id === 'string' ? n.id : uid('obs')
    const newId = uid('blk')
    idMap.set(origId, newId)

    const x = typeof n.x === 'number' ? n.x : 120 + idx * 40
    const y = typeof n.y === 'number' ? n.y : 120 + idx * 40
    const width = typeof n.width === 'number' ? Math.max(160, n.width) : 340
    const height = typeof n.height === 'number' ? Math.max(80, n.height) : 160

    const nodeType = typeof n.type === 'string' ? n.type : 'text'
    let text = ''
    if (nodeType === 'text' && typeof n.text === 'string') {
      text = n.text
    } else if (nodeType === 'file' && typeof n.file === 'string') {
      text = `[[${n.file}]]`
    } else if (nodeType === 'link' && typeof n.url === 'string') {
      text = n.url
    } else if (nodeType === 'group' && typeof n.label === 'string') {
      text = n.label
    }

    blocks.push({
      id: newId,
      type: 'text',
      x,
      y,
      width,
      height,
      zIndex: idx + 1,
      text,
      html: escapeHtml(text),
      fontSize: 15,
      lineHeight: 1.6,
      tint: 'transparent',
    })
  })

  const connections: CanvasConnection[] = []
  rawEdges.forEach((raw) => {
    if (!raw || typeof raw !== 'object') return
    const e = raw as Record<string, unknown>
    const fromId = typeof e.fromNode === 'string' ? idMap.get(e.fromNode) : undefined
    const toId = typeof e.toNode === 'string' ? idMap.get(e.toNode) : undefined
    if (!fromId || !toId) return
    const fromEnd = e.fromEnd === 'arrow'
    const toEnd = e.toEnd !== 'none'
    const style: CanvasArrowStyle = fromEnd && toEnd ? 'double' : toEnd || fromEnd ? 'single' : 'none'
    const labelText = typeof e.label === 'string' ? e.label : ''
    connections.push({
      id: uid('conn'),
      fromId,
      toId,
      style,
      labelText,
      labelHtml: labelText ? escapeHtml(labelText) : '',
    })
  })

  return {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    blocks,
    connections,
  }
}

export interface ImportedCanvasItem {
  title: string
  contentHtml: string
}

/**
 * 读取用户选择的本地文件并转换为 Mind 画布：
 * 支持：Mind `.canvas` / Obsidian `.canvas` / `.json` / `.md` / `.txt` / 图片（png/jpg/webp/gif）
 */
export async function importFileAsCanvas(file: File): Promise<ImportedCanvasItem> {
  const name = file.name || '导入画布'
  const lower = name.toLowerCase()
  const baseTitle = stripExtension(name)

  // 图片文件 -> 新建画布并放入一张图片块
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(lower)) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('读取图片失败'))
      reader.readAsDataURL(file)
    })
    const doc: CanvasNoteDoc = {
      version: 1,
      viewport: { x: 0, y: 0, zoom: 1 },
      blocks: [
        {
          id: uid('blk'),
          type: 'image',
          x: 160,
          y: 120,
          width: 480,
          height: 360,
          zIndex: 1,
          src: dataUrl,
          caption: baseTitle,
        },
      ],
      connections: [],
    }
    return { title: baseTitle, contentHtml: serializeCanvasDocument(doc) }
  }

  const rawText = await file.text()

  // .canvas / .json：兼容 Mind 画布文件与 Obsidian .canvas
  if (lower.endsWith('.canvas') || lower.endsWith('.json')) {
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>
      if (Array.isArray(parsed.blocks)) {
        const vp = (parsed.viewport as Record<string, unknown> | undefined) ?? {}
        const doc: CanvasNoteDoc = {
          version: 1,
          viewport: {
            x: typeof vp.x === 'number' ? vp.x : 0,
            y: typeof vp.y === 'number' ? vp.y : 0,
            zoom: typeof vp.zoom === 'number' ? vp.zoom : 1,
          },
          blocks: parsed.blocks as CanvasBlock[],
          connections: Array.isArray(parsed.connections) ? (parsed.connections as CanvasConnection[]) : [],
        }
        const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : baseTitle
        return { title, contentHtml: serializeCanvasDocument(doc) }
      }
      if (Array.isArray(parsed.nodes)) {
        const doc = parseObsidianCanvasJson(parsed as { nodes?: unknown[]; edges?: unknown[] })
        return { title: baseTitle, contentHtml: serializeCanvasDocument(doc) }
      }
    } catch {
      // 解析失败时降级为文本块导入
    }
  }

  // .md / .txt 或其他文本文件 -> 文本块
  const cleanText = rawText.trim()
  if (!cleanText) {
    return { title: baseTitle, contentHtml: serializeCanvasDocument(createEmptyCanvasDoc()) }
  }
  const lines = cleanText.split(/\r?\n/).length
  const doc: CanvasNoteDoc = {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    blocks: [
      {
        id: uid('blk'),
        type: 'text',
        x: 140,
        y: 100,
        width: 580,
        height: Math.min(720, Math.max(220, lines * 26 + 80)),
        zIndex: 1,
        text: cleanText,
        html: escapeHtml(cleanText),
        fontSize: 15,
        lineHeight: 1.6,
        tint: 'transparent',
      },
    ],
    connections: [],
  }
  return { title: baseTitle, contentHtml: serializeCanvasDocument(doc) }
}
