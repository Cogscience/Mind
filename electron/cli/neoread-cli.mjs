#!/usr/bin/env node
/**
 * Mind NeoRead CLI
 * Safely queries local NeoRead SQLite library (read-only snapshot via node:sqlite):
 * documents, full-text passages, bilingual translations, notes, annotations, AI chat logs, and Zotero links.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next && !next.startsWith('--')) {
        flags[key] = next
        i++
      } else {
        flags[key] = true
      }
    } else {
      positional.push(a)
    }
  }
  return { command: positional[0] || 'help', args: positional.slice(1), flags }
}

function detectNeoReadLibraryDir(override) {
  if (override && fs.existsSync(path.join(override, 'neoread.sqlite'))) {
    return override
  }
  if (process.env.NEOREAD_LIBRARY_DIR && fs.existsSync(path.join(process.env.NEOREAD_LIBRARY_DIR, 'neoread.sqlite'))) {
    return process.env.NEOREAD_LIBRARY_DIR
  }
  const appData = process.env.APPDATA || ''
  const locFile = path.join(appData, 'NeoRead', 'library-location.json')
  if (fs.existsSync(locFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(locFile, 'utf8'))
      const dir = typeof parsed?.directory === 'string' ? parsed.directory.trim() : ''
      if (dir && fs.existsSync(path.join(dir, 'neoread.sqlite'))) {
        return dir
      }
    } catch {
      // ignore
    }
  }
  const fallback = path.join(appData, 'NeoRead', 'library')
  if (fs.existsSync(path.join(fallback, 'neoread.sqlite'))) {
    return fallback
  }
  return ''
}

function detectNeoReadExe() {
  const candidates = [
    process.env.NEOREAD_EXE_PATH || '',
    'E:\\software\\Neoread\\NeoRead.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'NeoRead', 'NeoRead.exe'),
    'C:\\Program Files\\NeoRead\\NeoRead.exe',
  ].filter(Boolean)
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return ''
}

function withNeoReadDb(libraryDir, fn) {
  const srcDb = path.join(libraryDir, 'neoread.sqlite')
  if (!fs.existsSync(srcDb)) {
    throw new Error(`找不到 NeoRead 数据库：${srcDb}`)
  }
  const tmpBase = path.join(os.tmpdir(), `mind-neoread-${process.pid}-${Date.now()}.sqlite`)
  fs.copyFileSync(srcDb, tmpBase)
  for (const ext of ['-wal', '-shm']) {
    const srcExt = srcDb + ext
    if (fs.existsSync(srcExt)) {
      try {
        fs.copyFileSync(srcExt, tmpBase + ext)
      } catch {
        // ignore
      }
    }
  }
  let db
  try {
    db = new DatabaseSync(tmpBase, { open: true, readOnly: true })
    return fn(db)
  } finally {
    try {
      db?.close()
    } catch {
      // ignore
    }
    for (const ext of ['', '-wal', '-shm']) {
      try {
        fs.rmSync(tmpBase + ext, { force: true })
      } catch {
        // ignore
      }
    }
  }
}

function decodeTextOrBlob(val) {
  if (val == null) return ''
  if (typeof val === 'string') return val
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    return Buffer.from(val).toString('utf8')
  }
  return String(val)
}

function parseJsonSafe(val, fallback) {
  const text = decodeTextOrBlob(val).trim()
  if (!text) return fallback
  try {
    return JSON.parse(text)
  } catch {
    return fallback
  }
}

function resolveDocFilePath(libraryDir, docId, type, category) {
  const ext = type === 'epub' ? '.epub' : '.pdf'
  const subdirs = category === 'book' ? ['books', 'papers'] : ['papers', 'books']
  for (const sub of subdirs) {
    const p = path.join(libraryDir, sub, `${docId}${ext}`)
    if (fs.existsSync(p)) return p
  }
  return ''
}

function formatDocRow(libraryDir, r) {
  const tags = parseJsonSafe(r.tags, [])
  const folders = parseJsonSafe(r.folders, [])
  const pct = typeof r.percentage === 'number' ? Math.round(r.percentage * 100) : 0
  return {
    id: r.id,
    type: r.type || 'pdf',
    category: r.category || 'paper',
    title: r.title || '(无标题)',
    author: r.author || '',
    readingStatus: r.reading_status || '',
    progressPercent: pct,
    favorite: Boolean(r.favorite),
    tags: Array.isArray(tags) ? tags : [],
    folders: Array.isArray(folders) ? folders : [],
    lastOpenedAt: r.last_opened_at || '',
    createdAt: r.created_at || '',
    filePath: resolveDocFilePath(libraryDir, r.id, r.type, r.category),
  }
}

function printHelp() {
  console.log(`Mind NeoRead CLI — 查询与联动本地 NeoRead 文献阅读库

用法：
  neoread-cli <command> [options]

命令：
  status                                   查看库路径、文献/段落/译文/笔记/对话统计
  list [--category paper|book] [--folder 名] [--tag 标签] [--status 状态] [--limit 20]
                                           列出 NeoRead 中的文献与阅读进度
  search <关键词> [--limit 15]             联合检索文献标题/作者/标签与正文全文段落
  get <docId>                              获取文献详情、PDF路径、关联Zotero、笔记、标注与对话概览
  passages <docId> [--query <关键词>] [--limit 30]
                                           读取或搜索该文献在 NeoRead 中已解析的正文段落
  translations <docId> [--limit 30]        读取该文献已生成的中文双语译文/公式/表格
  notes [--doc <docId>]                    查看文档笔记与高亮标注
  chats [--doc <docId>] [--limit 20]       查看你在 NeoRead 中的 AI 文献对话记录
  open [docId]                             启动 NeoRead（或直接打开指定文献的本地 PDF）

全局选项：
  --library-dir <路径>                     手动指定 NeoRead 库目录（默认自动检测）
  --json                                   以 JSON 格式输出结果`)
}

async function main() {
  const { command, args, flags } = parseArgs(process.argv.slice(2))
  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp()
    return
  }

  const libraryDir = detectNeoReadLibraryDir(typeof flags['library-dir'] === 'string' ? flags['library-dir'] : '')
  if (!libraryDir) {
    console.error('错误：未能自动定位 NeoRead 库目录（neoread.sqlite），请通过 --library-dir 指定。')
    process.exit(1)
  }

  const asJson = Boolean(flags.json)
  const limit = Math.max(1, Math.min(200, Number(flags.limit) || 20))

  if (command === 'status') {
    const stats = withNeoReadDb(libraryDir, (db) => {
      const docs = db.prepare(`SELECT COUNT(*) as c FROM documents WHERE deleted_at IS NULL OR deleted_at = ''`).get().c
      const passages = db.prepare(`SELECT COUNT(*) as c FROM document_passages_fts`).get().c
      const translations = db.prepare(`SELECT COUNT(*) as c FROM translations WHERE status = 'complete'`).get().c
      const notes = db.prepare(`SELECT COUNT(*) as c FROM document_notes`).get().c
      const annotations = db.prepare(`SELECT COUNT(*) as c FROM annotations`).get().c
      const chatSessions = db.prepare(`SELECT COUNT(*) as c FROM chat_sessions`).get().c
      const messages = db.prepare(`SELECT COUNT(*) as c FROM messages`).get().c
      const zoteroImports = db.prepare(`SELECT COUNT(*) as c FROM zotero_imports`).get().c
      return { docs, passages, translations, notes, annotations, chatSessions, messages, zoteroImports }
    })
    const out = { libraryDir, exePath: detectNeoReadExe(), ...stats }
    if (asJson) {
      console.log(JSON.stringify(out, null, 2))
    } else {
      console.log(`NeoRead 库目录: ${libraryDir}`)
      console.log(
        `统计: 文献 ${stats.docs} 篇 | 正文索引段落 ${stats.passages} 条 | 中文译文块 ${stats.translations} 条 | 笔记 ${stats.notes} | 标注 ${stats.annotations} | AI对话 ${stats.chatSessions} 个(${stats.messages}条消息) | Zotero关联 ${stats.zoteroImports} 篇`,
      )
    }
    return
  }

  if (command === 'list') {
    const catFilter = typeof flags.category === 'string' ? flags.category.trim().toLowerCase() : ''
    const folderFilter = typeof flags.folder === 'string' ? flags.folder.trim().toLowerCase() : ''
    const tagFilter = typeof flags.tag === 'string' ? flags.tag.trim().toLowerCase() : ''
    const statusFilter = typeof flags.status === 'string' ? flags.status.trim().toLowerCase() : ''

    const docs = withNeoReadDb(libraryDir, (db) => {
      const rows = db
        .prepare(
          `SELECT id, type, title, author, percentage, category, tags, folders, reading_status, favorite, last_opened_at, created_at
           FROM documents
           WHERE deleted_at IS NULL OR deleted_at = ''
           ORDER BY COALESCE(last_opened_at, created_at) DESC`,
        )
        .all()
      return rows
        .map((r) => formatDocRow(libraryDir, r))
        .filter((d) => {
          if (catFilter && d.category.toLowerCase() !== catFilter) return false
          if (statusFilter && d.readingStatus.toLowerCase() !== statusFilter) return false
          if (folderFilter && !d.folders.some((f) => String(f).toLowerCase().includes(folderFilter))) return false
          if (tagFilter && !d.tags.some((t) => String(t).toLowerCase().includes(tagFilter))) return false
          return true
        })
        .slice(0, limit)
    })

    if (asJson) {
      console.log(JSON.stringify(docs, null, 2))
    } else if (!docs.length) {
      console.log('未找到匹配的 NeoRead 文献。')
    } else {
      for (const d of docs) {
        console.log(`[${d.id}] ${d.title}`)
        console.log(
          `  作者: ${d.author || '未知'} | 进度: ${d.progressPercent}% (${d.readingStatus || '未标记'}) | 分类: ${d.category}`,
        )
        const extras = []
        if (d.folders.length) extras.push(`文件夹: ${d.folders.join(', ')}`)
        if (d.tags.length) extras.push(`标签: ${d.tags.join(', ')}`)
        if (extras.length) console.log(`  ${extras.join(' | ')}`)
        if (d.filePath) console.log(`  文件: ${d.filePath}`)
      }
    }
    return
  }

  if (command === 'search') {
    const query = args.join(' ').trim()
    if (!query) {
      console.error('请提供搜索关键词，例如：neoread-cli search bifurcation')
      process.exit(1)
    }
    const qLower = query.toLowerCase()
    const result = withNeoReadDb(libraryDir, (db) => {
      const allDocs = db
        .prepare(
          `SELECT id, type, title, author, percentage, category, tags, folders, reading_status, favorite, last_opened_at, created_at
           FROM documents WHERE deleted_at IS NULL OR deleted_at = ''`,
        )
        .all()
        .map((r) => formatDocRow(libraryDir, r))
      const byId = new Map(allDocs.map((d) => [d.id, d]))

      const metaMatches = allDocs.filter((d) =>
        `${d.title} ${d.author} ${d.tags.join(' ')} ${d.folders.join(' ')}`.toLowerCase().includes(qLower),
      )

      const passageRows = db
        .prepare(
          `SELECT document_id, block_id, content
           FROM document_passages_fts
           WHERE content LIKE ?
           LIMIT ?`,
        )
        .all(`%${query}%`, limit)
        .map((p) => ({
          documentId: p.document_id,
          title: byId.get(p.document_id)?.title || p.document_id,
          blockId: p.block_id,
          excerpt: String(p.content || '').slice(0, 320),
        }))

      return { metaMatches: metaMatches.slice(0, limit), passageMatches: passageRows }
    })

    if (asJson) {
      console.log(JSON.stringify(result, null, 2))
    } else {
      console.log(`=== 标题/标签命中 (${result.metaMatches.length}) ===`)
      for (const d of result.metaMatches) {
        console.log(`[${d.id}] ${d.title} (进度 ${d.progressPercent}%)`)
      }
      console.log(`\n=== 正文段落命中 (${result.passageMatches.length}) ===`)
      for (const p of result.passageMatches) {
        console.log(`[${p.documentId}] 《${p.title}》 (${p.blockId})`)
        console.log(`  ${p.excerpt}`)
      }
    }
    return
  }

  if (command === 'get') {
    const docId = args[0]
    if (!docId) {
      console.error('请提供文献 docId（可先运行 neoread-cli list 获取）')
      process.exit(1)
    }
    const detail = withNeoReadDb(libraryDir, (db) => {
      const row = db
        .prepare(
          `SELECT id, type, title, author, percentage, category, tags, folders, reading_status, favorite, last_opened_at, created_at, metadata
           FROM documents WHERE id = ? OR id LIKE ? LIMIT 1`,
        )
        .get(docId, `${docId}%`)
      if (!row) return null
      const doc = formatDocRow(libraryDir, row)
      const zImport = db.prepare(`SELECT source_id, body FROM zotero_imports WHERE document_id = ?`).get(row.id)
      const noteRow = db.prepare(`SELECT body, updated_at FROM document_notes WHERE document_id = ?`).get(row.id)
      const anns = db
        .prepare(`SELECT id, body FROM annotations WHERE document_id = ?`)
        .all(row.id)
        .map((a) => ({ id: a.id, data: parseJsonSafe(a.body, decodeTextOrBlob(a.body)) }))
      const chats = db
        .prepare(`SELECT id, title, provider, updated_at FROM chat_sessions WHERE document_id = ? ORDER BY updated_at DESC`)
        .all(row.id)
      const passageCount = db
        .prepare(`SELECT COUNT(*) as c FROM document_passages_fts WHERE document_id = ?`)
        .get(row.id).c
      const transCount = db
        .prepare(`SELECT COUNT(*) as c FROM translations WHERE document_id = ? AND status = 'complete'`)
        .get(row.id).c
      return {
        ...doc,
        metadata: parseJsonSafe(row.metadata, {}),
        zoteroSourceId: zImport?.source_id || '',
        note: noteRow ? decodeTextOrBlob(noteRow.body) : '',
        annotations: anns,
        chatSessions: chats,
        passageCount,
        translationCount: transCount,
      }
    })
    if (!detail) {
      console.error(`未找到 docId=${docId} 的文献`)
      process.exit(1)
    }
    if (asJson) {
      console.log(JSON.stringify(detail, null, 2))
    } else {
      console.log(`# ${detail.title}`)
      console.log(`ID: ${detail.id} | 分类: ${detail.category} | 进度: ${detail.progressPercent}% (${detail.readingStatus})`)
      console.log(`作者: ${detail.author || '未知'}`)
      if (detail.folders.length) console.log(`文件夹: ${detail.folders.join(', ')}`)
      if (detail.tags.length) console.log(`标签: ${detail.tags.join(', ')}`)
      if (detail.zoteroSourceId) console.log(`Zotero 关联: ${detail.zoteroSourceId}`)
      if (detail.filePath) console.log(`本地文件: ${detail.filePath}`)
      console.log(`正文索引段落: ${detail.passageCount} | 中文译文块: ${detail.translationCount} | AI会话: ${detail.chatSessions.length}`)
      if (detail.note) console.log(`\n## 笔记\n${detail.note}`)
      if (detail.annotations.length) {
        console.log(`\n## 标注 (${detail.annotations.length})`)
        for (const a of detail.annotations.slice(0, 20)) {
          console.log(`- ${typeof a.data === 'string' ? a.data : JSON.stringify(a.data).slice(0, 240)}`)
        }
      }
    }
    return
  }

  if (command === 'passages') {
    const docId = args[0]
    if (!docId) {
      console.error('请提供文献 docId')
      process.exit(1)
    }
    const q = typeof flags.query === 'string' ? flags.query.trim() : ''
    const rows = withNeoReadDb(libraryDir, (db) => {
      const target = db.prepare(`SELECT id, title FROM documents WHERE id = ? OR id LIKE ? LIMIT 1`).get(docId, `${docId}%`)
      const id = target?.id || docId
      const list = q
        ? db
            .prepare(`SELECT block_id, content FROM document_passages_fts WHERE document_id = ? AND content LIKE ? LIMIT ?`)
            .all(id, `%${q}%`, limit)
        : db.prepare(`SELECT block_id, content FROM document_passages_fts WHERE document_id = ? LIMIT ?`).all(id, limit)
      return { id, title: target?.title || id, passages: list }
    })
    if (asJson) {
      console.log(JSON.stringify(rows, null, 2))
    } else {
      console.log(`# ${rows.title}（共返回 ${rows.passages.length} 段）`)
      for (const p of rows.passages) console.log(`[${p.block_id}] ${p.content}`)
    }
    return
  }

  if (command === 'translations') {
    const docId = args[0]
    if (!docId) {
      console.error('请提供文献 docId')
      process.exit(1)
    }
    const rows = withNeoReadDb(libraryDir, (db) => {
      const target = db.prepare(`SELECT id, title FROM documents WHERE id = ? OR id LIKE ? LIMIT 1`).get(docId, `${docId}%`)
      const id = target?.id || docId
      const list = db
        .prepare(`SELECT block_id, body FROM translations WHERE document_id = ? AND status = 'complete' LIMIT ?`)
        .all(id, limit)
        .map((r) => {
          const parsed = parseJsonSafe(r.body, {})
          let text = ''
          if (Array.isArray(parsed.sentences) && parsed.sentences.length) {
            text = parsed.sentences.map((s) => s.translated || s.text || '').filter(Boolean).join('')
          } else if (parsed.formulaMarkdown) {
            text = parsed.formulaMarkdown
          } else if (parsed.tableMarkdown) {
            text = parsed.tableMarkdown
          } else if (parsed.translatedText) {
            text = parsed.translatedText
          }
          return { blockId: r.block_id, text: text.trim() }
        })
        .filter((x) => x.text)
      return { id, title: target?.title || id, translations: list }
    })
    if (asJson) {
      console.log(JSON.stringify(rows, null, 2))
    } else {
      console.log(`# ${rows.title} — 中文译文（返回 ${rows.translations.length} 块）`)
      for (const t of rows.translations) console.log(`[${t.blockId}] ${t.text}\n`)
    }
    return
  }

  if (command === 'notes') {
    const docFilter = typeof flags.doc === 'string' ? flags.doc.trim() : ''
    const data = withNeoReadDb(libraryDir, (db) => {
      const docs = new Map(
        db.prepare(`SELECT id, title FROM documents`).all().map((d) => [d.id, d.title]),
      )
      const notes = db
        .prepare(`SELECT document_id, body, updated_at FROM document_notes`)
        .all()
        .filter((n) => !docFilter || n.document_id.startsWith(docFilter))
        .map((n) => ({
          documentId: n.document_id,
          title: docs.get(n.document_id) || n.document_id,
          updatedAt: n.updated_at,
          content: decodeTextOrBlob(n.body),
        }))
      const annotations = db
        .prepare(`SELECT id, document_id, body FROM annotations`)
        .all()
        .filter((a) => !docFilter || a.document_id.startsWith(docFilter))
        .map((a) => ({
          id: a.id,
          documentId: a.document_id,
          title: docs.get(a.document_id) || a.document_id,
          data: parseJsonSafe(a.body, decodeTextOrBlob(a.body)),
        }))
      return { notes, annotations }
    })
    if (asJson) {
      console.log(JSON.stringify(data, null, 2))
    } else {
      if (!data.notes.length && !data.annotations.length) {
        console.log('NeoRead 中暂无文档笔记或标注。')
        return
      }
      for (const n of data.notes) {
        console.log(`[笔记] 《${n.title}》 (${n.documentId})\n${n.content}\n---`)
      }
      for (const a of data.annotations) {
        console.log(`[标注] 《${a.title}》: ${typeof a.data === 'string' ? a.data : JSON.stringify(a.data).slice(0, 300)}`)
      }
    }
    return
  }

  if (command === 'chats') {
    const docFilter = typeof flags.doc === 'string' ? flags.doc.trim() : ''
    const data = withNeoReadDb(libraryDir, (db) => {
      const docs = new Map(
        db.prepare(`SELECT id, title FROM documents`).all().map((d) => [d.id, d.title]),
      )
      const rows = db
        .prepare(`SELECT id, document_id, created_at, body FROM messages ORDER BY created_at DESC`)
        .all()
      const out = []
      for (const r of rows) {
        if (docFilter && !r.document_id.startsWith(docFilter)) continue
        const parsed = parseJsonSafe(r.body, {})
        const content = typeof parsed.content === 'string' ? parsed.content : ''
        if (!content) continue
        out.push({
          id: r.id,
          documentId: r.document_id,
          title: docs.get(r.document_id) || r.document_id,
          role: parsed.role || 'unknown',
          createdAt: r.created_at,
          content,
        })
        if (out.length >= limit) break
      }
      return out.reverse()
    })
    if (asJson) {
      console.log(JSON.stringify(data, null, 2))
    } else if (!data.length) {
      console.log('未找到 NeoRead AI 对话记录。')
    } else {
      for (const m of data) {
        console.log(`[${m.role}] 《${m.title}》 (${m.createdAt})`)
        console.log(m.content.slice(0, 800))
        console.log('---')
      }
    }
    return
  }

  if (command === 'open') {
    const docId = args[0]
    if (docId) {
      const filePath = withNeoReadDb(libraryDir, (db) => {
        const row = db
          .prepare(`SELECT id, type, category FROM documents WHERE id = ? OR id LIKE ? LIMIT 1`)
          .get(docId, `${docId}%`)
        return row ? resolveDocFilePath(libraryDir, row.id, row.type, row.category) : ''
      })
      if (filePath && fs.existsSync(filePath)) {
        spawn('cmd', ['/c', 'start', '', filePath], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
        console.log(`已打开文献文件：${filePath}`)
        return
      }
    }
    const exe = detectNeoReadExe()
    if (!exe) {
      console.error('未检测到 NeoRead.exe，请手动启动 NeoRead。')
      process.exit(1)
    }
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref()
    console.log(`已启动 NeoRead：${exe}`)
    return
  }

  console.error(`未知命令：${command}`)
  printHelp()
  process.exit(1)
}

main().catch((err) => {
  console.error(`NeoRead CLI 执行失败：${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
