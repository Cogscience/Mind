import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  ImagePlus,
  Italic,
  Strikethrough,
  Trash2,
  Underline,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  FONT_SIZES,
  HIGHLIGHT_COLORS,
  LINE_HEIGHTS,
  applyFontSize,
  applyInlineStyle,
  compressImage,
  countWords,
  sanitizeHtml,
} from '../../lib/richtext'
import { cn } from '../../lib/utils'
import { toast } from '../../store/ui'

interface Props {
  noteId: string
  initialHtml: string
  lineHeight: number
  /** 内容变化（已防抖）后回调，用于自动保存 */
  onSave: (noteId: string, html: string) => void
  onLineHeightChange: (value: number) => void
  onWordCountChange: (count: number) => void
}

/**
 * 自研富文本编辑器（contentEditable）：
 * 字号 / 文字色 / 高亮 / 加粗斜体下划线删除线 / 行距 / 对齐 / 图片（上传、拖入、粘贴，可拖角缩放）。
 * 编辑器是非受控的，内容通过防抖回传给上层保存，避免输入时被 React 重渲染打断光标。
 */
export function RichTextEditor({
  noteId,
  initialHtml,
  lineHeight,
  onSave,
  onLineHeightChange,
  onWordCountChange,
}: Props) {
  const editorRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<number | null>(null)
  const [formats, setFormats] = useState({ bold: false, italic: false, underline: false, strike: false })
  const [selectedImage, setSelectedImage] = useState<HTMLImageElement | null>(null)
  const [imageWidth, setImageWidth] = useState(0)
  const [handleRect, setHandleRect] = useState<{ left: number; top: number } | null>(null)
  const [textColor, setTextColor] = useState('#c25c60')
  const [highlight, setHighlight] = useState('#fff3bf')

  /* ----------------------------- 初始化 ----------------------------- */
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.innerHTML = initialHtml
    document.execCommand('styleWithCSS', false, 'true')
    document.execCommand('defaultParagraphSeparator', false, 'p')
    onWordCountChange(countWords(initialHtml))
    // 只在挂载时写入初始内容（切换笔记时上层会用 key 重新挂载）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const readHtml = () => {
    const editor = editorRef.current
    if (!editor) return ''
    editor.querySelectorAll('img[data-selected="true"]').forEach((img) => img.removeAttribute('data-selected'))
    return editor.innerHTML
  }

  const flush = useCallback(() => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    const html = readHtml()
    if (!html) return
    onSave(noteId, html)
    onWordCountChange(countWords(html))
  }, [noteId, onSave, onWordCountChange])

  // 切换笔记或卸载时，把还没落盘的内容写回去
  useEffect(() => {
    return () => {
      if (!saveTimer.current) return
      window.clearTimeout(saveTimer.current)
      const editor = editorRef.current
      if (!editor) return
      editor.querySelectorAll('img[data-selected="true"]').forEach((img) => img.removeAttribute('data-selected'))
      onSave(noteId, editor.innerHTML)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId])

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      const editor = editorRef.current
      if (!editor) return
      onSave(noteId, editor.innerHTML)
      onWordCountChange(countWords(editor.innerHTML))
    }, 600)
  }, [noteId, onSave, onWordCountChange])

  /* -------------------------- 选区状态与工具条 -------------------------- */
  const syncFormats = useCallback(() => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0) return
    if (!selection.anchorNode || !editor.contains(selection.anchorNode)) return
    setFormats({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      strike: document.queryCommandState('strikeThrough'),
    })
  }, [])

  useEffect(() => {
    document.addEventListener('selectionchange', syncFormats)
    return () => document.removeEventListener('selectionchange', syncFormats)
  }, [syncFormats])

  const exec = (command: string, value?: string) => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    if (command === 'fontSize' && value) {
      applyFontSize(editor, Number(value))
    } else {
      document.execCommand(command, false, value)
    }
    syncFormats()
    scheduleSave()
  }

  /** 文字颜色 / 背景高亮：优先自己包裹（execCommand 的 hiliteColor 不可靠），没选中文字时退回 execCommand */
  const applyColor = (property: 'color' | 'background-color', value: string) => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    const applied = applyInlineStyle(editor, { [property]: value })
    if (!applied) {
      document.execCommand(property === 'color' ? 'foreColor' : 'hiliteColor', false, value)
    }
    scheduleSave()
  }

  /* ------------------------------ 图片 ------------------------------ */
  const measureImage = useCallback(() => {
    const editor = editorRef.current
    if (!editor || !selectedImage || !editor.contains(selectedImage)) {
      setHandleRect(null)
      return
    }
    const rect = selectedImage.getBoundingClientRect()
    const base = editor.getBoundingClientRect()
    setHandleRect({ left: rect.right - base.left, top: rect.bottom - base.top })
    setImageWidth(Math.round(rect.width))
  }, [selectedImage])

  useLayoutEffect(() => {
    measureImage()
  }, [measureImage])

  useEffect(() => {
    const handler = () => measureImage()
    window.addEventListener('resize', handler)
    window.addEventListener('scroll', handler, true)
    return () => {
      window.removeEventListener('resize', handler)
      window.removeEventListener('scroll', handler, true)
    }
  }, [measureImage])

  const selectImage = (image: HTMLImageElement | null) => {
    const editor = editorRef.current
    editor?.querySelectorAll('img[data-selected="true"]').forEach((img) => img.removeAttribute('data-selected'))
    if (image) image.dataset.selected = 'true'
    setSelectedImage(image)
  }

  const insertImageAtCaret = (dataUrl: string, name: string, naturalWidth: number) => {
    const editor = editorRef.current
    if (!editor) return
    const editorWidth = editor.clientWidth || 720
    const width = Math.round(Math.min(naturalWidth || editorWidth, editorWidth * 0.82))

    const block = document.createElement('div')
    block.setAttribute('data-block', 'image')
    block.style.textAlign = 'left'
    block.style.margin = '10px 0'
    const image = document.createElement('img')
    image.src = dataUrl
    image.alt = name
    image.style.width = `${width}px`
    image.style.maxWidth = '100%'
    image.style.height = 'auto'
    image.style.borderRadius = '8px'
    block.appendChild(image)

    const after = document.createElement('p')
    after.appendChild(document.createElement('br'))

    const selection = window.getSelection()
    const hasCaret =
      Boolean(selection && selection.rangeCount > 0 && selection.anchorNode && editor.contains(selection.anchorNode))
    const range = hasCaret ? selection!.getRangeAt(0) : document.createRange()
    if (hasCaret) {
      // 只把光标折叠到选区末尾，不要 deleteContents：
      // 否则「先点中一张图片、再插入第二张」会把前一张图直接删掉
      range.collapse(false)
    } else {
      range.selectNodeContents(editor)
      range.collapse(false)
    }
    range.insertNode(after)
    range.insertNode(block)

    const caret = document.createRange()
    caret.setStart(after, 0)
    caret.collapse(true)
    selection?.removeAllRanges()
    selection?.addRange(caret)

    scheduleSave()
    window.setTimeout(() => measureImage(), 0)
  }

  const handleImageFiles = useCallback(
    async (files: File[]) => {
      const images = files.filter((file) => file.type.startsWith('image/'))
      if (images.length === 0) return
      editorRef.current?.focus()
      for (const file of images) {
        try {
          const result = await compressImage(file)
          if (result.bytes > 2.5 * 1024 * 1024) {
            toast('这张图压缩后仍然偏大（>2.5MB），可能影响本地保存', 'warning')
          }
          insertImageAtCaret(result.dataUrl, file.name || '图片', result.width)
        } catch {
          toast('图片处理失败，请换一张试试', 'danger')
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scheduleSave, measureImage],
  )

  const resizeImage = (nextWidth: number) => {
    const editor = editorRef.current
    if (!selectedImage || !editor) return
    const max = editor.clientWidth || 720
    const width = Math.max(60, Math.min(Math.round(nextWidth), Math.round(max)))
    selectedImage.style.width = `${width}px`
    selectedImage.style.maxWidth = '100%'
    selectedImage.style.height = 'auto'
    setImageWidth(width)
    measureImage()
    scheduleSave()
  }

  const alignImage = (align: 'left' | 'center' | 'right') => {
    const block = selectedImage?.parentElement
    if (!block) return
    block.style.textAlign = align
    measureImage()
    scheduleSave()
  }

  const removeImage = () => {
    const block = selectedImage?.parentElement
    if (block && block.getAttribute('data-block') === 'image') block.remove()
    else selectedImage?.remove()
    selectImage(null)
    scheduleSave()
  }

  /* ------------------------- 拖角改大小 ------------------------- */
  const dragState = useRef<{ startX: number; startWidth: number } | null>(null)

  const onHandlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!selectedImage) return
    event.preventDefault()
    dragState.current = { startX: event.clientX, startWidth: imageWidth }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onHandlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragState.current) return
    resizeImage(dragState.current.startWidth + (event.clientX - dragState.current.startX))
  }

  const onHandlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragState.current) return
    dragState.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
    flush()
  }

  /* ------------------------------ 渲染 ------------------------------ */
  const toolButton = (active: boolean) =>
    cn(
      'inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors',
      active
        ? 'border-navy-800 bg-navy-800 text-white dark:border-ink-600 dark:bg-ink-700'
        : 'border-navy-100 bg-white text-navy-600 hover:border-navy-300 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200',
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 格式工具栏 */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-navy-50 px-3 py-2 dark:border-ink-800">
        <select
          className="select h-8 w-[92px] py-0 text-[12px]"
          defaultValue=""
          title="字号"
          onMouseDown={(event) => event.preventDefault()}
          onChange={(event) => {
            const value = event.target.value
            event.target.value = ''
            if (value) exec('fontSize', value)
          }}
        >
          <option value="">字号</option>
          {FONT_SIZES.map((size) => (
            <option key={size} value={String(size)}>
              {size}px
            </option>
          ))}
        </select>

        <select
          className="select h-8 w-[104px] py-0 text-[12px]"
          value={String(lineHeight)}
          title="行间距"
          onChange={(event) => onLineHeightChange(Number(event.target.value))}
        >
          {LINE_HEIGHTS.map((value) => (
            <option key={value} value={String(value)}>
              行距 {value.toFixed(1)}
            </option>
          ))}
        </select>

        <span className="mx-1 h-6 w-px bg-navy-100 dark:bg-ink-800" />

        <button type="button" className={toolButton(formats.bold)} title="加粗" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('bold')}>
          <Bold size={15} />
        </button>
        <button type="button" className={toolButton(formats.italic)} title="斜体" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('italic')}>
          <Italic size={15} />
        </button>
        <button type="button" className={toolButton(formats.underline)} title="下划线" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('underline')}>
          <Underline size={15} />
        </button>
        <button type="button" className={toolButton(formats.strike)} title="删除线" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('strikeThrough')}>
          <Strikethrough size={15} />
        </button>

        <span className="mx-1 h-6 w-px bg-navy-100 dark:bg-ink-800" />

        <button type="button" className={toolButton(false)} title="左对齐" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyLeft')}>
          <AlignLeft size={15} />
        </button>
        <button type="button" className={toolButton(false)} title="居中" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyCenter')}>
          <AlignCenter size={15} />
        </button>
        <button type="button" className={toolButton(false)} title="右对齐" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyRight')}>
          <AlignRight size={15} />
        </button>
        <button type="button" className={toolButton(false)} title="两端对齐" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyFull')}>
          <AlignJustify size={15} />
        </button>

        <span className="mx-1 h-6 w-px bg-navy-100 dark:bg-ink-800" />

        {/* 文字颜色 */}
        <label
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-navy-100 px-2 text-[12px] text-navy-600 dark:border-ink-800 dark:text-ink-200"
          title="文字颜色"
        >
          <span className="font-semibold" style={{ color: textColor, borderBottom: `2px solid ${textColor}` }}>
            A
          </span>
          <input
            type="color"
            value={textColor}
            className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            onMouseDown={(e) => e.preventDefault()}
            onChange={(event) => {
              setTextColor(event.target.value)
              applyColor('color', event.target.value)
            }}
          />
        </label>

        {/* 高亮 */}
        <div className="flex h-8 items-center gap-1 rounded-lg border border-navy-100 px-1.5 dark:border-ink-800" title="背景高亮">
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              className="h-4 w-4 rounded-full border border-navy-200/70 transition-transform hover:scale-110 dark:border-ink-700"
              style={{ background: color }}
              title={`高亮 ${color}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setHighlight(color)
                applyColor('background-color', color)
              }}
            />
          ))}
          <input
            type="color"
            value={highlight}
            className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            onMouseDown={(e) => e.preventDefault()}
            onChange={(event) => {
              setHighlight(event.target.value)
              applyColor('background-color', event.target.value)
            }}
          />
        </div>

        <span className="mx-1 h-6 w-px bg-navy-100 dark:bg-ink-800" />

        <button type="button" className="btn btn-soft btn-sm" title="插入本地图片" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={14} />
          插入图片
        </button>
        <button
          type="button"
          className="btn btn-soft btn-sm"
          title="清除格式"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            exec('removeFormat')
            exec('justifyLeft')
          }}
        >
          <Eraser size={14} />
          清除格式
        </button>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])]
            event.target.value = ''
            void handleImageFiles(files)
          }}
        />
      </div>

      {/* 图片工具条：点中图片后出现 */}
      {selectedImage ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-navy-50 bg-accent-50/40 px-3 py-2 text-[12px] dark:border-ink-800 dark:bg-accent-900/20">
          <span className="font-semibold text-navy-700 dark:text-ink-100">图片</span>
          <label className="flex items-center gap-1.5 text-navy-600 dark:text-ink-200">
            宽度
            <input
              type="number"
              className="input h-7 w-[74px] px-2 py-0 text-[12px]"
              value={imageWidth}
              min={60}
              max={2000}
              onChange={(event) => resizeImage(Number(event.target.value))}
            />
            px
          </label>
          {[25, 50, 75, 100].map((percent) => (
            <button
              key={percent}
              type="button"
              className="btn btn-soft btn-xs"
              onClick={() => resizeImage(((editorRef.current?.clientWidth ?? 720) * percent) / 100)}
            >
              {percent}%
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-navy-200 dark:bg-ink-700" />
          <button type="button" className="btn btn-soft btn-xs" onClick={() => alignImage('left')}>
            左对齐
          </button>
          <button type="button" className="btn btn-soft btn-xs" onClick={() => alignImage('center')}>
            居中
          </button>
          <button type="button" className="btn btn-soft btn-xs" onClick={() => alignImage('right')}>
            右对齐
          </button>
          <button type="button" className="btn btn-danger btn-xs" onClick={removeImage}>
            <Trash2 size={12} />
            删除图片
          </button>
          <span className="text-[11px] text-navy-400">也可以拖右下角的小方块改大小</span>
        </div>
      ) : null}

      {/* 编辑区 */}
      <div className="relative min-h-[520px] flex-1 overflow-y-auto rounded-b-2xl dark:bg-[#1c1c1f]/80">
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          className="note-editor min-h-full w-full px-6 py-5 text-[15px] text-navy-800 outline-none dark:text-ink-100"
          style={{ lineHeight }}
          onInput={() => {
            scheduleSave()
            measureImage()
          }}
          onBlur={flush}
          onMouseUp={(event) => {
            // 优先看事件目标；拖选落在图片上时选区锚点可能在父容器，兜底再取一次选区
            const fromTarget = (event.target as HTMLElement | null)?.closest('img') as HTMLImageElement | null
            const selection = window.getSelection()
            const node = selection?.anchorNode
            const element =
              node && node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement | null)
            const fromSelection = element ? (element.closest('img') as HTMLImageElement | null) : null
            selectImage(fromTarget ?? fromSelection ?? null)
          }}
          onKeyUp={syncFormats}
          onDrop={(event) => {
            const files = [...(event.dataTransfer?.files ?? [])]
            if (files.some((file) => file.type.startsWith('image/'))) {
              event.preventDefault()
              void handleImageFiles(files)
            }
          }}
          onDragOver={(event) => {
            if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
          }}
          onPaste={(event) => {
            const files = [...(event.clipboardData?.files ?? [])]
            if (files.some((file) => file.type.startsWith('image/'))) {
              event.preventDefault()
              void handleImageFiles(files)
              return
            }
            const html = event.clipboardData?.getData('text/html')
            if (html) {
              event.preventDefault()
              document.execCommand('insertHTML', false, sanitizeHtml(html))
              scheduleSave()
            }
          }}
        />

        {/* 拖角缩放 */}
        {handleRect ? (
          <button
            type="button"
            aria-label="拖动调整图片大小"
            className="absolute z-10 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-2 border-white bg-accent-500 shadow"
            style={{ left: handleRect.left - 7, top: handleRect.top - 7 }}
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
          />
        ) : null}
      </div>
    </div>
  )
}

