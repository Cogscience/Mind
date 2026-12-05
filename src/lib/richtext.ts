/**
 * 富文本笔记的浏览器侧工具：
 * - 图片压缩（笔记里的图片以 data URL 内嵌，必须控制体积，否则会撑爆 localStorage）
 * - 简单的 HTML 清洗（粘贴外部内容时去掉脚本与事件属性）
 * - 字数统计、字号/行距等编辑命令的实现细节
 */

export const FONT_SIZES = [12, 14, 16, 18, 24, 32] as const
export const LINE_HEIGHTS = [1, 1.5, 2, 2.5] as const
export const HIGHLIGHT_COLORS = ['#fff3bf', '#d3f9d8', '#d0ebff', '#ffd8a8', '#ffdeeb', '#e5dbff'] as const
export const TEXT_COLORS = ['#12203a', '#c25c60', '#d0a72f', '#2f9e8f', '#7c5cff', '#2f9ee0'] as const

export interface CompressedImage {
  dataUrl: string
  width: number
  height: number
  bytes: number
}

/**
 * 把图片缩到最长边 maxSize 以内并压缩，返回 data URL。
 * PNG 截图（文字多）保留 PNG，照片类转 JPEG，兼顾清晰度与体积。
 */
export async function compressImage(file: File, maxSize = 1600, quality = 0.86): Promise<CompressedImage> {
  const bitmap = await loadBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前浏览器不支持 canvas，无法处理图片')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap as CanvasImageSource, 0, 0, width, height)
  if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close()

  const keepPng = file.type === 'image/png' && file.size < 600 * 1024
  const dataUrl = keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality)
  return { dataUrl, width, height, bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75) }
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // 某些格式 createImageBitmap 不支持，退回 <img>
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('图片解码失败'))
      image.src = url
    })
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 轻量清洗：去掉脚本、样式表、事件属性与 javascript: 链接 */
export function sanitizeHtml(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = html
  template.content.querySelectorAll('script, style, iframe, object, embed, link, meta').forEach((node) => node.remove())
  template.content.querySelectorAll('*').forEach((element) => {
    ;[...element.attributes].forEach((attribute) => {
      const name = attribute.name.toLowerCase()
      const value = attribute.value.toLowerCase()
      if (name.startsWith('on')) element.removeAttribute(attribute.name)
      if ((name === 'href' || name === 'src') && value.startsWith('javascript:')) element.removeAttribute(attribute.name)
    })
  })
  return template.innerHTML
}

/** 中英混排的字数统计：CJK 按字算，西文按词算 */
export function countWords(html: string): number {
  const text = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .trim()
  if (!text) return 0
  const cjk = (text.match(/[\u4e00-\u9fa5\u3040-\u30ff]/g) ?? []).length
  const words = text
    .replace(/[\u4e00-\u9fa5\u3040-\u30ff]/g, ' ')
    .split(/\s+/)
    .filter((word) => /[a-z0-9]/i.test(word)).length
  return cjk + words
}

/**
 * 给选区套用内联样式（文字颜色、背景高亮都用它）。
 * 之所以不用 execCommand('hiliteColor')：它在部分 Chromium 版本里静默失败；
 * 这里按文本节点逐段包裹，跨段落选区也不会把 <p> 塞进 <span>。
 */
export function applyInlineStyle(editor: HTMLElement, style: Record<string, string>): boolean {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return false
  const range = selection.getRangeAt(0)
  if (range.collapsed || !editor.contains(range.commonAncestorContainer)) return false

  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  })
  const texts: Text[] = []
  let current = walker.nextNode()
  while (current) {
    texts.push(current as Text)
    current = walker.nextNode()
  }
  if (texts.length === 0) return false

  const created: HTMLElement[] = []
  texts.forEach((text) => {
    const start = text === range.startContainer ? range.startOffset : 0
    const end = text === range.endContainer ? range.endOffset : text.length
    if (start >= end) return
    const piece = start === 0 && end === text.length ? text : text.splitText(start)
    if (end - start < piece.length) piece.splitText(end - start)
    const span = document.createElement('span')
    Object.entries(style).forEach(([key, value]) => span.style.setProperty(key, value))
    piece.replaceWith(span)
    span.appendChild(piece)
    created.push(span)
  })

  if (created.length === 0) return false
  const next = document.createRange()
  next.setStartBefore(created[0])
  next.setEndAfter(created[created.length - 1])
  selection.removeAllRanges()
  selection.addRange(next)
  return true
}

/**
 * execCommand('fontSize') 只接受 1-7 的旧式值，
 * 这里先统一打上 size=7，再把它换成像素单位的 span。
 */
export function applyFontSize(root: HTMLElement, px: number) {
  // 关掉 styleWithCSS，确保 execCommand 产出 <font size="7">（而不是无法解析的 CSS 字号），
  // 这样下面才能稳定地把它替换成像素值
  document.execCommand('styleWithCSS', false, 'false')
  document.execCommand('fontSize', false, '7')
  document.execCommand('styleWithCSS', false, 'true')
  root.querySelectorAll('font[size="7"]').forEach((font) => {
    const span = document.createElement('span')
    span.style.fontSize = `${px}px`
    while (font.firstChild) span.appendChild(font.firstChild)
    font.replaceWith(span)
  })
}

/** 当前选区内图片的宽度（px），用于图片工具条回显 */
export function imageWidthPx(image: HTMLImageElement): number {
  const rect = image.getBoundingClientRect()
  return Math.round(rect.width)
}

export function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}
