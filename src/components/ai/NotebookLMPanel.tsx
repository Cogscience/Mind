import {
  BookMarked,
  BookOpen,
  Bot,
  Check,
  CheckSquare,
  ClipboardPaste,
  Copy,
  FileCode2,
  FilePlus2,
  FileText,
  Globe,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Send,
  Settings2,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getAPIVendorMeta,
  getActiveAPIProfile,
  getActiveAgentProfile,
  getAgentVendorMeta,
  streamAPIChat,
  streamAgentChat,
  useAIStore,
  type AIProvider,
} from '../../lib/ai'
import { serializeCanvasDocument } from '../../lib/canvasNote'
import { isDesktopHost } from '../../lib/desktopBridge'
import {
  buildGroundedContext,
  mindCanvasNoteToSource,
  splitTextToSourcePages,
  stripCitationTags,
  useNotebookLMStore,
  type CitationRef,
  type NotebookMessage,
  type ResearchSource,
} from '../../lib/notebookLM'
import { cn, uid } from '../../lib/utils'
import { toast } from '../../store/ui'
import { useWorkspaceStore } from '../../store/workspace'
import { Modal } from '../ui/Modal'

const NOTEBOOK_QUICK_PROMPTS = [
  {
    title: '核心观点与方法综述',
    desc: '梳理所有勾选资料的核心发现与实验方法',
    prompt: '请综合当前勾选的全部资料，提炼每份文献/笔记的核心研究问题、实验方法与主要发现，按条理分点呈现。',
  },
  {
    title: '跨文献异同对比',
    desc: '横向比较不同文献的结论与分歧点',
    prompt: '请对比当前勾选资料中的方法设计、核心指标与结论异同，指出一致的共识和存在分歧的地方。',
  },
  {
    title: '研究局限与空白',
    desc: '提炼现有研究的不足与可切入的创新点',
    prompt: '基于当前勾选的资料，总结这些研究各自的方法局限、未解决的问题，以及值得进一步探索的方向。',
  },
  {
    title: '提取关键参数与数据',
    desc: '汇总样本量、被试特征、统计指标与关键数值',
    prompt: '请从当前勾选的资料中提取关键实验参数（如被试/样本量、采集设备/参数、分析指标与核心统计结果）。',
  },
]

function parseInlineWithCitations(
  text: string,
  citations: CitationRef[] | undefined,
  activeCiteNum: number | null,
  onSelectCitation: (num: number) => void,
): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  // 匹配：行内代码、加粗、Markdown 链接、或独立引用标签 [1] / [1, 2]
  const regex =
    /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\)|\[(?:\d+(?:\s*[,，、]\s*\d+)*)\](?!\s*\())/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={match.index}
          className="rounded px-1.5 py-0.5 font-mono text-[12px]"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={match.index} className="font-bold text-navy-900 dark:text-ink-50">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (/^\[[^\]]+\]\(https?:\/\/[^)]+\)$/.test(token)) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/)
      if (m) {
        parts.push(
          <a
            key={match.index}
            href={m[2]}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:opacity-80"
            style={{ color: 'var(--accent-strong)' }}
          >
            {m[1]}
          </a>,
        )
      }
    } else if (/^\[\d/.test(token)) {
      // 引用角标：select-none 保证鼠标划词复制绝对不带上引用编号
      const nums = token
        .slice(1, -1)
        .split(/[,，、]/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
      nums.forEach((num, idx) => {
        const ref = citations?.find((c) => c.num === num)
        const isSelected = activeCiteNum === num
        parts.push(
          <button
            key={`${match!.index}-${idx}`}
            type="button"
            contentEditable={false}
            onClick={() => onSelectCitation(num)}
            title={ref ? `查看来源：${ref.sourceName}（第 ${ref.page} 页）` : `引用 [${num}]`}
            style={
              isSelected
                ? { backgroundColor: 'var(--accent-fill)', color: '#fff', borderColor: 'var(--accent-strong)' }
                : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)', borderColor: 'var(--accent-strong)' }
            }
            className="mx-0.5 inline-flex h-[17px] min-w-[17px] select-none items-center justify-center rounded-full border px-1 align-super font-mono text-[10px] font-bold leading-none transition-transform hover:scale-110"
          >
            {num}
          </button>,
        )
      })
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }
  return parts
}

function GroundedMarkdown({
  content,
  citations,
  activeCiteNum,
  onSelectCitation,
}: {
  content: string
  citations?: CitationRef[]
  activeCiteNum: number | null
  onSelectCitation: (num: number) => void
}) {
  const blocks = useMemo(() => {
    const result: Array<{ type: 'code'; lang: string; text: string } | { type: 'text'; text: string }> = []
    const fenceRegex = /```([\w-]*)\r?\n([\s\S]*?)```/g
    let last = 0
    let m: RegExpExecArray | null
    while ((m = fenceRegex.exec(content)) !== null) {
      if (m.index > last) result.push({ type: 'text', text: content.slice(last, m.index) })
      result.push({ type: 'code', lang: m[1] || 'text', text: m[2].replace(/\n$/, '') })
      last = m.index + m[0].length
    }
    if (last < content.length) result.push({ type: 'text', text: content.slice(last) })
    return result
  }, [content])

  // 划词 Ctrl+C 复制拦截器：自动彻底剔除所有引用角标，粘贴 100% 干净
  const handleCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed) return
    const raw = sel.toString()
    if (!raw) return
    const cleaned = stripCitationTags(raw)
    e.preventDefault()
    e.clipboardData.setData('text/plain', cleaned)
  }

  return (
    <div
      onCopy={handleCopy}
      className="space-y-2 text-[13.5px] leading-relaxed text-navy-800 dark:text-ink-100"
    >
      {blocks.map((block, bi) => {
        if (block.type === 'code') {
          return (
            <pre
              key={bi}
              className="overflow-x-auto rounded-xl border border-navy-200/80 bg-navy-900/95 p-3 font-mono text-[12px] leading-relaxed text-ink-100 dark:border-ink-700/80 dark:bg-black/45"
            >
              <code>{block.text}</code>
            </pre>
          )
        }
        const lines = block.text.split(/\r?\n/)
        return (
          <div key={bi} className="space-y-1.5">
            {lines.map((line, li) => {
              const trimmed = line.trim()
              if (!trimmed) return <div key={li} className="h-1" />
              if (/^###\s+/.test(trimmed)) {
                return (
                  <h4 key={li} className="pt-1 text-[14px] font-bold text-navy-900 dark:text-ink-50">
                    {parseInlineWithCitations(trimmed.replace(/^###\s+/, ''), citations, activeCiteNum, onSelectCitation)}
                  </h4>
                )
              }
              if (/^##\s+/.test(trimmed)) {
                return (
                  <h3 key={li} className="pt-1.5 text-[15px] font-bold text-navy-900 dark:text-ink-50">
                    {parseInlineWithCitations(trimmed.replace(/^##\s+/, ''), citations, activeCiteNum, onSelectCitation)}
                  </h3>
                )
              }
              if (/^#\s+/.test(trimmed)) {
                return (
                  <h2 key={li} className="pt-1.5 text-[16px] font-bold text-navy-900 dark:text-ink-50">
                    {parseInlineWithCitations(trimmed.replace(/^#\s+/, ''), citations, activeCiteNum, onSelectCitation)}
                  </h2>
                )
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: 'var(--accent-strong)' }}
                    />
                    <div className="min-w-0 flex-1">
                      {parseInlineWithCitations(trimmed.replace(/^[-*]\s+/, ''), citations, activeCiteNum, onSelectCitation)}
                    </div>
                  </div>
                )
              }
              const ordered = trimmed.match(/^(\d+)\.\s+(.*)$/)
              if (ordered) {
                return (
                  <div key={li} className="flex items-start gap-2 pl-1">
                    <span className="font-mono text-[12px] font-semibold" style={{ color: 'var(--accent-strong)' }}>
                      {ordered[1]}.
                    </span>
                    <div className="min-w-0 flex-1">
                      {parseInlineWithCitations(ordered[2], citations, activeCiteNum, onSelectCitation)}
                    </div>
                  </div>
                )
              }
              if (/^>\s+/.test(trimmed)) {
                return (
                  <blockquote
                    key={li}
                    className="border-l-2 pl-3 text-navy-600 dark:text-ink-300"
                    style={{ borderColor: 'var(--accent-strong)' }}
                  >
                    {parseInlineWithCitations(trimmed.replace(/^>\s+/, ''), citations, activeCiteNum, onSelectCitation)}
                  </blockquote>
                )
              }
              return (
                <p key={li}>
                  {parseInlineWithCitations(line, citations, activeCiteNum, onSelectCitation)}
                </p>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

interface NotebookLMPanelProps {
  onSwitchMainTab: (tab: AIProvider | 'notebook') => void
  onOpenConfig: () => void
}

export function NotebookLMPanel({ onSwitchMainTab, onOpenConfig }: NotebookLMPanelProps) {
  const aiConfig = useAIStore((s) => s.config)
  const canvasFolders = useWorkspaceStore((s) => s.notebooks)
  const canvasNotes = useWorkspaceStore((s) => s.notes)
  const createCanvasFolder = useWorkspaceStore((s) => s.createNotebook)
  const createCanvasNote = useWorkspaceStore((s) => s.createNote)

  const hydrated = useNotebookLMStore((s) => s.hydrated)
  const notebooks = useNotebookLMStore((s) => s.notebooks)
  const activeNotebookId = useNotebookLMStore((s) => s.activeNotebookId)
  const engine = useNotebookLMStore((s) => s.engine)
  const init = useNotebookLMStore((s) => s.init)
  const setEngine = useNotebookLMStore((s) => s.setEngine)
  const createNotebook = useNotebookLMStore((s) => s.createNotebook)
  const renameNotebook = useNotebookLMStore((s) => s.renameNotebook)
  const deleteNotebook = useNotebookLMStore((s) => s.deleteNotebook)
  const selectNotebook = useNotebookLMStore((s) => s.selectNotebook)
  const addSources = useNotebookLMStore((s) => s.addSources)
  const toggleSourceChecked = useNotebookLMStore((s) => s.toggleSourceChecked)
  const setAllSourcesChecked = useNotebookLMStore((s) => s.setAllSourcesChecked)
  const removeSource = useNotebookLMStore((s) => s.removeSource)
  const appendMessage = useNotebookLMStore((s) => s.appendMessage)
  const updateMessage = useNotebookLMStore((s) => s.updateMessage)
  const appendMessageDelta = useNotebookLMStore((s) => s.appendMessageDelta)
  const clearMessages = useNotebookLMStore((s) => s.clearMessages)

  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [importing, setImporting] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [activeCiteByMsg, setActiveCiteByMsg] = useState<Record<string, number | null>>({})

  // 弹窗状态
  const [showPasteModal, setShowPasteModal] = useState(false)
  const [pasteTitle, setPasteTitle] = useState('')
  const [pasteBody, setPasteBody] = useState('')
  const [showUrlModal, setShowUrlModal] = useState(false)
  const [urlInput, setUrlInput] = useState('')
  const [dragOverLeft, setDragOverLeft] = useState(false)
  const [showCanvasPicker, setShowCanvasPicker] = useState(false)
  const [pickedCanvasIds, setPickedCanvasIds] = useState<string[]>([])
  const [previewSource, setPreviewSource] = useState<ResearchSource | null>(null)
  const dragDepthRef = useRef(0)

  const abortRef = useRef<(() => void) | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const webFileInputRef = useRef<HTMLInputElement>(null)

  const desktop = isDesktopHost()

  useEffect(() => {
    void init()
  }, [init])

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === activeNotebookId) ?? notebooks[0] ?? null,
    [notebooks, activeNotebookId],
  )

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeNotebook?.messages.length, streaming])

  const checkedSources = useMemo(
    () => (activeNotebook?.sources ?? []).filter((s) => s.checked),
    [activeNotebook],
  )

  const activeAgentMeta = getAgentVendorMeta(aiConfig.agentVendor)
  const activeAgentProfile = getActiveAgentProfile(aiConfig)
  const activeApiMeta = getAPIVendorMeta(aiConfig.apiVendor)
  const activeApiProfile = getActiveAPIProfile(aiConfig)

  const ensureNotebook = (): string => {
    if (activeNotebook) return activeNotebook.id
    return createNotebook('科研资料库 1')
  }

  const handleImportFiles = async () => {
    const nbId = ensureNotebook()
    if (desktop && window.mindDesktop?.notebook?.pickAndParseFiles) {
      setImporting(true)
      try {
        const res = await window.mindDesktop.notebook.pickAndParseFiles('F:\\Obsidian\\liushuo')
        if (res.canceled) return
        if (!res.ok) {
          toast(res.error || '导入文件失败', 'danger')
          return
        }
        const added: ResearchSource[] = []
        let failed = 0
        for (const f of res.files) {
          if (f.error || f.pages.length === 0) {
            failed += 1
            continue
          }
          added.push({
            id: uid('src'),
            name: f.name,
            kind: f.kind,
            filePath: f.path,
            imageDataUrl: f.imageDataUrl,
            checked: true,
            addedAt: new Date().toISOString(),
            charCount: f.totalChars,
            pages: f.pages,
          })
        }
        if (added.length > 0) {
          addSources(nbId, added)
          toast(`已解析并加入 ${added.length} 份资料${failed > 0 ? `（${failed} 份无文本或失败）` : ''}`, 'success')
        } else if (failed > 0) {
          toast('所选文件未能提取出有效文本（如扫描版纯图 PDF）', 'warning')
        }
      } finally {
        setImporting(false)
      }
      return
    }
    webFileInputRef.current?.click()
  }

  const handleWebFileImport = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const nbId = ensureNotebook()
    const added: ResearchSource[] = []
    for (const f of Array.from(files)) {
      try {
        const lower = f.name.toLowerCase()
        if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result || ''))
            reader.onerror = () => reject(new Error('读取图片失败'))
            reader.readAsDataURL(f)
          })
          added.push({
            id: uid('src'),
            name: f.name,
            kind: 'image',
            imageDataUrl: dataUrl,
            checked: true,
            addedAt: new Date().toISOString(),
            charCount: f.name.length,
            pages: [{ page: 1, text: `[图片资料：${f.name}]` }],
          })
          continue
        }
        const text = await f.text()
        const pages = splitTextToSourcePages(text, 2000)
        if (pages.length === 0) continue
        added.push({
          id: uid('src'),
          name: f.name,
          kind: lower.endsWith('.canvas') ? 'canvas' : lower.endsWith('.md') ? 'md' : 'txt',
          checked: true,
          addedAt: new Date().toISOString(),
          charCount: pages.reduce((s, p) => s + p.text.length, 0),
          pages,
        })
      } catch {
        // ignore single file read error
      }
    }
    if (added.length > 0) {
      addSources(nbId, added)
      toast(`已加入 ${added.length} 份文本资料`, 'success')
    }
  }

  const handleImportUrls = async (rawUrls: string[]) => {
    const urls = [...new Set(rawUrls.map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u)))]
    if (urls.length === 0) return
    if (!desktop || !window.mindDesktop?.notebook?.fetchUrl) {
      toast('网页直接抓取需要在桌面端 Mind 中使用（网页端受浏览器跨域限制，请复制正文后用「粘贴文本」导入）', 'warning')
      return
    }
    const nbId = ensureNotebook()
    setImporting(true)
    try {
      const added: ResearchSource[] = []
      const errors: string[] = []
      for (const u of urls) {
        const res = await window.mindDesktop.notebook.fetchUrl(u)
        if (res.ok && res.file && (res.file.pages.length > 0 || res.file.imageDataUrl)) {
          added.push({
            id: uid('src'),
            name: res.file.name,
            kind: res.file.kind,
            filePath: res.file.path,
            imageDataUrl: res.file.imageDataUrl,
            checked: true,
            addedAt: new Date().toISOString(),
            charCount: res.file.totalChars,
            pages: res.file.pages,
          })
        } else {
          errors.push(res.error || '抓取失败')
        }
      }
      if (added.length > 0) {
        addSources(nbId, added)
        toast(`已抓取并加入 ${added.length} 个网页资料`, 'success')
      } else if (errors.length > 0) {
        toast(errors[0], 'warning')
      }
    } finally {
      setImporting(false)
    }
  }

  const handleDropToSidebar = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    setDragOverLeft(false)

    // 1. 检查是否拖入了本地文件
    const droppedFiles = Array.from(e.dataTransfer.files || [])
    if (droppedFiles.length > 0) {
      const nbId = ensureNotebook()
      if (desktop && window.mindDesktop?.notebook) {
        const nbBridge = window.mindDesktop.notebook
        const paths = droppedFiles
          .map((f) => nbBridge.getPathForFile(f))
          .filter((p) => Boolean(p))
        if (paths.length > 0) {
          setImporting(true)
          try {
            const res = await nbBridge.parseFilePaths(paths)
            if (!res.ok) {
              toast(res.error || '拖入文件解析失败', 'danger')
              return
            }
            const added: ResearchSource[] = []
            let failed = 0
            for (const f of res.files) {
              if (f.error || (f.pages.length === 0 && !f.imageDataUrl)) {
                failed += 1
                continue
              }
              added.push({
                id: uid('src'),
                name: f.name,
                kind: f.kind,
                filePath: f.path,
                imageDataUrl: f.imageDataUrl,
                checked: true,
                addedAt: new Date().toISOString(),
                charCount: f.totalChars,
                pages: f.pages,
              })
            }
            if (added.length > 0) {
              addSources(nbId, added)
              toast(`已拖入并解析 ${added.length} 份资料${failed > 0 ? `（${failed} 份无文本或不支持）` : ''}`, 'success')
            } else {
              toast('拖入的文件未能提取出有效文本', 'warning')
            }
          } finally {
            setImporting(false)
          }
          return
        }
      }
      // 网页端降级：直接按文本读取
      await handleWebFileImport(e.dataTransfer.files)
      return
    }

    // 2. 检查是否从浏览器拖入了网址 / 网页链接
    const uriList = e.dataTransfer.getData('text/uri-list') || ''
    const plainText = e.dataTransfer.getData('text/plain') || ''
    const htmlData = e.dataTransfer.getData('text/html') || ''

    const candidateUrls: string[] = []
    for (const line of uriList.split(/\r?\n/)) {
      const t = line.trim()
      if (t && !t.startsWith('#') && /^https?:\/\//i.test(t)) candidateUrls.push(t)
    }
    if (candidateUrls.length === 0) {
      const plainMatches = plainText.match(/https?:\/\/[^\s"'<>]+/gi) ?? []
      candidateUrls.push(...plainMatches)
    }
    if (candidateUrls.length === 0 && htmlData) {
      const hrefMatch = htmlData.match(/href=["'](https?:\/\/[^"']+)["']/i)
      if (hrefMatch?.[1]) candidateUrls.push(hrefMatch[1])
    }

    if (candidateUrls.length > 0) {
      await handleImportUrls(candidateUrls)
      return
    }

    // 3. 若拖入的是纯文本段落，直接作为文本资料加入
    if (plainText.trim().length >= 10) {
      const nbId = ensureNotebook()
      const pages = splitTextToSourcePages(plainText.trim(), 2000)
      addSources(nbId, [
        {
          id: uid('src'),
          name: plainText.trim().slice(0, 24).replace(/\s+/g, ' '),
          kind: 'paste',
          checked: true,
          addedAt: new Date().toISOString(),
          charCount: plainText.trim().length,
          pages,
        },
      ])
      toast('已将拖入的文本加入资料库', 'success')
    }
  }

  const handleAddPastedSource = () => {
    const body = pasteBody.trim()
    if (!body) {
      toast('请先粘贴资料内容', 'warning')
      return
    }
    const nbId = ensureNotebook()
    const pages = splitTextToSourcePages(body, 2000)
    addSources(nbId, [
      {
        id: uid('src'),
        name: pasteTitle.trim() || `粘贴资料 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`,
        kind: 'paste',
        checked: true,
        addedAt: new Date().toISOString(),
        charCount: body.length,
        pages,
      },
    ])
    setPasteTitle('')
    setPasteBody('')
    setShowPasteModal(false)
    toast('已加入资料库', 'success')
  }

  const handleConfirmCanvasImport = () => {
    if (pickedCanvasIds.length === 0) {
      setShowCanvasPicker(false)
      return
    }
    const nbId = ensureNotebook()
    const folderMap = new Map(canvasFolders.map((f) => [f.id, f.name]))
    const added: ResearchSource[] = []
    for (const cid of pickedCanvasIds) {
      const note = canvasNotes.find((n) => n.id === cid)
      if (!note) continue
      const src = mindCanvasNoteToSource(note, folderMap.get(note.notebookId))
      if (src.pages.length > 0) added.push(src)
    }
    if (added.length > 0) {
      addSources(nbId, added)
      toast(`已从 Mind 画布导入 ${added.length} 份资料`, 'success')
    } else {
      toast('所选画布中没有可提取的文字内容', 'warning')
    }
    setPickedCanvasIds([])
    setShowCanvasPicker(false)
  }

  const handleStop = () => {
    abortRef.current?.()
    abortRef.current = null
    setStreaming(false)
  }

  const handleAsk = async (overrideText?: string) => {
    const question = (overrideText ?? input).trim()
    if (!question || streaming) return

    const nbId = ensureNotebook()
    const nb = useNotebookLMStore.getState().notebooks.find((n) => n.id === nbId)
    const activeSources = (nb?.sources ?? []).filter((s) => s.checked && (s.pages.length > 0 || Boolean(s.imageDataUrl)))
    if (activeSources.length === 0) {
      toast('请先在左侧导入并勾选至少 1 份参考资料', 'warning')
      return
    }

    if (engine === 'agent' && !desktop) {
      toast('网页/手机端无法调用本地 Agent，请切换到「AI对话 API」引擎', 'warning')
      return
    }
    if (engine === 'api' && !activeApiProfile.apiKey.trim()) {
      toast(`请先点击右上角「配置」填写 ${activeApiMeta.label} 的 API Key`, 'warning')
      onOpenConfig()
      return
    }

    if (!overrideText) setInput('')

    const { prompt: groundedPrompt, citations, images } = buildGroundedContext(activeSources, question)
    if (engine === 'api' && images.length > 0 && aiConfig.apiVendor === 'deepseek') {
      toast('DeepSeek API 暂不支持直接看图，建议切到「用 Antigravity」或 Gemini / ChatGPT API', 'warning')
    }

    const userMsg: NotebookMessage = {
      id: uid('nbm'),
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    }
    const assistantMsgId = uid('nbm')
    const assistantMsg: NotebookMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      citations,
      createdAt: new Date().toISOString(),
      engine,
      model: engine === 'agent' ? activeAgentProfile.model || activeAgentMeta.shortLabel : activeApiProfile.model,
      statusText: engine === 'agent' ? `正在基于 ${activeSources.length} 份资料检索推理…` : `正在连接 ${activeApiMeta.shortLabel}…`,
    }

    appendMessage(nbId, userMsg)
    appendMessage(nbId, assistantMsg)
    setStreaming(true)

    const finalize = (error?: string) => {
      abortRef.current = null
      setStreaming(false)
      updateMessage(nbId, assistantMsgId, {
        statusText: undefined,
        ...(error ? { error } : {}),
      })
    }

    if (engine === 'agent') {
      const handle = await streamAgentChat(
        { ...aiConfig, includeMindContext: false, systemPrompt: '' },
        groundedPrompt,
        undefined,
        {
          onStatus: (st) => updateMessage(nbId, assistantMsgId, { statusText: st }),
          onDelta: (delta) => appendMessageDelta(nbId, assistantMsgId, delta),
          onError: (err) => finalize(err),
          onDone: () => finalize(),
        },
      )
      if (handle) {
        abortRef.current = handle.abort
      } else {
        finalize('无法启动本地 Agent')
      }
      return
    }

    // API 引擎（Gemini / DeepSeek / ChatGPT / 自定义）
    const controller = new AbortController()
    abortRef.current = () => controller.abort()
    await streamAPIChat(
      { ...aiConfig, includeMindContext: false, systemPrompt: '' },
      [],
      groundedPrompt,
      {
        onStatus: (st) => updateMessage(nbId, assistantMsgId, { statusText: st }),
        onDelta: (delta) => appendMessageDelta(nbId, assistantMsgId, delta),
        onError: (err) => finalize(err),
        onDone: () => finalize(),
      },
      controller.signal,
      images,
    )
  }

  const handleSaveToCanvas = (msg: NotebookMessage) => {
    const cleanText = stripCitationTags(msg.content)
    if (!cleanText) return
    let targetFolder = canvasFolders[0]
    if (!targetFolder) {
      const newFolderId = createCanvasFolder('资料库摘录')
      targetFolder = { id: newFolderId, name: '资料库摘录', createdAt: '', updatedAt: '' }
    }
    const title = `${activeNotebook?.title || '资料库'} · 问答摘录`
    const lines = cleanText.split(/\r?\n/).length
    const serialized = serializeCanvasDocument({
      version: 1,
      viewport: { x: 0, y: 0, zoom: 1 },
      blocks: [
        {
          id: uid('blk'),
          type: 'text',
          x: 140,
          y: 100,
          width: 620,
          height: Math.min(760, Math.max(240, lines * 26 + 80)),
          zIndex: 1,
          text: cleanText,
          html: cleanText
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\r?\n/g, '<br>'),
          fontSize: 15,
          lineHeight: 1.6,
          tint: 'transparent',
        },
      ],
      connections: [],
    })
    createCanvasNote(targetFolder.id, title, serialized)
    toast(`已以无引用标签纯净版存入画布「${targetFolder.name}」`, 'success')
  }

  const allChecked =
    Boolean(activeNotebook && activeNotebook.sources.length > 0) &&
    activeNotebook!.sources.every((s) => s.checked)

  return (
    <>
      <input
        ref={webFileInputRef}
        type="file"
        multiple
        accept=".md,.txt,.canvas,.json,.csv,image/*"
        className="hidden"
        onChange={(e) => {
          void handleWebFileImport(e.target.files)
          e.target.value = ''
        }}
      />

      <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col gap-3 lg:h-[calc(100vh-2.6rem)] lg:flex-row">
        {/* 左侧：资料库管理 + 参考来源清单（支持直接拖入本地文件或浏览器网址） */}
        <aside
          onDragEnter={(e) => {
            e.preventDefault()
            dragDepthRef.current += 1
            setDragOverLeft(true)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
            if (!dragOverLeft) setDragOverLeft(true)
          }}
          onDragLeave={(e) => {
            e.preventDefault()
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
            if (dragDepthRef.current === 0) setDragOverLeft(false)
          }}
          onDrop={(e) => void handleDropToSidebar(e)}
          className={cn(
            'card relative flex shrink-0 flex-col p-3 transition-all lg:w-[276px]',
            dragOverLeft && 'ring-2 ring-accent-400',
          )}
        >
          {dragOverLeft ? (
            <div
              style={{
                borderColor: 'var(--accent-strong)',
                backgroundColor: 'var(--accent-soft)',
              }}
              className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 text-center backdrop-blur-md"
            >
              <Upload size={26} style={{ color: 'var(--accent-strong)' }} />
              <p className="mt-2 text-[13px] font-bold text-navy-900 dark:text-ink-50">
                松开即可导入
              </p>
              <p className="mt-1 text-[11px] text-navy-600 dark:text-ink-300">
                支持 PDF / Word / 图片 / MD / TXT / 画布
                <br />
                或直接拖入浏览器网址链接
              </p>
            </div>
          ) : null}
          {/* 资料库切换栏 */}
          <div className="flex items-center gap-1.5">
            {renamingId && activeNotebook && renamingId === activeNotebook.id ? (
              <div className="flex min-w-0 flex-1 items-center gap-1">
                <input
                  autoFocus
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      renameNotebook(renamingId, renameDraft)
                      setRenamingId(null)
                    }
                    if (e.key === 'Escape') setRenamingId(null)
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-accent-400 bg-white px-2 py-1 text-[12.5px] font-semibold text-navy-900 outline-none dark:bg-ink-900 dark:text-ink-50"
                />
                <button
                  type="button"
                  onClick={() => {
                    renameNotebook(renamingId, renameDraft)
                    setRenamingId(null)
                  }}
                  className="rounded-lg p-1 text-emerald-500 hover:bg-emerald-500/10"
                >
                  <Check size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingId(null)}
                  className="rounded-lg p-1 text-navy-400 hover:bg-white/10"
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <>
                <select
                  value={activeNotebook?.id ?? ''}
                  onChange={(e) => selectNotebook(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-navy-200/80 bg-white/80 px-2.5 py-1.5 text-[12.5px] font-semibold text-navy-800 outline-none dark:border-ink-700 dark:bg-ink-900/70 dark:text-ink-100"
                >
                  {notebooks.length === 0 ? (
                    <option value="">暂无资料库</option>
                  ) : (
                    notebooks.map((nb) => (
                      <option key={nb.id} value={nb.id}>
                        {nb.title}（{nb.sources.length}）
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  title="新建资料库"
                  onClick={() => {
                    const id = createNotebook(`科研资料库 ${notebooks.length + 1}`)
                    setRenamingId(id)
                    setRenameDraft(`科研资料库 ${notebooks.length + 1}`)
                  }}
                  className="btn btn-primary btn-sm shrink-0 px-2"
                >
                  <Plus size={14} />
                </button>
                {activeNotebook ? (
                  <>
                    <button
                      type="button"
                      title="重命名资料库"
                      onClick={() => {
                        setRenamingId(activeNotebook.id)
                        setRenameDraft(activeNotebook.title)
                      }}
                      className="rounded-lg p-1.5 text-navy-400 hover:bg-navy-100/70 hover:text-navy-700 dark:hover:bg-white/10 dark:hover:text-ink-100"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="删除资料库"
                      onClick={() => {
                        deleteNotebook(activeNotebook.id)
                        toast('资料库已删除', 'warning')
                      }}
                      className="rounded-lg p-1.5 text-navy-400 hover:bg-danger-50 hover:text-danger-500 dark:hover:bg-danger-900/30"
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                ) : null}
              </>
            )}
          </div>

          {/* 导入资料快捷按钮组 */}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleImportFiles()}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-navy-200/80 bg-white/70 px-2 py-2 text-[11.5px] font-medium text-navy-700 transition-colors hover:border-accent-400 hover:text-navy-900 dark:border-ink-700/80 dark:bg-ink-900/50 dark:text-ink-200 dark:hover:border-accent-400"
            >
              {importing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              <span>{importing ? '解析中' : '导入文件'}</span>
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => setShowUrlModal(true)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-navy-200/80 bg-white/70 px-2 py-2 text-[11.5px] font-medium text-navy-700 transition-colors hover:border-accent-400 hover:text-navy-900 dark:border-ink-700/80 dark:bg-ink-900/50 dark:text-ink-200 dark:hover:border-accent-400"
            >
              <Globe size={13} />
              <span>导入网页</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPickedCanvasIds([])
                setShowCanvasPicker(true)
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-navy-200/80 bg-white/70 px-2 py-2 text-[11.5px] font-medium text-navy-700 transition-colors hover:border-accent-400 hover:text-navy-900 dark:border-ink-700/80 dark:bg-ink-900/50 dark:text-ink-200 dark:hover:border-accent-400"
            >
              <Layers size={13} />
              <span>引入画布</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPasteModal(true)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-navy-200/80 bg-white/70 px-2 py-2 text-[11.5px] font-medium text-navy-700 transition-colors hover:border-accent-400 hover:text-navy-900 dark:border-ink-700/80 dark:bg-ink-900/50 dark:text-ink-200 dark:hover:border-accent-400"
            >
              <ClipboardPaste size={13} />
              <span>粘贴文本</span>
            </button>
          </div>

          {/* 来源列表头 */}
          <div className="mt-3 flex items-center justify-between border-b border-navy-100 pb-1.5 text-[11px] text-navy-500 dark:border-ink-800 dark:text-ink-400">
            <span>
              参考来源（已选 {checkedSources.length}/{activeNotebook?.sources.length ?? 0}）
            </span>
            {activeNotebook && activeNotebook.sources.length > 0 ? (
              <button
                type="button"
                onClick={() => setAllSourcesChecked(activeNotebook.id, !allChecked)}
                className="font-medium hover:underline"
                style={{ color: 'var(--accent-strong)' }}
              >
                {allChecked ? '全不选' : '全选'}
              </button>
            ) : null}
          </div>

          {/* 来源列表 */}
          <div className="mt-2 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            {!hydrated ? (
              <div className="flex items-center justify-center py-8 text-[12px] text-navy-400">
                <Loader2 size={15} className="mr-1.5 animate-spin" />
                加载资料库…
              </div>
            ) : !activeNotebook || activeNotebook.sources.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-3 py-8 text-center text-[12px] text-navy-400 dark:text-ink-500">
                <BookOpen size={22} className="mb-2 opacity-50" />
                <p>还没有参考资料</p>
                <p className="mt-1 text-[11px] opacity-80">可直接把本地文件或浏览器网址拖到这里，支持 PDF、Word、网页、Markdown 与画布</p>
              </div>
            ) : (
              activeNotebook.sources.map((src) => (
                <div
                  key={src.id}
                  className={cn(
                    'group flex items-start gap-2 rounded-xl border px-2.5 py-2 text-[12px] transition-colors',
                    src.checked
                      ? 'border-navy-200/80 bg-white/75 dark:border-ink-700/80 dark:bg-white/[0.04]'
                      : 'border-transparent bg-transparent opacity-60 hover:bg-navy-50/60 dark:hover:bg-white/[0.03]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleSourceChecked(activeNotebook.id, src.id)}
                    className="mt-0.5 shrink-0"
                    style={src.checked ? { color: 'var(--accent-strong)' } : undefined}
                    title={src.checked ? '取消引用该资料' : '勾选引用该资料'}
                  >
                    {src.checked ? <CheckSquare size={14} /> : <Square size={14} className="text-navy-400" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSource(src)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    title="点击预览资料内容"
                  >
                    {src.kind === 'image' && src.imageDataUrl ? (
                      <img
                        src={src.imageDataUrl}
                        alt={src.name}
                        className="h-8 w-8 shrink-0 rounded-lg border border-white/15 object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-navy-800 dark:text-ink-100">{src.name}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-navy-400 dark:text-ink-400">
                        <span className="uppercase">{src.kind === 'image' ? 'IMG' : src.kind}</span>
                        {src.kind === 'image' ? (
                          <span>· 图片资料</span>
                        ) : (
                          <>
                            <span>·</span>
                            <span>{src.pages.length} 页</span>
                            <span>·</span>
                            <span>{src.charCount > 1000 ? `${(src.charCount / 1000).toFixed(1)}k 字` : `${src.charCount} 字`}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    title="移除该资料"
                    onClick={() => removeSource(activeNotebook.id, src.id)}
                    className="shrink-0 rounded p-1 text-navy-400 opacity-0 transition-opacity hover:bg-danger-50 hover:text-danger-500 group-hover:opacity-100 dark:hover:bg-danger-900/30"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* 右侧：有据问答主区 */}
        <section className="card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* 顶部标签与引擎控制栏 */}
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-4 py-2.5 dark:border-ink-800">
            <div className="flex flex-wrap items-center gap-2">
              {/* 主模式切换胶囊：Agent / AI对话 / 资料库 */}
              <div className="inline-flex rounded-xl border border-navy-100 bg-navy-50/70 p-0.5 dark:border-ink-800 dark:bg-ink-900/60">
                <button
                  type="button"
                  onClick={() => onSwitchMainTab('agent')}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold text-navy-500 transition-all hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100"
                >
                  <Terminal size={13} />
                  Agent
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchMainTab('api')}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold text-navy-500 transition-all hover:text-navy-800 dark:text-ink-400 dark:hover:text-ink-100"
                >
                  <Sparkles size={13} />
                  AI对话
                </button>
                <button
                  type="button"
                  style={{ backgroundColor: 'var(--accent-fill)', color: '#fff' }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold shadow-sm transition-all"
                >
                  <BookMarked size={13} />
                  资料库
                </button>
              </div>

              {/* 资料库推理引擎切换（Agent / AI对话 API） */}
              <div className="inline-flex items-center rounded-xl border border-navy-200/70 bg-white/60 p-0.5 text-[11.5px] dark:border-ink-700/80 dark:bg-ink-900/50">
                <button
                  type="button"
                  onClick={() => setEngine('agent')}
                  className={cn(
                    'rounded-lg px-2 py-0.5 font-medium transition-colors',
                    engine === 'agent'
                      ? 'bg-navy-900 text-white dark:bg-white/15 dark:text-ink-50'
                      : 'text-navy-500 hover:text-navy-800 dark:text-ink-400',
                  )}
                >
                  用 {activeAgentMeta.shortLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setEngine('api')}
                  className={cn(
                    'rounded-lg px-2 py-0.5 font-medium transition-colors',
                    engine === 'api'
                      ? 'bg-navy-900 text-white dark:bg-white/15 dark:text-ink-50'
                      : 'text-navy-500 hover:text-navy-800 dark:text-ink-400',
                  )}
                >
                  用 {activeApiMeta.shortLabel} API
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {activeNotebook && activeNotebook.messages.length > 0 ? (
                <button
                  type="button"
                  onClick={() => clearMessages(activeNotebook.id)}
                  className="btn btn-sm border-navy-200/80 bg-white/60 text-navy-600 hover:text-danger-500 dark:border-ink-700 dark:bg-ink-900/50 dark:text-ink-300"
                >
                  <Trash2 size={13} />
                  清空对话
                </button>
              ) : null}
              <button
                type="button"
                onClick={onOpenConfig}
                className="btn btn-sm border-navy-200/80 bg-white/60 text-navy-700 hover:border-accent-400 dark:border-ink-700 dark:bg-ink-900/50 dark:text-ink-200"
              >
                <Settings2 size={13} />
                配置
              </button>
            </div>
          </header>

          {/* 消息区 */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {!activeNotebook || activeNotebook.messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-6 text-center">
                <div
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
                  className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
                >
                  <BookMarked size={24} />
                </div>
                <h2 className="text-[18px] font-bold text-navy-900 dark:text-ink-50">
                  科研资料库 · 严格有据问答
                </h2>
                <p className="mt-1.5 max-w-lg text-[12.5px] leading-relaxed text-navy-500 dark:text-ink-400">
                  只基于左侧已勾选的文献、笔记与画布作答，每条结论附可点击溯源角标；
                  <strong className="text-navy-700 dark:text-ink-200">无论划词复制还是点“纯净复制”，都会自动剔除所有引用标签</strong>，粘贴到论文里干干净净。
                </p>

                <div className="mt-5 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {NOTEBOOK_QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp.title}
                      type="button"
                      onClick={() => void handleAsk(qp.prompt)}
                      className="rounded-2xl border border-navy-200/80 bg-white/70 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-accent-400/80 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-accent-400/70"
                    >
                      <p className="text-[13px] font-bold text-navy-900 dark:text-ink-50">{qp.title}</p>
                      <p className="mt-1 text-[11.5px] text-navy-400 dark:text-ink-400">{qp.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-4">
                {activeNotebook.messages.map((msg) => {
                  const isUser = msg.role === 'user'
                  const selectedCiteNum = activeCiteByMsg[msg.id] ?? null
                  const selectedCite =
                    selectedCiteNum !== null ? msg.citations?.find((c) => c.num === selectedCiteNum) ?? null : null

                  return (
                    <div key={msg.id} className={cn('flex gap-3', isUser ? 'justify-end' : 'justify-start')}>
                      {!isUser ? (
                        <div
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }}
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                        >
                          <Bot size={16} />
                        </div>
                      ) : null}

                      <div
                        className={cn(
                          'max-w-[88%] rounded-2xl px-4 py-3',
                          isUser
                            ? 'text-white shadow-sm'
                            : 'border border-navy-100 bg-white/80 dark:border-white/10 dark:bg-white/[0.04]',
                        )}
                        style={isUser ? { backgroundColor: 'var(--accent-fill)' } : undefined}
                      >
                        {isUser ? (
                          <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{msg.content}</p>
                        ) : (
                          <>
                            {msg.statusText && !msg.content ? (
                              <div className="flex items-center gap-2 text-[12.5px] text-navy-500 dark:text-ink-400">
                                <Loader2 size={14} className="animate-spin" />
                                <span>{msg.statusText}</span>
                              </div>
                            ) : (
                              <GroundedMarkdown
                                content={msg.content}
                                citations={msg.citations}
                                activeCiteNum={selectedCiteNum}
                                onSelectCitation={(num) =>
                                  setActiveCiteByMsg((prev) => ({
                                    ...prev,
                                    [msg.id]: prev[msg.id] === num ? null : num,
                                  }))
                                }
                              />
                            )}

                            {msg.error ? (
                              <p className="mt-2 rounded-lg bg-danger-50 px-2.5 py-1.5 text-[12px] text-danger-600 dark:bg-danger-900/30 dark:text-danger-300">
                                {msg.error}
                              </p>
                            ) : null}

                            {/* 点击引用角标后展开的原文溯源卡片 */}
                            {selectedCite ? (
                              <div
                                className="mt-3 rounded-xl border p-3 text-[12px]"
                                style={{
                                  borderColor: 'var(--accent-strong)',
                                  backgroundColor: 'var(--accent-soft)',
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-navy-900 dark:text-ink-50">
                                    [{selectedCite.num}] {selectedCite.sourceName} · 第 {selectedCite.page} 页
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveCiteByMsg((prev) => ({ ...prev, [msg.id]: null }))}
                                    className="rounded p-0.5 text-navy-500 hover:bg-black/10 dark:text-ink-300"
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                                {selectedCite.imageDataUrl ? (
                                  <img
                                    src={selectedCite.imageDataUrl}
                                    alt={selectedCite.sourceName}
                                    className="mt-2 max-h-64 rounded-lg border border-white/15 object-contain"
                                  />
                                ) : (
                                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-navy-700 dark:text-ink-200">
                                    {selectedCite.excerpt}
                                    {selectedCite.excerpt.length >= 600 ? '…' : ''}
                                  </p>
                                )}
                              </div>
                            ) : null}

                            {/* 底部工具栏：纯净复制（默认无引用标签）+ 带引用复制 + 存为画布 */}
                            {msg.content && !msg.statusText ? (
                              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-navy-100/80 pt-2 text-[11px] dark:border-white/10">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(stripCitationTags(msg.content))
                                    setCopiedId(`${msg.id}-clean`)
                                    window.setTimeout(() => setCopiedId(null), 1600)
                                    toast('已复制纯净正文（无引用标签）', 'success')
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-navy-600 transition-colors hover:bg-navy-100/80 dark:text-ink-200 dark:hover:bg-white/10"
                                >
                                  {copiedId === `${msg.id}-clean` ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                                  {copiedId === `${msg.id}-clean` ? '已复制纯净版' : '纯净复制（无标签）'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(msg.content)
                                    setCopiedId(`${msg.id}-raw`)
                                    window.setTimeout(() => setCopiedId(null), 1600)
                                    toast('已复制带引用编号正文', 'info')
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-navy-400 transition-colors hover:bg-navy-100/80 hover:text-navy-700 dark:text-ink-400 dark:hover:bg-white/10 dark:hover:text-ink-200"
                                >
                                  {copiedId === `${msg.id}-raw` ? <Check size={12} className="text-emerald-500" /> : <FileCode2 size={12} />}
                                  带引用复制
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveToCanvas(msg)}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-navy-400 transition-colors hover:bg-navy-100/80 hover:text-navy-700 dark:text-ink-400 dark:hover:bg-white/10 dark:hover:text-ink-200"
                                >
                                  <FilePlus2 size={12} />
                                  存为画布
                                </button>
                                {msg.model ? (
                                  <span className="ml-auto text-[10.5px] text-navy-400 dark:text-ink-500">
                                    {msg.engine === 'agent' ? 'Agent' : 'API'} · {msg.model}
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>

                      {isUser ? (
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-navy-100 text-navy-600 dark:bg-white/10 dark:text-ink-200">
                          <User size={16} />
                        </div>
                      ) : null}
                    </div>
                  )
                })}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* 底部流光输入框 */}
          <div className="border-t border-navy-100 px-4 py-3 dark:border-ink-800">
            <div className="ai-flow-input-wrap mx-auto max-w-3xl rounded-2xl p-[1.5px]">
              <div className="flex items-end gap-2 rounded-[14.5px] bg-white px-3 py-2 dark:bg-ink-950/90">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void handleAsk()
                    }
                  }}
                  placeholder={
                    checkedSources.length > 0
                      ? `基于已勾选的 ${checkedSources.length} 份资料提问（回答带溯源角标，复制自动去标签）…`
                      : '请先在左侧导入并勾选至少 1 份参考资料…'
                  }
                  className="max-h-36 min-h-[44px] flex-1 resize-none bg-transparent text-[13.5px] text-navy-900 outline-none placeholder:text-navy-400 dark:text-ink-100 dark:placeholder:text-ink-500"
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger-500 text-white shadow-sm hover:bg-danger-600"
                    title="停止生成"
                  >
                    <Square size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!input.trim() || checkedSources.length === 0}
                    onClick={() => void handleAsk()}
                    style={{ backgroundColor: 'var(--accent-fill)' }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm transition-opacity disabled:opacity-40"
                    title="发送问题"
                  >
                    <Send size={15} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 弹窗 0：输入网页 URL 导入 */}
      <Modal
        open={showUrlModal}
        title="导入网页或在线 PDF"
        onClose={() => setShowUrlModal(false)}
        width="max-w-lg"
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-navy-600 dark:text-ink-300">
              网页链接（支持一行一个，也支持直接从浏览器拖网址到左侧资料框）
            </label>
            <textarea
              rows={4}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://arxiv.org/abs/..."
              className="w-full rounded-xl border border-navy-200 bg-white p-3 text-[13px] text-navy-900 outline-none focus:border-accent-400 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowUrlModal(false)} className="btn btn-sm">
              取消
            </button>
            <button
              type="button"
              disabled={importing || !urlInput.trim()}
              onClick={() => {
                const urls = urlInput.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
                setShowUrlModal(false)
                setUrlInput('')
                void handleImportUrls(urls)
              }}
              className="btn btn-primary btn-sm disabled:opacity-40"
            >
              抓取并导入
            </button>
          </div>
        </div>
      </Modal>

      {/* 弹窗 1：粘贴文本作为参考资料 */}
      <Modal
        open={showPasteModal}
        title="粘贴文本加入资料库"
        onClose={() => setShowPasteModal(false)}
        width="max-w-xl"
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-navy-600 dark:text-ink-300">资料标题</label>
            <input
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="例如：柳昀哲 2024 Cell 认知地图摘要"
              className="w-full rounded-xl border border-navy-200 bg-white px-3 py-2 text-[13px] text-navy-900 outline-none focus:border-accent-400 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-navy-600 dark:text-ink-300">正文内容</label>
            <textarea
              rows={9}
              value={pasteBody}
              onChange={(e) => setPasteBody(e.target.value)}
              placeholder="粘贴论文全文、段落、实验记录或网页文字…"
              className="w-full rounded-xl border border-navy-200 bg-white p-3 text-[13px] text-navy-900 outline-none focus:border-accent-400 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowPasteModal(false)} className="btn btn-sm">
              取消
            </button>
            <button type="button" onClick={handleAddPastedSource} className="btn btn-primary btn-sm">
              加入资料库
            </button>
          </div>
        </div>
      </Modal>

      {/* 弹窗 2：从 Mind 画布引入资料 */}
      <Modal
        open={showCanvasPicker}
        title="从 Mind 画布引入资料"
        onClose={() => setShowCanvasPicker(false)}
        width="max-w-lg"
      >
        <div className="space-y-3">
          {canvasNotes.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-navy-400">当前还没有 Mind 画布</p>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {canvasNotes.map((n) => {
                const folder = canvasFolders.find((f) => f.id === n.notebookId)
                const selected = pickedCanvasIds.includes(n.id)
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() =>
                      setPickedCanvasIds((prev) =>
                        prev.includes(n.id) ? prev.filter((x) => x !== n.id) : [...prev, n.id],
                      )
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-[13px] transition-colors',
                      selected
                        ? 'border-accent-400 bg-accent-500/10 text-navy-900 dark:text-ink-50'
                        : 'border-navy-200/70 hover:bg-navy-50/70 dark:border-ink-700 dark:hover:bg-white/5',
                    )}
                  >
                    {selected ? (
                      <CheckSquare size={15} style={{ color: 'var(--accent-strong)' }} />
                    ) : (
                      <Square size={15} className="text-navy-400" />
                    )}
                    <FileText size={14} className="shrink-0 text-navy-400" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{n.title || '未命名画布'}</p>
                      <p className="text-[11px] text-navy-400">{folder?.name || '未分类'}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowCanvasPicker(false)} className="btn btn-sm">
              取消
            </button>
            <button
              type="button"
              disabled={pickedCanvasIds.length === 0}
              onClick={handleConfirmCanvasImport}
              className="btn btn-primary btn-sm disabled:opacity-40"
            >
              导入已选（{pickedCanvasIds.length}）
            </button>
          </div>
        </div>
      </Modal>

      {/* 弹窗 3：资料原文预览 */}
      <Modal
        open={Boolean(previewSource)}
        title={
          previewSource
            ? previewSource.kind === 'image'
              ? `${previewSource.name}（图片资料）`
              : `${previewSource.name}（共 ${previewSource.pages.length} 页）`
            : ''
        }
        onClose={() => setPreviewSource(null)}
        width="max-w-2xl"
      >
        {previewSource ? (
          previewSource.kind === 'image' && previewSource.imageDataUrl ? (
            <div className="flex flex-col items-center gap-2">
              <img
                src={previewSource.imageDataUrl}
                alt={previewSource.name}
                className="max-h-[65vh] rounded-xl border border-white/15 object-contain"
              />
              {previewSource.filePath ? (
                <p className="break-all text-[11px] text-navy-400 dark:text-ink-400">{previewSource.filePath}</p>
              ) : null}
            </div>
          ) : (
            <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1 text-[12.5px] leading-relaxed text-navy-700 dark:text-ink-200">
              {previewSource.pages.map((p) => (
                <div key={p.page} className="rounded-xl border border-navy-200/70 p-3 dark:border-ink-700/80">
                  <div className="mb-1.5 text-[11px] font-bold" style={{ color: 'var(--accent-strong)' }}>
                    第 {p.page} 页
                  </div>
                  <p className="whitespace-pre-wrap">{p.text}</p>
                </div>
              ))}
            </div>
          )
        ) : null}
      </Modal>
    </>
  )
}
