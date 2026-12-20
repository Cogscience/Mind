#!/usr/bin/env node
/**
 * Mind Zotero CLI
 * Safely queries local Zotero SQLite library (read-only snapshot via node:sqlite)
 * and integrates with Zotero local HTTP API (127.0.0.1:23119) & zotero:// URIs.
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

function detectZoteroDataDir(override) {
  if (override && fs.existsSync(path.join(override, 'zotero.sqlite'))) {
    return override
  }
  if (process.env.ZOTERO_DATA_DIR && fs.existsSync(path.join(process.env.ZOTERO_DATA_DIR, 'zotero.sqlite'))) {
    return process.env.ZOTERO_DATA_DIR
  }
  const appData = process.env.APPDATA || ''
  const profilesDir = path.join(appData, 'Zotero', 'Zotero', 'Profiles')
  if (fs.existsSync(profilesDir)) {
    try {
      const dirs = fs.readdirSync(profilesDir, { withFileTypes: true }).filter((d) => d.isDirectory())
      for (const d of dirs) {
        const prefsPath = path.join(profilesDir, d.name, 'prefs.js')
        if (!fs.existsSync(prefsPath)) continue
        const text = fs.readFileSync(prefsPath, 'utf8')
        const m = text.match(/user_pref\("extensions\.zotero\.dataDir",\s*"([^"]+)"\)/)
        if (m && m[1]) {
          const candidate = m[1].replace(/\\\\/g, '\\')
          if (fs.existsSync(path.join(candidate, 'zotero.sqlite'))) {
            return candidate
          }
        }
      }
    } catch {
      // ignore
    }
  }
  const homeDefault = path.join(os.homedir(), 'Zotero')
  if (fs.existsSync(path.join(homeDefault, 'zotero.sqlite'))) {
    return homeDefault
  }
  return ''
}

function withZoteroDb(dataDir, fn) {
  const srcDb = path.join(dataDir, 'zotero.sqlite')
  if (!fs.existsSync(srcDb)) {
    throw new Error(`找不到 Zotero 数据库：${srcDb}`)
  }
  const tmpBase = path.join(os.tmpdir(), `mind-zotero-${process.pid}-${Date.now()}.sqlite`)
  fs.copyFileSync(srcDb, tmpBase)
  for (const ext of ['-wal', '-shm']) {
    const srcExt = srcDb + ext
    if (fs.existsSync(srcExt)) {
      try {
        fs.copyFileSync(srcExt, tmpBase + ext)
      } catch {
        // ignore busy wal/shm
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

function stripHtml(html) {
  if (!html) return ''
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractYear(dateStr) {
  if (!dateStr) return ''
  const m = String(dateStr).match(/\b(19|20)\d{2}\b/)
  return m ? m[0] : String(dateStr).slice(0, 4)
}

function resolveAttachmentPath(dataDir, attKey, rawPath) {
  if (!rawPath) return ''
  if (rawPath.startsWith('storage:')) {
    const filename = rawPath.slice('storage:'.length)
    return path.join(dataDir, 'storage', attKey, filename)
  }
  return rawPath
}

function getItemFields(db, itemId) {
  const rows = db
    .prepare(
      `SELECT f.fieldName, v.value
       FROM itemData d
       JOIN fields f ON d.fieldID = f.fieldID
       JOIN itemDataValues v ON d.valueID = v.valueID
       WHERE d.itemID = ?`,
    )
    .all(itemId)
  const map = {}
  for (const r of rows) map[r.fieldName] = r.value
  return map
}

function getItemCreators(db, itemId) {
  const rows = db
    .prepare(
      `SELECT c.firstName, c.lastName, ct.creatorType
       FROM itemCreators ic
       JOIN creators c ON ic.creatorID = c.creatorID
       JOIN creatorTypes ct ON ic.creatorTypeID = ct.creatorTypeID
       WHERE ic.itemID = ?
       ORDER BY ic.orderIndex ASC`,
    )
    .all(itemId)
  return rows.map((r) => ({
    name: [r.firstName, r.lastName].filter(Boolean).join(' ').trim(),
    type: r.creatorType,
  }))
}

function getItemTags(db, itemId) {
  return db
    .prepare(
      `SELECT t.name
       FROM itemTags it
       JOIN tags t ON it.tagID = t.tagID
       WHERE it.itemID = ?
       ORDER BY t.name ASC`,
    )
    .all(itemId)
    .map((r) => r.name)
}

function getItemCollections(db, itemId) {
  return db
    .prepare(
      `SELECT c.key, c.collectionName
       FROM collectionItems ci
       JOIN collections c ON ci.collectionID = c.collectionID
       WHERE ci.itemID = ?`,
    )
    .all(itemId)
}

function getItemAttachments(db, dataDir, itemId) {
  const rows = db
    .prepare(
      `SELECT i.itemID, i.key, a.contentType, a.path
       FROM itemAttachments a
       JOIN items i ON a.itemID = i.itemID
       WHERE a.parentItemID = ?
         AND i.itemID NOT IN (SELECT itemID FROM deletedItems)`,
    )
    .all(itemId)
  return rows.map((r) => {
    const resolved = resolveAttachmentPath(dataDir, r.key, r.path)
    return {
      key: r.key,
      contentType: r.contentType || '',
      path: resolved,
      exists: resolved ? fs.existsSync(resolved) : false,
    }
  })
}

function getItemSummary(db, dataDir, row) {
  const fields = getItemFields(db, row.itemID)
  const creators = getItemCreators(db, row.itemID)
  const tags = getItemTags(db, row.itemID)
  const collections = getItemCollections(db, row.itemID)
  const attachments = getItemAttachments(db, dataDir, row.itemID)
  const pdf = attachments.find((a) => a.contentType === 'application/pdf' || a.path.toLowerCase().endsWith('.pdf'))
  const noteCount = db
    .prepare(
      `SELECT COUNT(*) as c FROM itemNotes n
       WHERE n.parentItemID = ? AND n.itemID NOT IN (SELECT itemID FROM deletedItems)`,
    )
    .get(row.itemID).c
  const annCount = db
    .prepare(
      `SELECT COUNT(*) as c FROM itemAnnotations ann
       JOIN itemAttachments att ON ann.parentItemID = att.itemID
       WHERE att.parentItemID = ? AND ann.itemID NOT IN (SELECT itemID FROM deletedItems)`,
    )
    .get(row.itemID).c

  return {
    key: row.key,
    itemType: row.typeName,
    title: fields.title || '(无标题)',
    authors: creators.map((c) => c.name),
    year: extractYear(fields.date),
    publication: fields.publicationTitle || fields.bookTitle || fields.conferenceName || '',
    doi: fields.DOI || '',
    url: fields.url || '',
    dateAdded: row.dateAdded,
    dateModified: row.dateModified,
    tags,
    collections: collections.map((c) => c.collectionName),
    pdfPath: pdf ? pdf.path : '',
    pdfKey: pdf ? pdf.key : '',
    noteCount,
    annotationCount: annCount,
  }
}

async function pingLocalApi() {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 1500)
    const res = await fetch('http://127.0.0.1:23119/connector/ping', { signal: ctrl.signal })
    clearTimeout(timer)
    return res.ok
  } catch {
    return false
  }
}

async function fetchBetterBibTeX(itemKey) {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 2000)
    const res = await fetch(`http://127.0.0.1:23119/api/users/0/items/${encodeURIComponent(itemKey)}?format=bibtex`, {
      signal: ctrl.signal,
    })
    clearTimeout(timer)
    if (res.ok) return (await res.text()).trim()
  } catch {
    // fallback to sqlite generation
  }
  return ''
}

function buildFallbackBibTeX(summary, fields) {
  const firstAuthor = (summary.authors[0] || 'unknown').split(/\s+/).pop().toLowerCase().replace(/[^a-z0-9]/g, '')
  const year = summary.year || 'nd'
  const citeKey = `${firstAuthor}${year}_${summary.key.toLowerCase()}`
  const typeMap = {
    journalArticle: 'article',
    conferencePaper: 'inproceedings',
    book: 'book',
    bookSection: 'incollection',
    thesis: 'phdthesis',
    preprint: 'misc',
  }
  const entryType = typeMap[summary.itemType] || 'misc'
  const lines = [`@${entryType}{${citeKey},`]
  if (summary.title) lines.push(`  title = {${summary.title}},`)
  if (summary.authors.length) lines.push(`  author = {${summary.authors.join(' and ')}},`)
  if (summary.year) lines.push(`  year = {${summary.year}},`)
  if (summary.publication) lines.push(`  journal = {${summary.publication}},`)
  if (fields.volume) lines.push(`  volume = {${fields.volume}},`)
  if (fields.issue) lines.push(`  number = {${fields.issue}},`)
  if (fields.pages) lines.push(`  pages = {${fields.pages}},`)
  if (summary.doi) lines.push(`  doi = {${summary.doi}},`)
  if (summary.url) lines.push(`  url = {${summary.url}},`)
  lines.push('}')
  return lines.join('\n')
}

function openUri(uri) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', uri], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  } else {
    spawn('open', [uri], { detached: true, stdio: 'ignore' }).unref()
  }
}

function printHelp() {
  console.log(`Mind Zotero CLI — 查询与联动本地 Zotero 文献库

用法：
  zotero-cli <command> [options]

命令：
  status                                   查看库路径、条目统计与 Zotero 本地 API 状态
  collections                              列出所有合集及文献数量
  tags                                     列出所有标签及文献数量
  recent [--limit 15]                      查看最近添加/修改的文献
  search <关键词> [--collection 名] [--tag 标签] [--limit 15]
                                           按标题、作者、摘要、期刊、DOI、标签检索文献
  get <itemKey>                            获取文献完整元数据、摘要、PDF路径、笔记与高亮标注
  notes [--item <key>] [--query <关键词>] [--limit 20]
                                           查看或检索文献笔记
  annotations [--item <key>] [--query <关键词>] [--limit 30]
                                           查看或检索 PDF 高亮与批注
  bibtex <itemKey>                         导出文献的 BibTeX 引用
  import-item --title <标题> [--authors <作者>] [--year <年份>] [--doi <DOI>] [--url <链接>] [--journal <期刊>] [--abstract <摘要>] [--collection <合集名>] [--pdf <本地PDF路径>]
                                           将新文献导入正在运行的 Zotero（通过本地 Connector API，并可附带 PDF 与标签/合集提示）
  open <itemKey> [--pdf]                   在 Zotero 中定位该文献（加 --pdf 直接打开 PDF）

全局选项：
  --data-dir <路径>                        手动指定 Zotero 数据目录（默认自动检测）
  --json                                   以 JSON 格式输出结果`)
}

async function main() {
  const { command, args, flags } = parseArgs(process.argv.slice(2))
  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp()
    return
  }

  const dataDir = detectZoteroDataDir(typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '')
  if (!dataDir) {
    console.error('错误：未能自动定位 Zotero 数据目录（zotero.sqlite），请通过 --data-dir 指定。')
    process.exit(1)
  }

  const asJson = Boolean(flags.json)
  const limit = Math.max(1, Math.min(200, Number(flags.limit) || 15))

  if (command === 'status') {
    const apiOnline = await pingLocalApi()
    const stats = withZoteroDb(dataDir, (db) => {
      const regularItems = db
        .prepare(
          `SELECT COUNT(*) as c FROM items i
           JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
           WHERE it.typeName NOT IN ('attachment', 'note', 'annotation')
             AND i.itemID NOT IN (SELECT itemID FROM deletedItems)`,
        )
        .get().c
      const collections = db
        .prepare(`SELECT COUNT(*) as c FROM collections WHERE collectionID NOT IN (SELECT collectionID FROM deletedCollections)`)
        .get().c
      const notes = db
        .prepare(`SELECT COUNT(*) as c FROM itemNotes WHERE itemID NOT IN (SELECT itemID FROM deletedItems)`)
        .get().c
      const annotations = db
        .prepare(`SELECT COUNT(*) as c FROM itemAnnotations WHERE itemID NOT IN (SELECT itemID FROM deletedItems)`)
        .get().c
      const attachments = db
        .prepare(`SELECT COUNT(*) as c FROM itemAttachments WHERE itemID NOT IN (SELECT itemID FROM deletedItems)`)
        .get().c
      return { regularItems, collections, notes, annotations, attachments }
    })
    const out = { dataDir, localApiOnline: apiOnline, ...stats }
    if (asJson) {
      console.log(JSON.stringify(out, null, 2))
    } else {
      console.log(`Zotero 数据目录: ${dataDir}`)
      console.log(`本地 API (127.0.0.1:23119): ${apiOnline ? '在线（Zotero 正在运行）' : '离线（已启用只读快照直连，查询不受影响）'}`)
      console.log(
        `统计: 文献 ${stats.regularItems} 篇 | 合集 ${stats.collections} 个 | 笔记 ${stats.notes} 条 | PDF标注 ${stats.annotations} 条 | 附件 ${stats.attachments} 个`,
      )
    }
    return
  }

  if (command === 'collections') {
    const cols = withZoteroDb(dataDir, (db) =>
      db
        .prepare(
          `SELECT c.collectionID, c.key, c.collectionName, c.parentCollectionID,
                  (SELECT COUNT(*) FROM collectionItems ci
                   WHERE ci.collectionID = c.collectionID
                     AND ci.itemID NOT IN (SELECT itemID FROM deletedItems)) as itemCount
           FROM collections c
           WHERE c.collectionID NOT IN (SELECT collectionID FROM deletedCollections)
           ORDER BY c.collectionName ASC`,
        )
        .all(),
    )
    if (asJson) {
      console.log(JSON.stringify(cols, null, 2))
    } else {
      const byId = new Map(cols.map((c) => [c.collectionID, c]))
      for (const c of cols) {
        const parent = c.parentCollectionID ? byId.get(c.parentCollectionID)?.collectionName : ''
        const prefix = parent ? `${parent} / ` : ''
        console.log(`[${c.key}] ${prefix}${c.collectionName} (${c.itemCount})`)
      }
    }
    return
  }

  if (command === 'tags') {
    const tags = withZoteroDb(dataDir, (db) =>
      db
        .prepare(
          `SELECT t.name, COUNT(it.itemID) as itemCount
           FROM tags t
           JOIN itemTags it ON t.tagID = it.tagID
           WHERE it.itemID NOT IN (SELECT itemID FROM deletedItems)
           GROUP BY t.tagID
           ORDER BY itemCount DESC, t.name ASC`,
        )
        .all(),
    )
    if (asJson) {
      console.log(JSON.stringify(tags, null, 2))
    } else {
      for (const t of tags) console.log(`#${t.name} (${t.itemCount})`)
    }
    return
  }

  if (command === 'recent' || command === 'search') {
    const query = command === 'search' ? args.join(' ').trim().toLowerCase() : ''
    const colFilter = typeof flags.collection === 'string' ? flags.collection.trim().toLowerCase() : ''
    const tagFilter = typeof flags.tag === 'string' ? flags.tag.trim().toLowerCase() : ''

    const results = withZoteroDb(dataDir, (db) => {
      const rows = db
        .prepare(
          `SELECT i.itemID, i.key, i.dateAdded, i.dateModified, it.typeName
           FROM items i
           JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
           WHERE it.typeName NOT IN ('attachment', 'note', 'annotation')
             AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
           ORDER BY i.dateModified DESC`,
        )
        .all()

      const out = []
      for (const row of rows) {
        const summary = getItemSummary(db, dataDir, row)
        if (colFilter && !summary.collections.some((c) => c.toLowerCase().includes(colFilter))) continue
        if (tagFilter && !summary.tags.some((t) => t.toLowerCase().includes(tagFilter))) continue
        if (query) {
          const fields = getItemFields(db, row.itemID)
          const hay = [
            summary.title,
            summary.authors.join(' '),
            summary.year,
            summary.publication,
            summary.doi,
            summary.tags.join(' '),
            summary.collections.join(' '),
            fields.abstractNote || '',
          ]
            .join(' ')
            .toLowerCase()
          if (!hay.includes(query)) continue
        }
        out.push(summary)
        if (out.length >= limit) break
      }
      return out
    })

    if (asJson) {
      console.log(JSON.stringify(results, null, 2))
    } else if (results.length === 0) {
      console.log('未找到匹配的文献。')
    } else {
      for (const r of results) {
        const auth = r.authors.slice(0, 3).join(', ') + (r.authors.length > 3 ? ' et al.' : '')
        console.log(`[${r.key}] ${r.title}`)
        console.log(
          `  ${auth || '未知作者'} (${r.year || 'n.d.'}) · ${r.publication || r.itemType}${r.doi ? ` · DOI: ${r.doi}` : ''}`,
        )
        const extras = []
        if (r.collections.length) extras.push(`合集: ${r.collections.join(', ')}`)
        if (r.tags.length) extras.push(`标签: ${r.tags.join(', ')}`)
        if (r.noteCount) extras.push(`笔记: ${r.noteCount}`)
        if (r.annotationCount) extras.push(`标注: ${r.annotationCount}`)
        if (extras.length) console.log(`  ${extras.join(' | ')}`)
        if (r.pdfPath) console.log(`  PDF: ${r.pdfPath}`)
      }
    }
    return
  }

  if (command === 'get') {
    const key = args[0]
    if (!key) {
      console.error('请提供文献 itemKey，例如：zotero-cli get PELMZRKR')
      process.exit(1)
    }
    const detail = withZoteroDb(dataDir, (db) => {
      const row = db
        .prepare(
          `SELECT i.itemID, i.key, i.dateAdded, i.dateModified, it.typeName
           FROM items i
           JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
           WHERE i.key = ?`,
        )
        .get(key)
      if (!row) return null
      const summary = getItemSummary(db, dataDir, row)
      const fields = getItemFields(db, row.itemID)
      const attachments = getItemAttachments(db, dataDir, row.itemID)
      const notes = db
        .prepare(
          `SELECT i.key, n.title, n.note
           FROM itemNotes n
           JOIN items i ON n.itemID = i.itemID
           WHERE n.parentItemID = ? AND i.itemID NOT IN (SELECT itemID FROM deletedItems)`,
        )
        .all(row.itemID)
        .map((n) => ({ key: n.key, title: n.title, content: stripHtml(n.note) }))
      const annotations = db
        .prepare(
          `SELECT i.key, ann.type, ann.text, ann.comment, ann.color, ann.pageLabel
           FROM itemAnnotations ann
           JOIN items i ON ann.itemID = i.itemID
           JOIN itemAttachments att ON ann.parentItemID = att.itemID
           WHERE att.parentItemID = ? AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
           ORDER BY ann.sortIndex ASC`,
        )
        .all(row.itemID)
      return { ...summary, abstract: fields.abstractNote || '', fields, attachments, notes, annotations }
    })
    if (!detail) {
      console.error(`未找到 itemKey=${key} 的文献`)
      process.exit(1)
    }
    if (asJson) {
      console.log(JSON.stringify(detail, null, 2))
    } else {
      console.log(`# ${detail.title}`)
      console.log(`Key: ${detail.key} | 类型: ${detail.itemType} | 年份: ${detail.year || 'n.d.'}`)
      console.log(`作者: ${detail.authors.join(', ') || '无'}`)
      if (detail.publication) console.log(`期刊/出版物: ${detail.publication}`)
      if (detail.doi) console.log(`DOI: ${detail.doi}`)
      if (detail.collections.length) console.log(`合集: ${detail.collections.join(', ')}`)
      if (detail.tags.length) console.log(`标签: ${detail.tags.join(', ')}`)
      if (detail.abstract) console.log(`\n## 摘要\n${detail.abstract}`)
      if (detail.attachments.length) {
        console.log(`\n## 附件 (${detail.attachments.length})`)
        for (const a of detail.attachments) console.log(`- [${a.key}] (${a.contentType}) ${a.path}`)
      }
      if (detail.notes.length) {
        console.log(`\n## 笔记 (${detail.notes.length})`)
        for (const n of detail.notes) {
          console.log(`### [${n.key}] ${n.title || '笔记'}\n${n.content}\n`)
        }
      }
      if (detail.annotations.length) {
        console.log(`\n## PDF 标注 (${detail.annotations.length})`)
        for (const a of detail.annotations) {
          console.log(`- [p.${a.pageLabel || '?'}] ${a.text || ''}${a.comment ? `  // 批注: ${a.comment}` : ''}`)
        }
      }
    }
    return
  }

  if (command === 'notes') {
    const itemKey = typeof flags.item === 'string' ? flags.item.trim() : ''
    const query = typeof flags.query === 'string' ? flags.query.trim().toLowerCase() : args.join(' ').trim().toLowerCase()
    const notes = withZoteroDb(dataDir, (db) => {
      const rows = db
        .prepare(
          `SELECT i.key as noteKey, n.title, n.note, p.key as parentKey, n.parentItemID
           FROM itemNotes n
           JOIN items i ON n.itemID = i.itemID
           LEFT JOIN items p ON n.parentItemID = p.itemID
           WHERE i.itemID NOT IN (SELECT itemID FROM deletedItems)
           ORDER BY i.dateModified DESC`,
        )
        .all()
      const out = []
      for (const r of rows) {
        if (itemKey && r.parentKey !== itemKey) continue
        const content = stripHtml(r.note)
        if (query && !(`${r.title || ''} ${content}`).toLowerCase().includes(query)) continue
        const parentTitle = r.parentItemID ? getItemFields(db, r.parentItemID).title || '' : ''
        out.push({ noteKey: r.noteKey, parentKey: r.parentKey || '', parentTitle, title: r.title, content })
        if (out.length >= limit) break
      }
      return out
    })
    if (asJson) {
      console.log(JSON.stringify(notes, null, 2))
    } else if (!notes.length) {
      console.log('未找到匹配的笔记。')
    } else {
      for (const n of notes) {
        console.log(`[${n.noteKey}] ${n.parentTitle ? `《${n.parentTitle}》(${n.parentKey}) - ` : ''}${n.title || '笔记'}`)
        console.log(n.content.slice(0, 600))
        console.log('---')
      }
    }
    return
  }

  if (command === 'annotations') {
    const itemKey = typeof flags.item === 'string' ? flags.item.trim() : ''
    const query = typeof flags.query === 'string' ? flags.query.trim().toLowerCase() : args.join(' ').trim().toLowerCase()
    const anns = withZoteroDb(dataDir, (db) => {
      const rows = db
        .prepare(
          `SELECT i.key as annKey, ann.text, ann.comment, ann.color, ann.pageLabel,
                  p.key as parentKey, att.parentItemID
           FROM itemAnnotations ann
           JOIN items i ON ann.itemID = i.itemID
           JOIN itemAttachments att ON ann.parentItemID = att.itemID
           LEFT JOIN items p ON att.parentItemID = p.itemID
           WHERE i.itemID NOT IN (SELECT itemID FROM deletedItems)
           ORDER BY i.dateModified DESC`,
        )
        .all()
      const out = []
      for (const r of rows) {
        if (itemKey && r.parentKey !== itemKey) continue
        if (query && !(`${r.text || ''} ${r.comment || ''}`).toLowerCase().includes(query)) continue
        const parentTitle = r.parentItemID ? getItemFields(db, r.parentItemID).title || '' : ''
        out.push({
          annKey: r.annKey,
          parentKey: r.parentKey || '',
          parentTitle,
          page: r.pageLabel || '',
          color: r.color || '',
          text: r.text || '',
          comment: r.comment || '',
        })
        if (out.length >= limit) break
      }
      return out
    })
    if (asJson) {
      console.log(JSON.stringify(anns, null, 2))
    } else if (!anns.length) {
      console.log('未找到匹配的 PDF 标注。')
    } else {
      for (const a of anns) {
        console.log(`[p.${a.page || '?'}] ${a.parentTitle ? `《${a.parentTitle}》(${a.parentKey})` : ''}`)
        if (a.text) console.log(`  高亮: ${a.text}`)
        if (a.comment) console.log(`  批注: ${a.comment}`)
      }
    }
    return
  }

  if (command === 'bibtex') {
    const key = args[0]
    if (!key) {
      console.error('请提供文献 itemKey')
      process.exit(1)
    }
    const apiBib = await fetchBetterBibTeX(key)
    if (apiBib) {
      console.log(apiBib)
      return
    }
    const bib = withZoteroDb(dataDir, (db) => {
      const row = db
        .prepare(
          `SELECT i.itemID, i.key, i.dateAdded, i.dateModified, it.typeName
           FROM items i JOIN itemTypes it ON i.itemTypeID = it.itemTypeID WHERE i.key = ?`,
        )
        .get(key)
      if (!row) return ''
      return buildFallbackBibTeX(getItemSummary(db, dataDir, row), getItemFields(db, row.itemID))
    })
    if (!bib) {
      console.error(`未找到 itemKey=${key}`)
      process.exit(1)
    }
    console.log(bib)
    return
  }

  if (command === 'import-item') {
    const title = typeof flags.title === 'string' ? flags.title.trim() : ''
    if (!title) {
      console.error('请通过 --title 提供文献标题')
      process.exit(1)
    }
    const apiOnline = await pingLocalApi()
    if (!apiOnline) {
      console.error('导入文献需要本地 Zotero 客户端处于运行状态（127.0.0.1:23119 离线）。请先启动 Zotero 后重试。')
      process.exit(1)
    }
    const authors =
      typeof flags.authors === 'string' && flags.authors.trim()
        ? flags.authors
            .split(/[,;，；]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .map((name) => {
              const parts = name.split(/\s+/)
              if (parts.length >= 2) {
                return { creatorType: 'author', firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] }
              }
              return { creatorType: 'author', name }
            })
        : []
    const item = {
      itemType: 'journalArticle',
      title,
      creators: authors,
      date: typeof flags.year === 'string' ? flags.year.trim() : '',
      DOI: typeof flags.doi === 'string' ? flags.doi.trim() : '',
      url: typeof flags.url === 'string' ? flags.url.trim() : '',
      publicationTitle: typeof flags.journal === 'string' ? flags.journal.trim() : '',
      abstractNote: typeof flags.abstract === 'string' ? flags.abstract.trim() : '',
      tags:
        typeof flags.collection === 'string' && flags.collection.trim()
          ? [{ tag: flags.collection.trim() }]
          : [],
      attachments:
        typeof flags.pdf === 'string' && flags.pdf.trim() && fs.existsSync(flags.pdf.trim())
          ? [{ title: path.basename(flags.pdf.trim()), path: path.resolve(flags.pdf.trim()), mimeType: 'application/pdf' }]
          : [],
    }
    const sessionID = `mind-${Date.now()}`
    const res = await fetch('http://127.0.0.1:23119/connector/saveItems', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionID,
        uri: item.url || `https://doi.org/${item.DOI || encodeURIComponent(title)}`,
        items: [item],
      }),
    })
    if (!res.ok) {
      const txt = await res.text().catch(() => '')
      console.error(`Zotero Connector 导入失败（HTTP ${res.status}）：${txt.slice(0, 200)}`)
      process.exit(1)
    }
    console.log(`已将文献《${title}》发送到 Zotero 入库（保存至当前选中合集${flags.collection ? `，并附带标签「${flags.collection}」` : ''}）。`)
    return
  }

  if (command === 'open') {
    const key = args[0]
    if (!key) {
      console.error('请提供文献 itemKey')
      process.exit(1)
    }
    if (flags.pdf) {
      const pdfKey = withZoteroDb(dataDir, (db) => {
        const row = db.prepare(`SELECT itemID FROM items WHERE key = ?`).get(key)
        if (!row) return ''
        const atts = getItemAttachments(db, dataDir, row.itemID)
        const pdf = atts.find((a) => a.contentType === 'application/pdf' || a.path.toLowerCase().endsWith('.pdf'))
        return pdf?.key || ''
      })
      const uri = pdfKey ? `zotero://open-pdf/library/items/${pdfKey}` : `zotero://select/library/items/${key}`
      openUri(uri)
      console.log(`已触发打开：${uri}`)
    } else {
      const uri = `zotero://select/library/items/${key}`
      openUri(uri)
      console.log(`已触发定位：${uri}`)
    }
    return
  }

  console.error(`未知命令：${command}`)
  printHelp()
  process.exit(1)
}

main().catch((err) => {
  console.error(`Zotero CLI 执行失败：${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
