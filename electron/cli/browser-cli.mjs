#!/usr/bin/env node
/**
 * Mind Browser CLI
 * Connects Mind Agent with local browsers (Chrome, Edge, Brave, Firefox, or system default):
 * - Web search (Google / Bing / DuckDuckGo / Baidu / Google Scholar) respecting Windows proxy
 * - Webpage content fetching & clean text extraction
 * - Reading local Chrome / Edge bookmarks & browsing history (safe read-only SQLite snapshot)
 * - Opening URLs in configured browser
 * - Live tab listing, reading, and JS automation via Chrome DevTools Protocol (CDP)
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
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

function getKnownBrowsers() {
  const local = process.env.LOCALAPPDATA || ''
  const appData = process.env.APPDATA || ''
  const defs = [
    {
      id: 'chrome',
      name: 'Google Chrome',
      exes: [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ],
      userDataDir: path.join(local, 'Google', 'Chrome', 'User Data'),
      chromium: true,
    },
    {
      id: 'edge',
      name: 'Microsoft Edge',
      exes: [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ],
      userDataDir: path.join(local, 'Microsoft', 'Edge', 'User Data'),
      chromium: true,
    },
    {
      id: 'brave',
      name: 'Brave',
      exes: [
        'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
        path.join(local, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      ],
      userDataDir: path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data'),
      chromium: true,
    },
    {
      id: 'firefox',
      name: 'Mozilla Firefox',
      exes: [
        'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
        'C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe',
      ],
      userDataDir: path.join(appData, 'Mozilla', 'Firefox'),
      chromium: false,
    },
  ]
  return defs
    .map((b) => {
      const exePath = b.exes.find((p) => fs.existsSync(p)) || ''
      return {
        id: b.id,
        name: b.name,
        exePath,
        userDataDir: b.userDataDir,
        dataExists: fs.existsSync(b.userDataDir),
        chromium: b.chromium,
      }
    })
    .filter((b) => b.exePath)
}

function detectSystemProxy() {
  if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY) {
    return process.env.HTTPS_PROXY || process.env.HTTP_PROXY
  }
  if (process.platform !== 'win32') return ''
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "$p = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -ErrorAction SilentlyContinue; if ($p.ProxyEnable -eq 1 -and $p.ProxyServer) { Write-Output $p.ProxyServer }",
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 4000 },
    ).trim()
    if (!out) return ''
    return out.startsWith('http') ? out : `http://${out}`
  } catch {
    return ''
  }
}

function httpGetText(url, timeoutSec = 15) {
  const proxy = detectSystemProxy()
  const args = [
    '-sSL',
    '--max-time',
    String(timeoutSec),
    '-A',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
    '-H',
    'Accept-Language: zh-CN,zh;q=0.9,en;q=0.8',
  ]
  if (proxy) {
    args.push('-x', proxy)
  }
  args.push(url)
  return execFileSync('curl.exe', args, {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 12 * 1024 * 1024,
  })
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
}

function extractReadablePage(html, maxChars = 12000) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : ''
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
  const description = descMatch ? decodeHtmlEntities(descMatch[1]).trim() : ''

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')

  const text = decodeHtmlEntities(cleaned)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return {
    title,
    description,
    content: text.slice(0, maxChars),
    truncated: text.length > maxChars,
    totalChars: text.length,
  }
}

function decodeBingUrl(rawUrl) {
  try {
    const u = new URL(rawUrl)
    if (u.hostname.endsWith('bing.com') && u.pathname.startsWith('/ck/')) {
      const encoded = u.searchParams.get('u') || ''
      if (encoded.startsWith('a1')) {
        const b64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/')
        const decoded = Buffer.from(b64, 'base64').toString('utf8')
        if (/^https?:\/\//i.test(decoded)) return decoded
      }
    }
  } catch {
    // ignore
  }
  return rawUrl
}

function parseBingResults(html, limit) {
  const results = []
  const blockRegex = /<li class="b_algo"[^>]*>([\s\S]*?)<\/li>/gi
  let m
  while ((m = blockRegex.exec(html)) !== null && results.length < limit) {
    const block = m[1]
    const linkMatch = block.match(/<h2[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) continue
    const url = decodeBingUrl(decodeHtmlEntities(linkMatch[1]))
    const title = decodeHtmlEntities(linkMatch[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
    const snipMatch =
      block.match(/<div class="b_caption"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
    const snippet = snipMatch
      ? decodeHtmlEntities(snipMatch[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
      : ''
    if (title && url.startsWith('http')) {
      results.push({ title, url, snippet })
    }
  }
  return results
}

function parseDuckDuckGoResults(html, limit) {
  const results = []
  const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m
  while ((m = linkRegex.exec(html)) !== null && results.length < limit) {
    let url = decodeHtmlEntities(m[1])
    const uddg = url.match(/[?&]uddg=([^&]+)/)
    if (uddg) {
      try {
        url = decodeURIComponent(uddg[1])
      } catch {
        // ignore
      }
    }
    const title = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
    const tail = html.slice(m.index, m.index + 1200)
    const snipMatch = tail.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>|class="result__snippet"[^>]*>([\s\S]*?)<\/div>/i)
    const snippet = snipMatch
      ? decodeHtmlEntities((snipMatch[1] || snipMatch[2] || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
      : ''
    if (title && url.startsWith('http')) {
      results.push({ title, url, snippet })
    }
  }
  return results
}

function selectBrowser(preferredId) {
  const installed = getKnownBrowsers()
  const pref = (preferredId || process.env.MIND_BROWSER || 'chrome').toLowerCase()
  if (pref && pref !== 'auto') {
    const exact = installed.find((b) => b.id === pref)
    if (exact) return exact
  }
  return installed.find((b) => b.id === 'chrome') || installed[0] || null
}

function openUrlInBrowser(url, browserId) {
  const b = selectBrowser(browserId)
  if (b && b.exePath) {
    spawn(b.exePath, [url], { detached: true, stdio: 'ignore' }).unref()
    return b.name
  }
  spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  return '系统默认浏览器'
}

function flattenBookmarks(node, folderPath, out) {
  if (!node) return
  if (node.type === 'url' && node.url) {
    out.push({
      name: node.name || '',
      url: node.url,
      folder: folderPath.join(' / '),
    })
    return
  }
  if (Array.isArray(node.children)) {
    const nextPath = node.name ? [...folderPath, node.name] : folderPath
    for (const child of node.children) {
      flattenBookmarks(child, nextPath, out)
    }
  }
}

function findChromiumProfileFile(userDataDir, filename) {
  if (!userDataDir || !fs.existsSync(userDataDir)) return ''
  const candidates = []
  try {
    const entries = fs.readdirSync(userDataDir, { withFileTypes: true })
    for (const e of entries) {
      if (!e.isDirectory()) continue
      if (e.name !== 'Default' && !e.name.startsWith('Profile ')) continue
      const f = path.join(userDataDir, e.name, filename)
      if (fs.existsSync(f)) {
        candidates.push({ file: f, mtime: fs.statSync(f).mtimeMs })
      }
    }
  } catch {
    // ignore
  }
  candidates.sort((a, b) => b.mtime - a.mtime)
  return candidates[0]?.file || ''
}

function readBookmarks(browser, query, limit) {
  if (!browser?.chromium) return []
  const file = findChromiumProfileFile(browser.userDataDir, 'Bookmarks')
  if (!file) return []
  const json = JSON.parse(fs.readFileSync(file, 'utf8'))
  const all = []
  for (const key of Object.keys(json.roots || {})) {
    flattenBookmarks(json.roots[key], [], all)
  }
  const q = (query || '').trim().toLowerCase()
  const filtered = q
    ? all.filter((b) => `${b.name} ${b.url} ${b.folder}`.toLowerCase().includes(q))
    : all
  return filtered.slice(0, limit)
}

function readHistory(browser, query, limit) {
  if (!browser?.chromium) return []
  const srcDb = findChromiumProfileFile(browser.userDataDir, 'History')
  if (!srcDb) return []
  const tmpDb = path.join(os.tmpdir(), `mind-browser-hist-${process.pid}-${Date.now()}.sqlite`)
  fs.copyFileSync(srcDb, tmpDb)
  let db
  try {
    db = new DatabaseSync(tmpDb, { open: true, readOnly: true })
    const q = (query || '').trim()
    const rows = q
      ? db
          .prepare(
            `SELECT url, title, visit_count,
                    datetime((last_visit_time / 1000000) - 11644473600, 'unixepoch', 'localtime') as last_visit
             FROM urls
             WHERE title LIKE ? OR url LIKE ?
             ORDER BY last_visit_time DESC
             LIMIT ?`,
          )
          .all(`%${q}%`, `%${q}%`, limit)
      : db
          .prepare(
            `SELECT url, title, visit_count,
                    datetime((last_visit_time / 1000000) - 11644473600, 'unixepoch', 'localtime') as last_visit
             FROM urls
             ORDER BY last_visit_time DESC
             LIMIT ?`,
          )
          .all(limit)
    return rows
  } finally {
    try {
      db?.close()
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tmpDb, { force: true })
    } catch {
      // ignore
    }
  }
}

async function fetchCdpTabs(port = 9222) {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 1500)
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: ctrl.signal })
    clearTimeout(timer)
    if (!res.ok) return null
    const list = await res.json()
    return Array.isArray(list) ? list.filter((t) => t.type === 'page') : []
  } catch {
    return null
  }
}

async function evalInCdpTab(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    const timer = setTimeout(() => {
      try {
        ws.close()
      } catch {
        // ignore
      }
      reject(new Error('CDP 执行超时'))
    }, 8000)
    ws.addEventListener('open', () => {
      ws.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true, awaitPromise: true },
        }),
      )
    })
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data))
        if (msg.id === 1) {
          clearTimeout(timer)
          ws.close()
          if (msg.error) reject(new Error(msg.error.message || 'CDP error'))
          else resolve(msg.result?.result?.value)
        }
      } catch {
        // ignore
      }
    })
    ws.addEventListener('error', (err) => {
      clearTimeout(timer)
      reject(err instanceof Error ? err : new Error('WebSocket 连接失败'))
    })
  })
}

function getOpenBrowserWindowTitles() {
  if (process.platform !== 'win32') return []
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "Get-Process chrome,msedge,brave,firefox -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle } | Select-Object -ExpandProperty MainWindowTitle",
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 4000 },
    )
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function reconstructOpenAlexAbstract(invIdx) {
  if (!invIdx || typeof invIdx !== 'object') return ''
  const pairs = []
  for (const [word, positions] of Object.entries(invIdx)) {
    if (!Array.isArray(positions)) continue
    for (const pos of positions) pairs.push([pos, word])
  }
  pairs.sort((a, b) => a[0] - b[0])
  return pairs.map((p) => p[1]).join(' ')
}

function downloadFileWithCurl(url, outPath, timeoutSec = 60) {
  const resolved = path.resolve(outPath)
  fs.mkdirSync(path.dirname(resolved), { recursive: true })
  const proxy = detectSystemProxy()
  const args = [
    '-sSL',
    '--fail',
    '--max-time',
    String(timeoutSec),
    '-A',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
    '-o',
    resolved,
  ]
  if (proxy) args.push('-x', proxy)
  args.push(url)
  execFileSync('curl.exe', args, { windowsHide: true, stdio: 'pipe' })
  const stat = fs.statSync(resolved)
  return { path: resolved, size: stat.size }
}

function printHelp() {
  console.log(`Mind Browser CLI — 连接本机默认浏览器（Chrome / Edge / Brave / Firefox）与互联网

用法：
  browser-cli <command> [options]

命令：
  status                                    查看本机已安装浏览器、代理与 CDP 调试连接状态
  search <关键词> [--engine bing|google|baidu|duckduckgo|scholar] [--limit 8] [--open]
                                            联网检索信息并返回标题、链接与摘要（加 --open 同时在浏览器打开）
  scholar <学术关键词> [--limit 8] [--oa-only] [--open]
                                            检索学术论文（OpenAlex 学术库，返回标题/作者/年份/被引/DOI/摘要/开放PDF直链）
  download <url> --out <本地路径>           高速下载 PDF 论文或网页文件到本地（自动走系统代理）
  fetch <url> [--max-chars 12000]           抓取网页正文内容与标题（自动走系统代理）
  open <url> [--browser chrome|edge|auto]   用本机指定/默认浏览器打开网页
  bookmarks [--query <关键词>] [--limit 30]  检索本机 Chrome / Edge 书签
  history [--query <关键词>] [--limit 25]    检索本机 Chrome / Edge 浏览历史
  tabs [--port 9222]                        查看当前打开的浏览器标签页（CDP 在线时返回全部标签 URL）
  active-tab [--port 9222]                  读取当前活动标签页的标题、URL 与页面正文（需 CDP）
  eval <js代码> [--tab 0] [--port 9222]     在活动标签页执行 JS 读取/操作页面（需 CDP）
  launch-debug [--browser chrome|edge] [--port 9222]
                                            以远程调试模式（CDP）启动浏览器窗口供深度操控

全局选项：
  --browser <chrome|edge|brave|firefox|auto>
  --json                                    以 JSON 格式输出结果`)
}

async function main() {
  const { command, args, flags } = parseArgs(process.argv.slice(2))
  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp()
    return
  }

  const asJson = Boolean(flags.json)
  const port = Number(flags.port) || Number(process.env.MIND_BROWSER_CDP_PORT) || 9222
  const browser = selectBrowser(typeof flags.browser === 'string' ? flags.browser : '')
  const limit = Math.max(1, Math.min(100, Number(flags.limit) || 10))

  if (command === 'status') {
    const installed = getKnownBrowsers()
    const proxy = detectSystemProxy()
    const cdpTabs = await fetchCdpTabs(port)
    const windows = getOpenBrowserWindowTitles()
    const out = {
      selectedBrowser: browser ? { id: browser.id, name: browser.name, exePath: browser.exePath } : null,
      installed: installed.map((b) => ({ id: b.id, name: b.name, exePath: b.exePath, dataExists: b.dataExists })),
      proxy: proxy || null,
      cdpPort: port,
      cdpOnline: cdpTabs !== null,
      cdpTabCount: cdpTabs ? cdpTabs.length : 0,
      openWindows: windows,
    }
    if (asJson) {
      console.log(JSON.stringify(out, null, 2))
    } else {
      console.log(`当前浏览器: ${browser ? `${browser.name} (${browser.exePath})` : '未检测到'}`)
      console.log(`已安装浏览器: ${installed.map((b) => b.name).join('、') || '无'}`)
      console.log(`系统代理: ${proxy || '直连'}`)
      console.log(`CDP 实时操控 (127.0.0.1:${port}): ${cdpTabs !== null ? `在线（${cdpTabs.length} 个标签页）` : '未开启（联网搜索/网页抓取/书签/历史均直接可用）'}`)
      if (windows.length) console.log(`当前窗口: ${windows.join(' | ')}`)
    }
    return
  }

  if (command === 'search') {
    const query = args.join(' ').trim()
    if (!query) {
      console.error('请提供搜索关键词，例如：browser-cli search "sleep bifurcation neuroscience"')
      process.exit(1)
    }
    const engine = String(flags.engine || 'bing').toLowerCase()
    const engineUrls = {
      google: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
      bing: `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${limit}`,
      duckduckgo: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      baidu: `https://www.baidu.com/s?wd=${encodeURIComponent(query)}`,
      scholar: `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`,
    }

    if (flags.open) {
      const targetUrl = engineUrls[engine] || engineUrls.google
      const used = openUrlInBrowser(targetUrl, typeof flags.browser === 'string' ? flags.browser : '')
      console.log(`已在 ${used} 打开搜索：${targetUrl}`)
    }

    let results = []
    try {
      const bingHtml = httpGetText(engineUrls.bing, 15)
      results = parseBingResults(bingHtml, limit)
    } catch {
      // fallback to ddg
    }
    if (results.length === 0) {
      try {
        const ddgHtml = httpGetText(engineUrls.duckduckgo, 15)
        results = parseDuckDuckGoResults(ddgHtml, limit)
      } catch {
        // ignore
      }
    }

    if (asJson) {
      console.log(JSON.stringify({ query, engine, results }, null, 2))
    } else if (results.length === 0) {
      console.log(`未直接抓取到搜索结果，可用 --open 在浏览器中打开：${engineUrls[engine] || engineUrls.google}`)
    } else {
      console.log(`搜索「${query}」结果（共 ${results.length} 条）：\n`)
      results.forEach((r, i) => {
        console.log(`${i + 1}. ${r.title}`)
        console.log(`   URL: ${r.url}`)
        if (r.snippet) console.log(`   摘要: ${r.snippet}`)
      })
    }
    return
  }

  if (command === 'scholar') {
    const query = args.join(' ').trim()
    if (!query) {
      console.error('请提供学术搜索关键词，例如：browser-cli scholar "sleep staging EEG deep learning"')
      process.exit(1)
    }
    if (flags.open) {
      const gsUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`
      const used = openUrlInBrowser(gsUrl, typeof flags.browser === 'string' ? flags.browser : '')
      console.log(`已在 ${used} 打开 Google Scholar：${gsUrl}`)
    }
    const filter = flags['oa-only'] ? '&filter=is_oa:true' : ''
    const apiUrl = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&sort=relevance_score:desc${filter}`
    const raw = httpGetText(apiUrl, 20)
    const data = JSON.parse(raw)
    const works = (data.results || []).map((w) => {
      const authors = (w.authorships || []).slice(0, 5).map((a) => a.author?.display_name).filter(Boolean)
      const pdfUrl =
        w.best_oa_location?.pdf_url ||
        w.open_access?.oa_url ||
        (w.locations || []).find((l) => l.pdf_url)?.pdf_url ||
        ''
      return {
        title: w.display_name || '(无标题)',
        year: w.publication_year || '',
        authors,
        venue: w.primary_location?.source?.display_name || '',
        citedBy: w.cited_by_count ?? 0,
        doi: (w.doi || '').replace(/^https?:\/\/doi\.org\//i, ''),
        pdfUrl,
        landingUrl: w.primary_location?.landing_page_url || w.doi || '',
        abstract: reconstructOpenAlexAbstract(w.abstract_inverted_index).slice(0, 600),
      }
    })
    if (asJson) {
      console.log(JSON.stringify({ query, works }, null, 2))
    } else if (!works.length) {
      console.log('未检索到相关学术文献。')
    } else {
      console.log(`学术检索「${query}」（共 ${works.length} 篇）：\n`)
      works.forEach((w, i) => {
        console.log(`${i + 1}. ${w.title} (${w.year || 'n.d.'}) [被引 ${w.citedBy}]`)
        console.log(`   作者: ${w.authors.join(', ') || '未知'} · 期刊: ${w.venue || '未知'}`)
        if (w.doi) console.log(`   DOI: ${w.doi}`)
        if (w.pdfUrl) console.log(`   PDF直链: ${w.pdfUrl}`)
        else if (w.landingUrl) console.log(`   链接: ${w.landingUrl}`)
        if (w.abstract) console.log(`   摘要: ${w.abstract.slice(0, 260)}...`)
      })
    }
    return
  }

  if (command === 'download') {
    const url = args[0]
    const outPath = typeof flags.out === 'string' ? flags.out.trim() : ''
    if (!url || !/^https?:\/\//i.test(url)) {
      console.error('请提供要下载的 http/https 链接')
      process.exit(1)
    }
    if (!outPath) {
      console.error('请通过 --out 指定保存路径，例如：browser-cli download <url> --out E:\\papers\\paper.pdf')
      process.exit(1)
    }
    const res = downloadFileWithCurl(url, outPath)
    if (asJson) {
      console.log(JSON.stringify(res, null, 2))
    } else {
      console.log(`已下载文件：${res.path}（${(res.size / 1024).toFixed(1)} KB）`)
    }
    return
  }

  if (command === 'fetch') {
    const url = args[0]
    if (!url || !/^https?:\/\//i.test(url)) {
      console.error('请提供以 http:// 或 https:// 开头的网页地址')
      process.exit(1)
    }
    const maxChars = Math.max(500, Math.min(50000, Number(flags['max-chars']) || 12000))
    const html = httpGetText(url, 20)
    const parsed = extractReadablePage(html, maxChars)
    if (asJson) {
      console.log(JSON.stringify({ url, ...parsed }, null, 2))
    } else {
      console.log(`# ${parsed.title || url}`)
      console.log(`URL: ${url}`)
      if (parsed.description) console.log(`简介: ${parsed.description}`)
      console.log(`\n${parsed.content}`)
      if (parsed.truncated) console.log(`\n...(已截断，全文共 ${parsed.totalChars} 字符)`)
    }
    return
  }

  if (command === 'open') {
    const url = args[0]
    if (!url) {
      console.error('请提供要打开的 URL')
      process.exit(1)
    }
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`
    const used = openUrlInBrowser(normalized, typeof flags.browser === 'string' ? flags.browser : '')
    console.log(`已在 ${used} 中打开：${normalized}`)
    return
  }

  if (command === 'bookmarks') {
    const query = typeof flags.query === 'string' ? flags.query : args.join(' ')
    const items = readBookmarks(browser, query, limit)
    if (asJson) {
      console.log(JSON.stringify(items, null, 2))
    } else if (!items.length) {
      console.log('未找到匹配的浏览器书签。')
    } else {
      for (const b of items) {
        console.log(`- ${b.name}${b.folder ? ` [${b.folder}]` : ''}`)
        console.log(`  ${b.url}`)
      }
    }
    return
  }

  if (command === 'history') {
    const query = typeof flags.query === 'string' ? flags.query : args.join(' ')
    const items = readHistory(browser, query, limit)
    if (asJson) {
      console.log(JSON.stringify(items, null, 2))
    } else if (!items.length) {
      console.log('未找到匹配的浏览历史。')
    } else {
      for (const h of items) {
        console.log(`[${h.last_visit}] ${h.title || '(无标题)'}`)
        console.log(`  ${h.url}`)
      }
    }
    return
  }

  if (command === 'tabs') {
    const cdpTabs = await fetchCdpTabs(port)
    if (cdpTabs !== null) {
      const list = cdpTabs.map((t, i) => ({ index: i, id: t.id, title: t.title, url: t.url }))
      if (asJson) console.log(JSON.stringify(list, null, 2))
      else list.forEach((t) => console.log(`[${t.index}] ${t.title}\n    ${t.url}`))
      return
    }
    const windows = getOpenBrowserWindowTitles()
    if (asJson) {
      console.log(JSON.stringify({ cdpOnline: false, openWindows: windows }, null, 2))
    } else {
      console.log(`CDP 端口 ${port} 未开启（仅能看到当前浏览器窗口标题）：`)
      windows.forEach((w) => console.log(`- ${w}`))
      console.log(`提示：运行 browser-cli launch-debug 可开启 CDP 实时操控模式。`)
    }
    return
  }

  if (command === 'active-tab') {
    const cdpTabs = await fetchCdpTabs(port)
    if (!cdpTabs || cdpTabs.length === 0) {
      console.error(`CDP 端口 ${port} 未连接或无活动标签页。请先运行 browser-cli launch-debug。`)
      process.exit(1)
    }
    const tab = cdpTabs[Number(flags.tab) || 0] || cdpTabs[0]
    const text = await evalInCdpTab(tab.webSocketDebuggerUrl, 'document.body ? document.body.innerText.slice(0, 12000) : ""')
    if (asJson) {
      console.log(JSON.stringify({ title: tab.title, url: tab.url, content: text }, null, 2))
    } else {
      console.log(`# ${tab.title}\nURL: ${tab.url}\n\n${text}`)
    }
    return
  }

  if (command === 'eval') {
    const expr = args.join(' ').trim()
    if (!expr) {
      console.error('请提供要执行的 JS 表达式')
      process.exit(1)
    }
    const cdpTabs = await fetchCdpTabs(port)
    if (!cdpTabs || cdpTabs.length === 0) {
      console.error(`CDP 端口 ${port} 未连接。请先运行 browser-cli launch-debug。`)
      process.exit(1)
    }
    const tab = cdpTabs[Number(flags.tab) || 0] || cdpTabs[0]
    const val = await evalInCdpTab(tab.webSocketDebuggerUrl, expr)
    console.log(typeof val === 'string' ? val : JSON.stringify(val, null, 2))
    return
  }

  if (command === 'launch-debug') {
    if (!browser || !browser.chromium) {
      console.error('未找到支持 CDP 调试的 Chromium 浏览器（Chrome / Edge / Brave）。')
      process.exit(1)
    }
    const debugProfile = path.join(os.tmpdir(), `mind-browser-cdp-${browser.id}`)
    spawn(
      browser.exePath,
      [`--remote-debugging-port=${port}`, `--user-data-dir=${debugProfile}`, '--no-first-run'],
      { detached: true, stdio: 'ignore' },
    ).unref()
    console.log(`已以 CDP 调试模式启动 ${browser.name}（端口 ${port}），Agent 现在可通过 tabs / active-tab / eval 操控该窗口。`)
    return
  }

  console.error(`未知命令：${command}`)
  printHelp()
  process.exit(1)
}

main().catch((err) => {
  console.error(`Browser CLI 执行失败：${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
