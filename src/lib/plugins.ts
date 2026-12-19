import { create } from 'zustand'
import { isDesktopHost } from './desktopBridge'

export type MindPluginId = 'quota-monitor' | 'obsidian-bridge' | 'zotero-bridge' | 'neoread-bridge'

export interface ObsidianPluginConfig {
  vaultPath: string
  vaultName: string
  cliPath: string
  topFolders: string[]
}

export interface ZoteroPluginConfig {
  dataDir: string
  cliPath: string
  exePath: string
  localApiOnline: boolean
}

export interface NeoReadPluginConfig {
  libraryDir: string
  cliPath: string
  exePath: string
}

export interface MindPluginsStateData {
  enabled: Record<MindPluginId, boolean>
  obsidian: ObsidianPluginConfig
  zotero: ZoteroPluginConfig
  neoread: NeoReadPluginConfig
}

export interface MindPluginMeta {
  id: MindPluginId
  name: string
  tagline: string
  version: string
  description: string
  features: string[]
  where: string
  desktopOnly?: boolean
}

export const MIND_PLUGINS: MindPluginMeta[] = [
  {
    id: 'quota-monitor',
    name: '额度与余额监控',
    tagline: '实时查看 Agent 5小时/周额度与 API 账号余额',
    version: '1.0.0',
    description:
      '在 AI 页面底部输入框右侧挂载一块紧凑的状态监控小组件。帮助你随时掌握账号消耗情况，避免规划或科研中途额度见底。',
    features: [
      'Agent 模式：实时读取本地 Antigravity 的 5 小时额度与周额度，并随当前模型自动匹配 Gemini / Claude 额度组',
      'AI对话 模式：自动查询 DeepSeek、OpenRouter、硅基流动、Kimi 等厂商的 API 账号余额',
      '每次对话回复结束后自动刷新，也支持随时手动点击刷新',
    ],
    where: 'AI 页面 → 底部输入框右侧',
  },
  {
    id: 'obsidian-bridge',
    name: 'Obsidian 知识库连接',
    tagline: '接入 Obsidian CLI 与仓库目录，让 Agent 直接操作知识库',
    version: '1.0.0',
    description:
      '打通 Mind 内置 Agent 与你本地 Obsidian 知识库的连接。开启后，Agent 会自动获得你 Obsidian 仓库的读写权限（--add-dir 挂载）以及官方 Obsidian CLI（Obsidian.com）调用能力，真正实现在 Mind 里对话即可检索、整理、写入 Obsidian 笔记。',
    features: [
      '自动发现本机 Obsidian 仓库（读取 obsidian.json）与官方 CLI（Obsidian.com）',
      '启动 Agent 时自动挂载 Obsidian 仓库目录，支持直接读取、搜索、创建与编辑 Markdown 笔记',
      '当 Obsidian 运行时，Agent 可通过官方 Obsidian CLI 执行检索、打开笔记、查反向链接等深度操作',
      '在 AI 页面顶部显示连接状态，支持一键打开 Obsidian',
    ],
    where: 'AI 页面（Agent 模式）+ 桌面端本地联动',
    desktopOnly: true,
  },
  {
    id: 'zotero-bridge',
    name: 'Zotero 文献库连接',
    tagline: '内置 Zotero CLI 与本地文献库挂载，让 Agent 直接检索文献、笔记与高亮',
    version: '1.0.0',
    description:
      '为 Mind 内置 Agent 提供专属 Zotero CLI 工具（zotero-cli.cmd）并挂载 Zotero 文献目录。采用只读快照直连 + 本地 API（127.0.0.1:23119）双通道，无论 Zotero 是否打开，Agent 都能安全检索你的文献、合集、标签、笔记、PDF 高亮标注与 BibTeX，并可一键定位打开文献。',
    features: [
      '自动读取 Zotero 配置定位本地文献库（zotero.sqlite 与 storage PDF 附件目录）',
      '内置 Zotero CLI 支持 status / collections / tags / recent / search / get / notes / annotations / bibtex / open',
      '采用只读临时快照查询，绝不锁库或影响正在运行的 Zotero',
      '支持在 Mind 对话中直接把 Zotero 文献、高亮与笔记整理写入 Obsidian 或学习计划',
    ],
    where: 'AI 页面（Agent 模式）+ 桌面端本地联动',
    desktopOnly: true,
  },
  {
    id: 'neoread-bridge',
    name: 'NeoRead 阅读库连接',
    tagline: '内置 NeoRead CLI，让 Agent 直接读取论文正文、中文译文、阅读进度与 AI 对话',
    version: '1.0.0',
    description:
      '为 Mind 内置 Agent 提供专属 NeoRead CLI 工具（neoread-cli.cmd）并挂载 NeoRead 库目录。Agent 可以直接查看你在 NeoRead 中正在精读的论文列表、阅读进度、已解析的正文段落、双语中文译文、高亮笔记以及历史 AI 问答记录。',
    features: [
      '自动读取 NeoRead 的 library-location.json 定位本地阅读库（neoread.sqlite 与 papers/books PDF）',
      '内置 NeoRead CLI 支持 status / list / search / get / passages / translations / notes / chats / open',
      '可直接检索 NeoRead 已索引的全文段落与双语中文译文，无需重新解析 PDF',
      '支持与 Zotero、Obsidian 联动，把精读进度与文献总结一键沉淀到知识库',
    ],
    where: 'AI 页面（Agent 模式）+ 桌面端本地联动',
    desktopOnly: true,
  },
]

const PLUGINS_STORAGE_KEY = 'mind:plugins:v1'

function createDefaultPluginsData(): MindPluginsStateData {
  return {
    enabled: {
      'quota-monitor': true,
      'obsidian-bridge': true,
      'zotero-bridge': true,
      'neoread-bridge': true,
    },
    obsidian: {
      vaultPath: '',
      vaultName: '',
      cliPath: '',
      topFolders: [],
    },
    zotero: {
      dataDir: '',
      cliPath: '',
      exePath: '',
      localApiOnline: false,
    },
    neoread: {
      libraryDir: '',
      cliPath: '',
      exePath: '',
    },
  }
}

function loadPluginsData(): MindPluginsStateData {
  const defaults = createDefaultPluginsData()
  try {
    const raw = localStorage.getItem(PLUGINS_STORAGE_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<MindPluginsStateData>
    return {
      enabled: {
        ...defaults.enabled,
        ...(parsed.enabled ?? {}),
      },
      obsidian: {
        ...defaults.obsidian,
        ...(parsed.obsidian ?? {}),
      },
      zotero: {
        ...defaults.zotero,
        ...(parsed.zotero ?? {}),
      },
      neoread: {
        ...defaults.neoread,
        ...(parsed.neoread ?? {}),
      },
    }
  } catch {
    return defaults
  }
}

function savePluginsData(data: MindPluginsStateData) {
  try {
    localStorage.setItem(PLUGINS_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // ignore
  }
}

interface PluginsStore extends MindPluginsStateData {
  togglePlugin: (id: MindPluginId, next?: boolean) => void
  setObsidianConfig: (patch: Partial<ObsidianPluginConfig>) => void
  setZoteroConfig: (patch: Partial<ZoteroPluginConfig>) => void
  setNeoReadConfig: (patch: Partial<NeoReadPluginConfig>) => void
  autoDetectObsidian: () => Promise<{ ok: boolean; message: string }>
  autoDetectZotero: () => Promise<{ ok: boolean; message: string }>
  autoDetectNeoRead: () => Promise<{ ok: boolean; message: string }>
}

const initialData = loadPluginsData()

export const usePluginsStore = create<PluginsStore>((set, get) => ({
  ...initialData,

  togglePlugin: (id, next) => {
    const cur = get()
    const value = typeof next === 'boolean' ? next : !cur.enabled[id]
    const updated: MindPluginsStateData = {
      enabled: { ...cur.enabled, [id]: value },
      obsidian: cur.obsidian,
      zotero: cur.zotero,
      neoread: cur.neoread,
    }
    savePluginsData(updated)
    set({ enabled: updated.enabled })
  },

  setObsidianConfig: (patch) => {
    const cur = get()
    const nextObsidian = { ...cur.obsidian, ...patch }
    savePluginsData({ enabled: cur.enabled, obsidian: nextObsidian, zotero: cur.zotero, neoread: cur.neoread })
    set({ obsidian: nextObsidian })
  },

  setZoteroConfig: (patch) => {
    const cur = get()
    const nextZotero = { ...cur.zotero, ...patch }
    savePluginsData({ enabled: cur.enabled, obsidian: cur.obsidian, zotero: nextZotero, neoread: cur.neoread })
    set({ zotero: nextZotero })
  },

  setNeoReadConfig: (patch) => {
    const cur = get()
    const nextNeoRead = { ...cur.neoread, ...patch }
    savePluginsData({ enabled: cur.enabled, obsidian: cur.obsidian, zotero: cur.zotero, neoread: nextNeoRead })
    set({ neoread: nextNeoRead })
  },

  autoDetectObsidian: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.obsidian) {
      return { ok: false, message: '仅桌面端 Mind.exe 支持自动检测本地 Obsidian 仓库与 CLI' }
    }
    const cur = get().obsidian
    const res = await window.mindDesktop.obsidian.detect(cur.cliPath)
    const primaryVault = res.vaults.find((v) => v.exists) ?? res.vaults[0]
    const nextVaultPath = cur.vaultPath.trim() || primaryVault?.path || ''
    const nextVaultName =
      (nextVaultPath ? nextVaultPath.split(/[\\/]/).filter(Boolean).pop() || '' : '') || primaryVault?.name || ''
    const nextCliPath = cur.cliPath.trim() || res.cliPath || ''

    let folders = res.topFolders
    if (nextVaultPath && nextVaultPath !== primaryVault?.path) {
      const fRes = await window.mindDesktop.obsidian.listFolders(nextVaultPath)
      if (fRes.ok) folders = fRes.folders
    }

    get().setObsidianConfig({
      vaultPath: nextVaultPath,
      vaultName: nextVaultName,
      cliPath: nextCliPath,
      topFolders: folders,
    })

    if (!nextVaultPath) {
      return { ok: false, message: '未自动找到 Obsidian 仓库，请点击「选择仓库」手动指定目录' }
    }
    const cliNote = nextCliPath ? `，已检测到官方 CLI（${nextCliPath}）` : '（未检测到 Obsidian.com CLI，仍可直接读写仓库文件）'
    return { ok: true, message: `已连接 Obsidian 仓库：${nextVaultName}（${nextVaultPath}）${cliNote}` }
  },

  autoDetectZotero: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.zotero) {
      return { ok: false, message: '仅桌面端 Mind.exe 支持自动检测本地 Zotero 文献库与 CLI' }
    }
    const cur = get().zotero
    const res = await window.mindDesktop.zotero.detect(cur.cliPath)
    const nextDataDir = cur.dataDir.trim() || res.dataDir || ''
    const nextCliPath = res.cliPath || cur.cliPath.trim() || ''
    get().setZoteroConfig({
      dataDir: nextDataDir,
      cliPath: nextCliPath,
      exePath: res.exePath || cur.exePath,
      localApiOnline: res.localApiOnline,
    })
    if (!nextDataDir) {
      return { ok: false, message: '未自动找到 Zotero 数据目录（zotero.sqlite），请手动选择目录' }
    }
    const apiNote = res.localApiOnline ? '本地 API 在线' : '只读快照直连就绪'
    return { ok: true, message: `已连接 Zotero 文献库（${nextDataDir}），${apiNote}` }
  },

  autoDetectNeoRead: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.neoread) {
      return { ok: false, message: '仅桌面端 Mind.exe 支持自动检测本地 NeoRead 阅读库与 CLI' }
    }
    const cur = get().neoread
    const res = await window.mindDesktop.neoread.detect(cur.cliPath)
    const nextLibraryDir = cur.libraryDir.trim() || res.libraryDir || ''
    const nextCliPath = res.cliPath || cur.cliPath.trim() || ''
    get().setNeoReadConfig({
      libraryDir: nextLibraryDir,
      cliPath: nextCliPath,
      exePath: res.exePath || cur.exePath,
    })
    if (!nextLibraryDir) {
      return { ok: false, message: '未自动找到 NeoRead 阅读库目录（neoread.sqlite），请手动选择目录' }
    }
    return { ok: true, message: `已连接 NeoRead 阅读库（${nextLibraryDir}）` }
  },
}))

/** 当 Obsidian 插件开启时，构造注入给 Agent 的知识库连接上下文 */
export function buildObsidianAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['obsidian-bridge']) return ''
  const { vaultPath, vaultName, cliPath, topFolders } = state.obsidian
  if (!vaultPath.trim()) return ''

  const lines = [
    `[Mind 插件：Obsidian 知识库已连接]`,
    `- 知识库名称：${vaultName || 'Obsidian Vault'}`,
    `- 知识库本地路径（已通过 --add-dir 挂载，可直接读取、搜索、创建和修改 .md 笔记）：${vaultPath}`,
  ]
  if (topFolders.length > 0) {
    lines.push(`- 顶层目录：${topFolders.join('、')}`)
  }
  if (cliPath.trim()) {
    lines.push(
      `- Obsidian 官方 CLI 路径：${cliPath}（当用户本机已打开 Obsidian 且开启 CLI 时，可直接调用该 CLI 执行检索、打开笔记、查看反向链接等操作；若 Obsidian 未运行，直接读写上述本地路径下的 Markdown 文件即可）`,
    )
  }
  return lines.join('\n')
}

/** 当 Zotero 插件开启时，构造注入给 Agent 的 Zotero CLI 上下文 */
export function buildZoteroAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['zotero-bridge']) return ''
  const { dataDir, cliPath } = state.zotero
  if (!dataDir.trim() && !cliPath.trim()) return ''

  const lines = [
    `[Mind 插件：Zotero 文献库 CLI 已连接]`,
    dataDir ? `- Zotero 数据目录（含 zotero.sqlite 与 storage PDF）：${dataDir}` : '',
    cliPath
      ? `- Zotero CLI 命令（可直接通过终端调用，无论 Zotero 是否打开均可安全只读查询）："${cliPath}"`
      : '',
    `- 常用子命令：status | collections | tags | recent [--limit 15] | search <关键词> [--collection 名] [--tag 标签] | get <itemKey> | notes [--item <key>] [--query <关键词>] | annotations [--item <key>] [--query <关键词>] | bibtex <itemKey> | open <itemKey> [--pdf]（均支持 --json 输出）`,
  ].filter(Boolean)
  return lines.join('\n')
}

/** 当 NeoRead 插件开启时，构造注入给 Agent 的 NeoRead CLI 上下文 */
export function buildNeoReadAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['neoread-bridge']) return ''
  const { libraryDir, cliPath } = state.neoread
  if (!libraryDir.trim() && !cliPath.trim()) return ''

  const lines = [
    `[Mind 插件：NeoRead 阅读库 CLI 已连接]`,
    libraryDir ? `- NeoRead 库目录（含 neoread.sqlite 与 papers/books PDF）：${libraryDir}` : '',
    cliPath ? `- NeoRead CLI 命令（可直接通过终端调用，安全只读查询）："${cliPath}"` : '',
    `- 常用子命令：status | list [--folder 名] [--tag 标签] [--status reading] | search <关键词> | get <docId> | passages <docId> [--query <关键词>] [--limit 30] | translations <docId> [--limit 30] | notes [--doc <docId>] | chats [--doc <docId>] | open [docId]（均支持 --json 输出）`,
  ].filter(Boolean)
  return lines.join('\n')
}
