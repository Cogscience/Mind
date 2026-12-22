import { create } from 'zustand'
import { uid } from './utils'
import { parseCanvasDocument } from './canvasNote'
import type { Note } from '../types'

export type ResearchSourceKind = 'pdf' | 'docx' | 'md' | 'txt' | 'canvas' | 'web' | 'image' | 'paste'

export interface ResearchSourcePage {
  page: number
  text: string
}

export interface ResearchSource {
  id: string
  name: string
  kind: ResearchSourceKind
  filePath?: string
  imageDataUrl?: string
  checked: boolean
  addedAt: string
  charCount: number
  pages: ResearchSourcePage[]
}

export interface CitationRef {
  num: number
  sourceId: string
  sourceName: string
  page: number
  excerpt: string
  imageDataUrl?: string
}

export interface NotebookMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations?: CitationRef[]
  createdAt: string
  engine?: 'agent' | 'api'
  model?: string
  statusText?: string
  error?: string
}

export interface ResearchNotebook {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  sources: ResearchSource[]
  messages: NotebookMessage[]
}

const DB_NAME = 'mind-research-notebooks'
const DB_VERSION = 1
const STORE_NAME = 'state'
const STATE_KEY = 'notebooks-v1'

let dbPromise: Promise<IDBDatabase> | null = null

function openDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Failed to open notebook DB'))
  })
  return dbPromise
}

async function loadPersistedNotebooks(): Promise<{ notebooks: ResearchNotebook[]; activeId: string | null }> {
  try {
    const db = await openDB()
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(STATE_KEY)
      req.onsuccess = () => {
        const val = req.result as { notebooks?: ResearchNotebook[]; activeId?: string | null } | undefined
        const notebooks = Array.isArray(val?.notebooks) ? val.notebooks : []
        const activeId = typeof val?.activeId === 'string' ? val.activeId : notebooks[0]?.id ?? null
        resolve({ notebooks, activeId })
      }
      req.onerror = () => resolve({ notebooks: [], activeId: null })
    })
  } catch {
    return { notebooks: [], activeId: null }
  }
}

let saveQueue: Promise<void> = Promise.resolve()

function persistNotebooks(notebooks: ResearchNotebook[], activeId: string | null): void {
  saveQueue = saveQueue
    .catch(() => undefined)
    .then(async () => {
      try {
        const db = await openDB()
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite')
          tx.objectStore(STORE_NAME).put({ notebooks, activeId }, STATE_KEY)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
      } catch {
        // ignore persistence errors
      }
    })
}

/**
 * 彻底清除回答中的所有引用标签（如 [1]、[1, 2]、[1][2]、[1-3]、【1】），
 * 同时保留普通 Markdown 链接 [标题](url) 与任务复选框 - [ ]，
 * 并清理标点前残留空格，确保粘贴到论文/Word/Obsidian 100% 干净。
 */
export function stripCitationTags(text: string): string {
  if (!text) return ''
  return (
    text
      // 移除 [1]、[1, 2]、[1、2]、[1-3]、[1–3]、[1][2]（排除后面紧跟 (url) 的 Markdown 链接）
      .replace(/(?:\s*\[(?:\d+(?:\s*[,，、\-–—]\s*\d+)*)\](?!\s*\())+/g, '')
      // 移除中文方括号引用 【1】、【1, 2】
      .replace(/(?:\s*【(?:\d+(?:\s*[,，、\-–—]\s*\d+)*)】)+/g, '')
      // 清理中文标点前的多余空格
      .replace(/[ \t]+([，。；：！？、）》」』])/g, '$1')
      // 清理英文标点前的多余空格
      .replace(/[ \t]+([,.;:!?)\]])/g, '$1')
      // 合并行内连续多余空格（保留行首缩进和换行）
      .replace(/([^\n ])[ \t]{2,}/g, '$1 ')
      .trim()
  )
}

/** 将普通文本切分为带页码的段落列表 */
export function splitTextToSourcePages(rawText: string, pageSize = 2000): ResearchSourcePage[] {
  const clean = (rawText || '').trim()
  if (!clean) return []
  const lines = clean.split(/\r?\n/)
  const pages: ResearchSourcePage[] = []
  let buf: string[] = []
  let curLen = 0
  let pageNo = 1
  for (const line of lines) {
    buf.push(line)
    curLen += line.length + 1
    if (curLen >= pageSize) {
      pages.push({ page: pageNo, text: buf.join('\n').trim() })
      buf = []
      curLen = 0
      pageNo += 1
    }
  }
  if (buf.length > 0) {
    const joined = buf.join('\n').trim()
    if (joined) pages.push({ page: pageNo, text: joined })
  }
  return pages
}

/** 将 Mind 画布转换为资料库来源 */
export function mindCanvasNoteToSource(note: Note, folderName?: string): ResearchSource {
  const doc = parseCanvasDocument(note.contentHtml)
  const parts: string[] = []
  if (note.title) parts.push(`# ${note.title}`)
  for (const blk of doc.blocks) {
    if (blk.type === 'text' && blk.text.trim()) {
      parts.push(blk.text.trim())
    } else if (blk.type === 'table' && blk.rows.length > 0) {
      parts.push(blk.rows.map((r) => r.join(' | ')).join('\n'))
    } else if (blk.type === 'mindmap' && blk.root) {
      const lines: string[] = []
      const walk = (node: { label: string; children?: Array<{ label: string; children?: unknown[] }> }, depth: number) => {
        lines.push(`${'  '.repeat(depth)}- ${node.label}`)
        node.children?.forEach((c) => walk(c as typeof node, depth + 1))
      }
      walk(blk.root, 0)
      parts.push(lines.join('\n'))
    } else if (blk.type === 'image' && blk.caption?.trim()) {
      parts.push(`[图片标注] ${blk.caption.trim()}`)
    }
  }
  const fullText = parts.join('\n\n')
  const pages = splitTextToSourcePages(fullText, 2000)
  const charCount = pages.reduce((s, p) => s + p.text.length, 0)
  return {
    id: uid('src'),
    name: folderName ? `${folderName} / ${note.title || '未命名画布'}` : note.title || '未命名画布',
    kind: 'canvas',
    checked: true,
    addedAt: new Date().toISOString(),
    charCount,
    pages,
  }
}

function extractQueryTerms(query: string): string[] {
  const cleaned = query.toLowerCase().trim()
  if (!cleaned) return []
  const terms = new Set<string>()
  // 英文词与数字
  for (const m of cleaned.match(/[a-z0-9_-]{2,}/g) ?? []) {
    terms.add(m)
  }
  // 中文 2-gram 切词（无需额外分词库即可高准确度召回）
  const zhRuns = cleaned.match(/[\u4e00-\u9fa5]{2,}/g) ?? []
  for (const run of zhRuns) {
    terms.add(run)
    for (let i = 0; i < run.length - 1; i += 1) {
      terms.add(run.slice(i, i + 2))
    }
  }
  return Array.from(terms)
}

export interface GroundedImagePayload {
  mimeType: string
  base64: string
  dataUrl: string
}

/**
 * 构建严格有据问答（NotebookLM 风格）的上下文与引用编号表：
 * - 总字数 <= 90,000 时全量纳入全部已勾选页，零信息丢失；
 * - 超长时按相关性打分精选最相关片段，同时确保每份勾选来源至少保留首页概览；
 * - 若包含勾选的图片资料，同时返回多模态图片数组与本地路径提示。
 */
export function buildGroundedContext(
  sources: ResearchSource[],
  question: string,
  maxTotalChars = 90000,
): { prompt: string; citations: CitationRef[]; images: GroundedImagePayload[] } {
  const checkedSources = sources.filter((s) => s.checked && (s.pages.length > 0 || s.imageDataUrl))
  if (checkedSources.length === 0) {
    return { prompt: question, citations: [], images: [] }
  }

  interface CandidateChunk {
    sourceId: string
    sourceName: string
    kind: ResearchSourceKind
    filePath?: string
    imageDataUrl?: string
    page: number
    text: string
    score: number
    order: number
  }

  const allChunks: CandidateChunk[] = []
  let orderIdx = 0
  for (const src of checkedSources) {
    if (src.kind === 'image') {
      allChunks.push({
        sourceId: src.id,
        sourceName: src.name,
        kind: 'image',
        filePath: src.filePath,
        imageDataUrl: src.imageDataUrl,
        page: 1,
        text: src.filePath
          ? `图片资料「${src.name}」（本地路径：${src.filePath}，请直接读取该图片中的文字、图表与数据并结合回答）`
          : `图片资料「${src.name}」（已随本消息附带图片，请直接识别图片中的文字、图表与数据并结合回答）`,
        score: 100,
        order: orderIdx++,
      })
      continue
    }
    for (const p of src.pages) {
      const text = p.text.trim()
      if (!text) continue
      allChunks.push({
        sourceId: src.id,
        sourceName: src.name,
        kind: src.kind,
        page: p.page,
        text,
        score: 0,
        order: orderIdx++,
      })
    }
  }

  const totalChars = allChunks.reduce((sum, c) => sum + c.text.length, 0)
  let selected: CandidateChunk[] = allChunks

  if (totalChars > maxTotalChars) {
    const terms = extractQueryTerms(question)
    for (const chunk of allChunks) {
      if (chunk.kind === 'image') continue
      const lower = chunk.text.toLowerCase()
      let score = 0
      for (const t of terms) {
        if (lower.includes(t)) score += t.length >= 3 ? 3 : 1
      }
      if (chunk.page === 1) score += 1.5
      chunk.score = score
    }

    const pickedSet = new Set<number>()
    let usedChars = 0

    // 先保底每份资料至少纳入 1 页最相关片段
    for (const src of checkedSources) {
      const best = allChunks
        .filter((c) => c.sourceId === src.id)
        .sort((a, b) => b.score - a.score || a.page - b.page)[0]
      if (best && usedChars + best.text.length <= maxTotalChars) {
        pickedSet.add(best.order)
        usedChars += best.text.length
      }
    }

    // 再按相关性从高到低填满上下文预算
    const ranked = [...allChunks].sort((a, b) => b.score - a.score || a.order - b.order)
    for (const c of ranked) {
      if (pickedSet.has(c.order)) continue
      if (usedChars + c.text.length > maxTotalChars) continue
      pickedSet.add(c.order)
      usedChars += c.text.length
    }

    selected = allChunks.filter((c) => pickedSet.has(c.order))
  }

  const citations: CitationRef[] = []
  const contextBlocks: string[] = []
  const images: GroundedImagePayload[] = []

  selected.forEach((chunk, idx) => {
    const num = idx + 1
    citations.push({
      num,
      sourceId: chunk.sourceId,
      sourceName: chunk.sourceName,
      page: chunk.page,
      excerpt: chunk.text.slice(0, 600),
      imageDataUrl: chunk.imageDataUrl,
    })
    if (chunk.kind === 'image') {
      contextBlocks.push(`[${num}] 图片来源：${chunk.sourceName}\n${chunk.text}`)
      if (chunk.imageDataUrl) {
        const m = chunk.imageDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/)
        if (m) {
          images.push({ mimeType: m[1], base64: m[2], dataUrl: chunk.imageDataUrl })
        }
      }
    } else {
      contextBlocks.push(`[${num}] 来源：${chunk.sourceName}（第 ${chunk.page} 页）\n${chunk.text}`)
    }
  })

  const prompt = [
    '你现在处于 Mind「科研资料库（严格有据问答）」模式，类似 Google NotebookLM。请严格遵守以下规则：',
    '1. 只能依据下方提供的编号资料片段（含附带的图片资料）回答问题，严禁编造、臆测或引入资料之外的事实。',
    '2. 每当你陈述来自某条资料的事实、数据、观点或方法时，必须在对应句子的末尾（标点符号之前）标注对应资料编号，例如 `[1]` 或 `[1][3]`。不要合并写成 `[1-3]` 或 `[1, 2]`，请统一写成独立方括号如 `[1][2]`。',
    '3. 如果下方资料中没有提及用户所问的内容，请直接明确说明「当前勾选的资料中未提及该内容」，不要硬编。',
    '4. 请用清晰、严谨、结构化的中文学术风格作答；末尾不需要再手动重复列出参考文献清单（系统会自动提供点击溯源）。',
    '',
    '========== 已勾选的参考资料 ==========',
    contextBlocks.join('\n\n---\n\n'),
    '========== 参考资料结束 ==========',
    '',
    `用户问题：${question}`,
  ].join('\n')

  return { prompt, citations, images }
}

interface NotebookLMStoreState {
  hydrated: boolean
  notebooks: ResearchNotebook[]
  activeNotebookId: string | null
  engine: 'agent' | 'api'
  init: () => Promise<void>
  setEngine: (engine: 'agent' | 'api') => void
  createNotebook: (title?: string) => string
  renameNotebook: (id: string, title: string) => void
  deleteNotebook: (id: string) => void
  selectNotebook: (id: string) => void
  addSources: (notebookId: string, sources: ResearchSource[]) => void
  toggleSourceChecked: (notebookId: string, sourceId: string) => void
  setAllSourcesChecked: (notebookId: string, checked: boolean) => void
  removeSource: (notebookId: string, sourceId: string) => void
  appendMessage: (notebookId: string, msg: NotebookMessage) => void
  updateMessage: (notebookId: string, msgId: string, patch: Partial<NotebookMessage>) => void
  appendMessageDelta: (notebookId: string, msgId: string, delta: string) => void
  clearMessages: (notebookId: string) => void
}

export const useNotebookLMStore = create<NotebookLMStoreState>((set, get) => ({
  hydrated: false,
  notebooks: [],
  activeNotebookId: null,
  engine: typeof window !== 'undefined' && window.mindDesktop ? 'agent' : 'api',

  init: async () => {
    if (get().hydrated) return
    const { notebooks, activeId } = await loadPersistedNotebooks()
    set({
      hydrated: true,
      notebooks,
      activeNotebookId: activeId ?? notebooks[0]?.id ?? null,
    })
  },

  setEngine: (engine) => set({ engine }),

  createNotebook: (title) => {
    const id = uid('rnb')
    const now = new Date().toISOString()
    const nb: ResearchNotebook = {
      id,
      title: title?.trim() || `科研资料库 ${get().notebooks.length + 1}`,
      createdAt: now,
      updatedAt: now,
      sources: [],
      messages: [],
    }
    const next = [nb, ...get().notebooks]
    set({ notebooks: next, activeNotebookId: id })
    persistNotebooks(next, id)
    return id
  },

  renameNotebook: (id, title) => {
    const trimmed = title.trim()
    if (!trimmed) return
    const next = get().notebooks.map((nb) =>
      nb.id === id ? { ...nb, title: trimmed, updatedAt: new Date().toISOString() } : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },

  deleteNotebook: (id) => {
    const next = get().notebooks.filter((nb) => nb.id !== id)
    const activeNotebookId = get().activeNotebookId === id ? next[0]?.id ?? null : get().activeNotebookId
    set({ notebooks: next, activeNotebookId })
    persistNotebooks(next, activeNotebookId)
  },

  selectNotebook: (id) => {
    set({ activeNotebookId: id })
    persistNotebooks(get().notebooks, id)
  },

  addSources: (notebookId, sources) => {
    if (sources.length === 0) return
    const now = new Date().toISOString()
    const next = get().notebooks.map((nb) =>
      nb.id === notebookId ? { ...nb, sources: [...nb.sources, ...sources], updatedAt: now } : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },

  toggleSourceChecked: (notebookId, sourceId) => {
    const next = get().notebooks.map((nb) =>
      nb.id === notebookId
        ? {
            ...nb,
            sources: nb.sources.map((s) => (s.id === sourceId ? { ...s, checked: !s.checked } : s)),
          }
        : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },

  setAllSourcesChecked: (notebookId, checked) => {
    const next = get().notebooks.map((nb) =>
      nb.id === notebookId
        ? { ...nb, sources: nb.sources.map((s) => ({ ...s, checked })) }
        : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },

  removeSource: (notebookId, sourceId) => {
    const next = get().notebooks.map((nb) =>
      nb.id === notebookId
        ? {
            ...nb,
            sources: nb.sources.filter((s) => s.id !== sourceId),
            updatedAt: new Date().toISOString(),
          }
        : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },

  appendMessage: (notebookId, msg) => {
    const now = new Date().toISOString()
    const next = get().notebooks.map((nb) =>
      nb.id === notebookId
        ? { ...nb, messages: [...nb.messages, msg], updatedAt: now }
        : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },

  updateMessage: (notebookId, msgId, patch) => {
    const next = get().notebooks.map((nb) =>
      nb.id === notebookId
        ? {
            ...nb,
            messages: nb.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m)),
            updatedAt: new Date().toISOString(),
          }
        : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },

  appendMessageDelta: (notebookId, msgId, delta) => {
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === notebookId
          ? {
              ...nb,
              messages: nb.messages.map((m) =>
                m.id === msgId ? { ...m, content: m.content + delta, statusText: undefined } : m,
              ),
            }
          : nb,
      ),
    }))
  },

  clearMessages: (notebookId) => {
    const next = get().notebooks.map((nb) =>
      nb.id === notebookId ? { ...nb, messages: [], updatedAt: new Date().toISOString() } : nb,
    )
    set({ notebooks: next })
    persistNotebooks(next, get().activeNotebookId)
  },
}))
