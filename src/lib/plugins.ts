import { create } from 'zustand'
import { isDesktopHost } from './desktopBridge'

export type MindPluginId =
  | 'quota-monitor'
  | 'obsidian-bridge'
  | 'zotero-bridge'
  | 'neoread-bridge'
  | 'browser-bridge'
  | 'social-bridge'
  | 'office-bridge'
  | 'computer-use'

export interface ObsidianPluginConfig {
  vaultPath: string
  vaultName: string
  cliPath: string
  topFolders: string[]
}

export interface ZoteroPluginConfig {
  dataDir: string
  mcpCommand: string
  mcpInstalled: boolean
  mcpRegistered: boolean
  mcpConfigPath: string
  exePath: string
  localApiOnline: boolean
}

export interface NeoReadPluginConfig {
  libraryDir: string
  cliPath: string
  exePath: string
}

export interface BrowserPluginConfig {
  preferredBrowser: 'auto' | 'chrome' | 'edge' | 'brave' | 'firefox'
  connectionMode: 'auto' | 'cdp'
  mcpCommand: string
  mcpInstalled: boolean
  mcpRegistered: boolean
  mcpConfigPath: string
  cdpPort: number
  cdpOnline: boolean
  installedNames: string[]
}

export interface SocialPluginConfig {
  wechatExe: string
  qqExe: string
  cliPath: string
  requireReviewBeforeSend: boolean
}

export interface OfficePluginConfig {
  cliPath: string
  pythonVersion: string
  engines: string[]
}

export interface ComputerUsePluginConfig {
  cliPath: string
  pythonVersion: string
  screenWidth: number
  screenHeight: number
  engines: string[]
  quickHotkey: string
  autoVoiceOnSummon: boolean
}

export interface MindPluginsStateData {
  enabled: Record<MindPluginId, boolean>
  obsidian: ObsidianPluginConfig
  zotero: ZoteroPluginConfig
  neoread: NeoReadPluginConfig
  browser: BrowserPluginConfig
  social: SocialPluginConfig
  office: OfficePluginConfig
  computer: ComputerUsePluginConfig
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
    name: 'Zotero 文献库连接 (MCP)',
    tagline: '接入社区主流 zotero-mcp 服务，让 Agent 通过标准 MCP 检索文献、全文、批注与语义搜索',
    version: '2.0.0',
    description:
      '将 Zotero 从旧版 CLI 升级为标准 MCP 服务（zotero-mcp / 54yyyu/zotero-mcp），自动注册到本机 Antigravity 全局 MCP 配置（~/.gemini/config/mcp_config.json）。开启后，Agent 可直接调用原生 MCP 工具检索文献、合集、标签、PDF 全文与批注高亮，支持本地只读与 Zotero Local API 双通道。',
    features: [
      '标准 MCP 协议接入（zotero-mcp），开关即自动同步写入/移除 ~/.gemini/config/mcp_config.json',
      '支持关键词检索、语义搜索、按合集/标签筛选、读取论文全文、PDF 高亮批注与笔记',
      '默认启用本地模式（ZOTERO_LOCAL=true），直接对接本机 Zotero 文献库，安全不锁库',
      '可与 Obsidian、NeoRead 联动，把 Zotero 文献与批注一键沉淀到你的知识库与学习计划',
    ],
    where: 'AI 页面（Agent 模式 · 原生 MCP 工具）+ 桌面端本地联动',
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
  {
    id: 'browser-bridge',
    name: 'Chrome 浏览器连接 (MCP)',
    tagline: '接入 Google 官方 chrome-devtools-mcp，让 Agent 原生操控 Chrome 浏览、搜索、截图与抓数',
    version: '2.0.0',
    description:
      '将默认浏览器插件从旧版 CLI 升级为 Google 官方维护的 Chrome DevTools MCP 服务（chrome-devtools-mcp），自动注册到本机 Antigravity 全局 MCP 配置（~/.gemini/config/mcp_config.json）。Agent 可直接通过原生 MCP 工具打开网页、点击表单、抓取动态渲染页面、截图与查看网络请求。',
    features: [
      'Google 官方维护的标准 MCP（chrome-devtools-mcp），开关即自动同步 ~/.gemini/config/mcp_config.json',
      '原生页面操控：支持打开链接、多标签页管理、点击、输入、滚动、表单填写与实时截图',
      '支持「自动托管 Chrome」与「直连调试端口（CDP 9222）」两种模式，开箱即用',
      '可与 Zotero MCP、Obsidian 联动：在 Chrome 查完文献/网页资料后直接整理入库',
    ],
    where: 'AI 页面（Agent 模式 · 原生 MCP 工具）+ 桌面端本地联动',
    desktopOnly: true,
  },
  {
    id: 'social-bridge',
    name: '微信与 QQ 联动',
    tagline: '连接本机微信与 QQ，支持审核草稿、发消息、发文件与同步 Mind 日程',
    version: '1.0.0',
    description:
      '为 Mind 内置 Agent 提供微信（Weixin/WeChat）与 QQ（QQNT）本地联动 CLI（social-cli.cmd）。你可以在 Mind 中让 Agent 整理今日日程、总结项目进度或挑选本地文件，先生成待审核草稿给你确认，经你批准后再自动定位联系人并发送消息或附件。',
    features: [
      '先审后发安全机制（默认开启）：发消息或文件前先展示接收人、正文与附件清单，或粘贴到输入框待你核对，确认后才正式发送',
      '支持给指定微信 / QQ 联系人或群聊发送中文文本消息与本地文件附件',
      '支持直接结合 Mind 上下文：一键把今日任务、周总结或论文笔记整理成消息发给导师、同学或自己（如文件传输助手）',
      '内置草稿箱管理（draft-create / draft-list / draft-send / draft-delete），避免误发',
    ],
    where: 'AI 页面（Agent 模式）+ 桌面端本地联动',
    desktopOnly: true,
  },
  {
    id: 'office-bridge',
    name: 'Office 与全格式文档',
    tagline: '新建、读取与编辑 Word / Excel / PPT / PDF / TXT 等各类本地文档',
    version: '1.0.0',
    description:
      '为 Mind 内置 Agent 提供专属 Office 文档操控 CLI（office-cli.cmd），原生支持 Word (.docx)、Excel (.xlsx)、PowerPoint (.pptx)、PDF (.pdf) 以及 TXT / Markdown / JSON / CSV 的新建、读取、追加、查找替换与一键打开，让 Agent 可以直接生成科研汇报 PPT、实验数据 Excel 表、周报 Word 文档并读取下载的论文 PDF。',
    features: [
      'Word (.docx)：支持直接由 Markdown 生成带标题、列表、表格的规范文档，支持读取、追加与批量替换',
      'Excel (.xlsx)：支持从 JSON/CSV 一键创建带样式表头与自适应列宽的表格，支持读取、追加行与修改单元格',
      'PowerPoint (.pptx)：支持从 JSON 或 Markdown 分页大纲直接生成 16:9 演示文稿，支持读取每页内容',
      'PDF 与全格式文本：基于 PyMuPDF 高速提取论文 PDF 全文，并支持读写 TXT / MD / CSV / JSON 与调用系统默认程序打开',
    ],
    where: 'AI 页面（Agent 模式）+ 桌面端本地联动',
    desktopOnly: true,
  },
  {
    id: 'computer-use',
    name: 'Computer Use 桌面操控',
    tagline: '语音/文字指令操控鼠标、键盘与屏幕视觉感知（类 Skydive 桌面接管）',
    version: '1.0.0',
    description:
      '为 Mind 内置 Agent 提供 Windows 原生 Computer Use 能力（computer-cli.cmd）：支持高清截屏 + 物理坐标网格视觉定位、窗口列表与前台切换、鼠标移动/点击/双击/拖拽/滚轮，以及中文安全的键盘输入与系统快捷键；同时支持全局语音唤起快捷键（默认 Alt+Shift+Space），随时用语音下达桌面操控指令。',
    features: [
      '屏幕视觉感知：高清截屏并可选叠加物理像素坐标网格，支持 Per-Monitor DPI 1:1 对齐，Agent 一眼看准按钮坐标',
      '全功能键鼠操控：支持平滑移动、左/右/中键单击与双击、拖拽、滚轮滚动、Unicode/剪贴板双模式中文输入及组合快捷键',
      '类 Skydive 语音唤起：任意界面按下全局快捷键（默认 Alt+Shift+Space）即刻唤起 Mind AI 并自动开启语音输入',
      '紧急安全急停（Fail-Safe）：任意时刻把鼠标猛甩到屏幕左上角 (0, 0) 即可立即中止正在进行的键鼠操作',
    ],
    where: 'AI 页面（Agent 模式）+ 全局快捷键语音唤起',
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
      'browser-bridge': true,
      'social-bridge': true,
      'office-bridge': true,
      'computer-use': true,
    },
    obsidian: {
      vaultPath: '',
      vaultName: '',
      cliPath: '',
      topFolders: [],
    },
    zotero: {
      dataDir: '',
      mcpCommand: '',
      mcpInstalled: false,
      mcpRegistered: false,
      mcpConfigPath: '',
      exePath: '',
      localApiOnline: false,
    },
    neoread: {
      libraryDir: '',
      cliPath: '',
      exePath: '',
    },
    browser: {
      preferredBrowser: 'chrome',
      connectionMode: 'auto',
      mcpCommand: '',
      mcpInstalled: false,
      mcpRegistered: false,
      mcpConfigPath: '',
      cdpPort: 9222,
      cdpOnline: false,
      installedNames: [],
    },
    social: {
      wechatExe: '',
      qqExe: '',
      cliPath: '',
      requireReviewBeforeSend: true,
    },
    office: {
      cliPath: '',
      pythonVersion: '',
      engines: [],
    },
    computer: {
      cliPath: '',
      pythonVersion: '',
      screenWidth: 0,
      screenHeight: 0,
      engines: [],
      quickHotkey: 'Alt+Shift+Space',
      autoVoiceOnSummon: true,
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
      browser: {
        ...defaults.browser,
        ...(parsed.browser ?? {}),
      },
      social: {
        ...defaults.social,
        ...(parsed.social ?? {}),
      },
      office: {
        ...defaults.office,
        ...(parsed.office ?? {}),
      },
      computer: {
        ...defaults.computer,
        ...(parsed.computer ?? {}),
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
  setBrowserConfig: (patch: Partial<BrowserPluginConfig>) => void
  setSocialConfig: (patch: Partial<SocialPluginConfig>) => void
  setOfficeConfig: (patch: Partial<OfficePluginConfig>) => void
  setComputerConfig: (patch: Partial<ComputerUsePluginConfig>) => void
  autoDetectObsidian: () => Promise<{ ok: boolean; message: string }>
  autoDetectZotero: () => Promise<{ ok: boolean; message: string }>
  autoDetectNeoRead: () => Promise<{ ok: boolean; message: string }>
  autoDetectBrowser: () => Promise<{ ok: boolean; message: string }>
  autoDetectSocial: () => Promise<{ ok: boolean; message: string }>
  autoDetectOffice: () => Promise<{ ok: boolean; message: string }>
  autoDetectComputerUse: () => Promise<{ ok: boolean; message: string }>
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
      browser: cur.browser,
      social: cur.social,
      office: cur.office,
      computer: cur.computer,
    }
    savePluginsData(updated)
    set({ enabled: updated.enabled })

    // 开关 Zotero / Chrome MCP 插件时，实时同步 ~/.gemini/config/mcp_config.json
    if (isDesktopHost()) {
      if (id === 'zotero-bridge' && window.mindDesktop?.zotero?.syncMcp) {
        void window.mindDesktop.zotero
          .syncMcp({ enabled: value, mcpCommand: cur.zotero.mcpCommand })
          .then((res) => {
            if (res?.ok) {
              get().setZoteroConfig({
                mcpCommand: res.command || cur.zotero.mcpCommand,
                mcpInstalled: res.installed,
                mcpRegistered: res.registered,
                mcpConfigPath: res.configPath,
              })
            }
          })
      }
      if (id === 'browser-bridge' && window.mindDesktop?.browser?.syncMcp) {
        void window.mindDesktop.browser
          .syncMcp({
            enabled: value,
            mcpCommand: cur.browser.mcpCommand,
            connectionMode: cur.browser.connectionMode,
            cdpPort: cur.browser.cdpPort,
          })
          .then((res) => {
            if (res?.ok) {
              get().setBrowserConfig({
                mcpCommand: res.command || cur.browser.mcpCommand,
                mcpInstalled: res.installed,
                mcpRegistered: res.registered,
                mcpConfigPath: res.configPath,
              })
            }
          })
      }
    }
  },

  setObsidianConfig: (patch) => {
    const cur = get()
    const nextObsidian = { ...cur.obsidian, ...patch }
    savePluginsData({
      enabled: cur.enabled,
      obsidian: nextObsidian,
      zotero: cur.zotero,
      neoread: cur.neoread,
      browser: cur.browser,
      social: cur.social,
      office: cur.office,
      computer: cur.computer,
    })
    set({ obsidian: nextObsidian })
  },

  setZoteroConfig: (patch) => {
    const cur = get()
    const nextZotero = { ...cur.zotero, ...patch }
    savePluginsData({
      enabled: cur.enabled,
      obsidian: cur.obsidian,
      zotero: nextZotero,
      neoread: cur.neoread,
      browser: cur.browser,
      social: cur.social,
      office: cur.office,
      computer: cur.computer,
    })
    set({ zotero: nextZotero })
  },

  setNeoReadConfig: (patch) => {
    const cur = get()
    const nextNeoRead = { ...cur.neoread, ...patch }
    savePluginsData({
      enabled: cur.enabled,
      obsidian: cur.obsidian,
      zotero: cur.zotero,
      neoread: nextNeoRead,
      browser: cur.browser,
      social: cur.social,
      office: cur.office,
      computer: cur.computer,
    })
    set({ neoread: nextNeoRead })
  },

  setBrowserConfig: (patch) => {
    const cur = get()
    const nextBrowser = { ...cur.browser, ...patch }
    savePluginsData({
      enabled: cur.enabled,
      obsidian: cur.obsidian,
      zotero: cur.zotero,
      neoread: cur.neoread,
      browser: nextBrowser,
      social: cur.social,
      office: cur.office,
      computer: cur.computer,
    })
    set({ browser: nextBrowser })
  },

  setSocialConfig: (patch) => {
    const cur = get()
    const nextSocial = { ...cur.social, ...patch }
    savePluginsData({
      enabled: cur.enabled,
      obsidian: cur.obsidian,
      zotero: cur.zotero,
      neoread: cur.neoread,
      browser: cur.browser,
      social: nextSocial,
      office: cur.office,
      computer: cur.computer,
    })
    set({ social: nextSocial })
  },

  setOfficeConfig: (patch) => {
    const cur = get()
    const nextOffice = { ...cur.office, ...patch }
    savePluginsData({
      enabled: cur.enabled,
      obsidian: cur.obsidian,
      zotero: cur.zotero,
      neoread: cur.neoread,
      browser: cur.browser,
      social: cur.social,
      office: nextOffice,
      computer: cur.computer,
    })
    set({ office: nextOffice })
  },

  setComputerConfig: (patch) => {
    const cur = get()
    const nextComputer = { ...cur.computer, ...patch }
    savePluginsData({
      enabled: cur.enabled,
      obsidian: cur.obsidian,
      zotero: cur.zotero,
      neoread: cur.neoread,
      browser: cur.browser,
      social: cur.social,
      office: cur.office,
      computer: nextComputer,
    })
    set({ computer: nextComputer })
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
      return { ok: false, message: '仅桌面端 Mind.exe 支持自动检测本地 Zotero 与 MCP 配置' }
    }
    const cur = get().zotero
    const isEnabled = Boolean(get().enabled['zotero-bridge'])
    const res = await window.mindDesktop.zotero.detect(cur.mcpCommand)
    const nextDataDir = cur.dataDir.trim() || res.dataDir || ''
    const nextMcpCmd = cur.mcpCommand.trim() || res.mcpCommand || ''
    let mcpRegistered = res.mcpRegistered
    let mcpConfigPath = res.mcpConfigPath

    if (isEnabled && !mcpRegistered && res.mcpInstalled && window.mindDesktop.zotero.syncMcp) {
      const syncRes = await window.mindDesktop.zotero.syncMcp({ enabled: true, mcpCommand: nextMcpCmd })
      if (syncRes?.ok) {
        mcpRegistered = syncRes.registered
        mcpConfigPath = syncRes.configPath
      }
    }

    get().setZoteroConfig({
      dataDir: nextDataDir,
      mcpCommand: nextMcpCmd,
      mcpInstalled: res.mcpInstalled,
      mcpRegistered,
      mcpConfigPath,
      exePath: res.exePath || cur.exePath,
      localApiOnline: res.localApiOnline,
    })
    if (!res.mcpInstalled) {
      return { ok: false, message: '未检测到 zotero-mcp 服务，请先运行 uv tool install zotero-mcp-server' }
    }
    const apiNote = res.localApiOnline ? '本地 API 在线' : '本地库就绪'
    const mcpNote = mcpRegistered ? '已注册到 Antigravity MCP' : 'MCP 已检测到'
    return { ok: true, message: `Zotero MCP 已就绪（${mcpNote}，${apiNote}）` }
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

  autoDetectBrowser: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.browser) {
      return { ok: false, message: '仅桌面端 Mind.exe 支持检测本地 Chrome 与 MCP 配置' }
    }
    const cur = get().browser
    const isEnabled = Boolean(get().enabled['browser-bridge'])
    const res = await window.mindDesktop.browser.detect({ mcpCommand: cur.mcpCommand, cdpPort: cur.cdpPort })
    const nextMcpCmd = cur.mcpCommand.trim() || res.mcpCommand || ''
    const names = res.installed.map((b) => b.name)
    let mcpRegistered = res.mcpRegistered
    let mcpConfigPath = res.mcpConfigPath

    if (isEnabled && !mcpRegistered && res.mcpInstalled && window.mindDesktop.browser.syncMcp) {
      const syncRes = await window.mindDesktop.browser.syncMcp({
        enabled: true,
        mcpCommand: nextMcpCmd,
        connectionMode: cur.connectionMode,
        cdpPort: cur.cdpPort,
      })
      if (syncRes?.ok) {
        mcpRegistered = syncRes.registered
        mcpConfigPath = syncRes.configPath
      }
    }

    get().setBrowserConfig({
      mcpCommand: nextMcpCmd,
      mcpInstalled: res.mcpInstalled,
      mcpRegistered,
      mcpConfigPath,
      cdpOnline: res.cdpOnline,
      installedNames: names,
    })
    if (!res.mcpInstalled) {
      return { ok: false, message: '未检测到 chrome-devtools-mcp，请先运行 npm install -g chrome-devtools-mcp' }
    }
    return {
      ok: true,
      message: `Chrome DevTools MCP 已就绪（${mcpRegistered ? '已注册到 Antigravity MCP' : '待同步'}${res.cdpOnline ? `，CDP 在线 ${res.cdpTabCount} 标签页` : ''}）`,
    }
  },

  autoDetectSocial: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.social) {
      return { ok: false, message: '仅桌面端 Mind.exe 支持检测本地微信与 QQ 客户端' }
    }
    const cur = get().social
    const res = await window.mindDesktop.social.detect({
      wechatExe: cur.wechatExe,
      qqExe: cur.qqExe,
      cliPath: cur.cliPath,
    })
    const nextWeChat = cur.wechatExe.trim() || res.wechatExe || ''
    const nextQQ = cur.qqExe.trim() || res.qqExe || ''
    const nextCli = res.cliPath || cur.cliPath.trim() || ''
    get().setSocialConfig({
      wechatExe: nextWeChat,
      qqExe: nextQQ,
      cliPath: nextCli,
    })
    const found = [nextWeChat ? '微信' : null, nextQQ ? 'QQ' : null].filter(Boolean)
    if (found.length === 0) {
      return { ok: false, message: '未自动找到微信或 QQ 客户端路径，请手动填写 .exe 路径' }
    }
    return { ok: true, message: `已检测到社交客户端：${found.join('、')}` }
  },

  autoDetectOffice: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.office) {
      return { ok: false, message: '仅桌面端 Mind.exe 支持检测本地 Office 与文档 CLI' }
    }
    const cur = get().office
    const res = await window.mindDesktop.office.detect(cur.cliPath)
    const nextCli = res.cliPath || cur.cliPath.trim() || ''
    get().setOfficeConfig({
      cliPath: nextCli,
      pythonVersion: res.pythonVersion,
      engines: res.engines,
    })
    if (!nextCli) {
      return { ok: false, message: '未检测到内置 Office CLI（office-cli.cmd）' }
    }
    return {
      ok: true,
      message: `Office CLI 已就绪（Python ${res.pythonVersion || '未知'}，引擎：${res.engines.join(' / ') || '基础文本'}）`,
    }
  },

  autoDetectComputerUse: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.computer) {
      return { ok: false, message: '仅桌面端 Mind.exe 支持检测 Computer Use 桌面操控 CLI' }
    }
    const cur = get().computer
    const res = await window.mindDesktop.computer.detect(cur.cliPath)
    const nextCli = res.cliPath || cur.cliPath.trim() || ''
    get().setComputerConfig({
      cliPath: nextCli,
      pythonVersion: res.pythonVersion,
      screenWidth: res.screenWidth,
      screenHeight: res.screenHeight,
      engines: res.engines,
    })
    if (!nextCli) {
      return { ok: false, message: '未检测到内置 Computer Use CLI（computer-cli.cmd）' }
    }
    const resLabel = res.screenWidth && res.screenHeight ? `${res.screenWidth}×${res.screenHeight}` : '未知分辨率'
    return {
      ok: true,
      message: `Computer Use CLI 已就绪（屏幕 ${resLabel}，Python ${res.pythonVersion || '未知'}）`,
    }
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

/** 当 Zotero MCP 插件开启时，构造注入给 Agent 的 Zotero MCP 上下文 */
export function buildZoteroAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['zotero-bridge']) return ''
  const { dataDir, mcpRegistered, mcpInstalled } = state.zotero
  if (!dataDir.trim() && !mcpRegistered && !mcpInstalled) return ''

  const lines = [
    `[Mind 插件：Zotero 文献库 MCP（zotero-mcp）已启用]`,
    `- 协议类型：标准 MCP Server（服务名：zotero，已在 ~/.gemini/config/mcp_config.json 注册，ZOTERO_LOCAL=true）`,
    dataDir ? `- Zotero 本地数据目录（含 zotero.sqlite 与 storage PDF）：${dataDir}` : '',
    `- 调用指引：请优先直接调用原生 zotero MCP 工具执行文献关键词/语义检索、列出合集与标签、读取条目元数据、提取 PDF 全文与高亮批注及笔记；无需再调用旧版 zotero-cli。`,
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

/** 当 Chrome 浏览器 MCP 插件开启时，构造注入给 Agent 的 Chrome DevTools MCP 上下文 */
export function buildBrowserAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['browser-bridge']) return ''
  const { connectionMode, cdpPort, mcpRegistered, mcpInstalled } = state.browser
  if (!mcpRegistered && !mcpInstalled) return ''

  const modeHint =
    connectionMode === 'cdp'
      ? `直连调试 Chrome（CDP http://127.0.0.1:${cdpPort}）`
      : '自动托管本机 Google Chrome（稳定版）'
  const lines = [
    `[Mind 插件：Chrome 浏览器 MCP（Google 官方 chrome-devtools-mcp）已启用]`,
    `- 协议类型：标准 MCP Server（服务名：chrome-devtools，已在 ~/.gemini/config/mcp_config.json 注册）`,
    `- 连接模式：${modeHint}`,
    `- 调用指引：需要打开网页、访问谷歌学术/搜索结果、点击表单、提取动态渲染页面内容或网页截图时，请优先直接调用原生 chrome-devtools MCP 工具；无需再调用旧版 browser-cli。`,
  ]
  return lines.join('\n')
}

/** 当微信与 QQ 插件开启时，构造注入给 Agent 的 Social CLI 上下文与审核安全规范 */
export function buildSocialAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['social-bridge']) return ''
  const { wechatExe, qqExe, cliPath, requireReviewBeforeSend } = state.social
  if (!cliPath.trim()) return ''

  const lines = [
    `[Mind 插件：微信与 QQ 联动 CLI 已启用]`,
    wechatExe ? `- 微信客户端路径：${wechatExe}` : '',
    qqExe ? `- QQ 客户端路径：${qqExe}` : '',
    `- Social CLI 命令（可直接通过终端调用，已内置 Win32 置顶与剪贴板粘贴发送）："${cliPath}"`,
    `- 常用子命令：status | open --app wechat|qq [--to <联系人>] | draft-create --app wechat|qq --to <联系人> [--text-file <UTF-8文本文件> | --text <正文>] [--file <附件路径>] | draft-list | draft-send <draftId> [--confirm] | draft-delete <draftId> | prepare --app wechat|qq --to <联系人> [--text-file <UTF-8文本文件>] [--file <附件路径>] | send --app wechat|qq --to <联系人> [--text-file <UTF-8文本文件>] [--file <附件路径>] --confirm`,
    `- 【中文防乱码规范】发送多行中文消息时，优先先将正文写入临时 UTF-8 .txt 文件再通过 --text-file <路径> 传给 social-cli，确保中文与换行 100% 准确无乱码。`,
    requireReviewBeforeSend
      ? `- 【强制审核规则】当前已开启「发送前人工审核」：在向任何微信/QQ 联系人或群聊发送消息或文件之前，必须先用 draft-create 创建草稿（或直接在对话里完整列出【软件、接收人、消息正文、附件路径】）请用户明确审核确认！未经用户明确回复“确认发送/发吧”之前，严禁调用带 --confirm 的发送命令（如需预填可只用 prepare 粘贴到输入框不按回车）。`
      : `- 提示：执行发送前仍建议简要告知用户接收人与发送内容。`,
  ].filter(Boolean)
  return lines.join('\n')
}

/** 当 Office 插件开启时，构造注入给 Agent 的 Office CLI 上下文 */
export function buildOfficeAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['office-bridge']) return ''
  const { cliPath, engines } = state.office
  if (!cliPath.trim()) return ''

  const lines = [
    `[Mind 插件：Office 与全格式文档 CLI 已启用]`,
    `- Office CLI 命令（可直接通过终端调用）："${cliPath}"`,
    engines.length > 0 ? `- 已就绪引擎：${engines.join('、')}` : '',
    `- Word (.docx)：word-read <路径> | word-create <路径> [--title 标题] --content-file <UTF-8.md> | word-append <路径> --content-file <UTF-8.md> | word-replace <路径> --find <旧> --replace <新>`,
    `- Excel (.xlsx)：excel-read <路径> [--sheet 名] | excel-create <路径> --data-file <UTF-8.json或.csv> | excel-append <路径> --row '[...]' | excel-set-cell <路径> --cell A1 --value 值`,
    `- PowerPoint (.pptx)：ppt-read <路径> | ppt-create <路径> --slides-file <UTF-8.json或---分页.md>`,
    `- PDF 与全格式文本：pdf-read <路径> [--pages 1-10] | text-read / text-write / text-append | open <路径>（用本机 Word/Excel/PPT 打开）`,
  ].filter(Boolean)
  return lines.join('\n')
}

/** 当 Computer Use 插件开启时，构造注入给 Agent 的桌面键鼠与视觉闭环操控上下文 */
export function buildComputerUseAgentContext(): string {
  const state = usePluginsStore.getState()
  if (!state.enabled['computer-use']) return ''
  const { cliPath, screenWidth, screenHeight } = state.computer
  if (!cliPath.trim()) return ''

  const resHint = screenWidth && screenHeight ? `${screenWidth}×${screenHeight} 物理像素（Per-Monitor DPI 1:1 对齐）` : 'Per-Monitor DPI 1:1 对齐'
  const lines = [
    `[Mind 插件：Computer Use 桌面鼠标键盘与屏幕视觉操控 CLI 已启用]`,
    `- Computer Use CLI 命令（可直接通过终端调用，已内置左上角 (0,0) 安全急停）："${cliPath}"`,
    `- 当前屏幕分辨率：${resHint}`,
    `- 屏幕感知子命令：status | screen-info | windows [--filter 关键词] | focus-window <标题或进程> | screenshot [--grid] [--grid-step 200] [--scale 0.75] [--window 标题] [--out 路径]`,
    `- 鼠标操控子命令：move <x> <y> [--duration 0.12] | click [x] [y] [--button left|right|middle] [--double] | drag <x1> <y1> <x2> <y2> | scroll <格数(正上负下)> [--x x --y y]`,
    `- 键盘操控子命令：type (--text <文本> | --text-file <UTF-8文件>) [--mode auto|clipboard|unicode] [--enter] | press <enter|esc|tab|backspace|up|down|left|right|win|f1..f12> | hotkey <ctrl+c|alt+tab|win+d|...> | wait <毫秒>`,
    `- 【视觉闭环操控标准流程（类 Skydive）】：当用户要求你操作任意桌面软件界面（点击按钮、填表、切窗口、操作第三方软件）时，先执行 \`screenshot --grid\` 截屏，再用你的看图/读文件工具读取返回的截图路径（位于 %LOCALAPPDATA%\\Mind\\computer-use\\，已自动挂载），对照图中黄色物理坐标网格确定精确 (x, y) 像素坐标，再执行 click / type / hotkey / scroll，关键步骤后可再次 screenshot 验证结果。`,
    `- 【优先高效原则】：若任务已有专用 CLI 插件（如 Obsidian/Zotero/NeoRead/Browser/Office/Social），优先使用专用 CLI 更快更稳；遇到没有专用 CLI 的任意 Windows 桌面软件或需要直接点按界面元素时，使用 Computer Use CLI 接管键鼠完成。`,
  ]
  return lines.join('\n')
}

/** 跨插件综合协同编排协议：教导 Agent 灵活串联多软件完成复杂端到端科研与工作任务 */
export function buildPluginSynergyContext(): string {
  const state = usePluginsStore.getState()
  const activeNames = [
    state.enabled['obsidian-bridge'] ? 'Obsidian 知识库' : null,
    state.enabled['zotero-bridge'] ? 'Zotero 文献库' : null,
    state.enabled['neoread-bridge'] ? 'NeoRead 精读库' : null,
    state.enabled['browser-bridge'] ? '浏览器/学术检索与下载' : null,
    state.enabled['office-bridge'] ? 'Office(Word/Excel/PPT/PDF)' : null,
    state.enabled['social-bridge'] ? '微信/QQ 社交联动' : null,
    state.enabled['computer-use'] ? 'Computer Use(屏幕视觉+鼠标键盘操控)' : null,
  ].filter(Boolean)

  if (activeNames.length < 2) return ''

  return [
    `[Mind 跨插件多软件协同编排准则]`,
    `你已被用户完全授权操控本机电脑及以下已启用的全部插件：${activeNames.join('、')}。`,
    `当用户的目标涉及多个环节时，请主动串联多个插件一站式完成，而不是只停留在口头建议：`,
    `1. 科研排障与文献闭环：先结合 Mind 项目/子项目卡点 → 用 chrome-devtools MCP 访问谷歌学术检索论文与开放 PDF → 下载 PDF 并用 zotero MCP 检索/整理文献与批注 → 用 office-cli pdf-read（或 neoread-cli）快速精读核心方法与公式 → 在 Obsidian 仓库中自动生成【表格化文献综述总表】+【每篇论文的独立精读 .md 笔记】并互相双链。`,
    `2. 汇报与成果交付闭环：从 Mind 进展 + Obsidian 笔记 + Zotero/NeoRead 数据汇总内容 → 用 office-cli 直接生成 Word 报告 / Excel 统计表 / PPT 组会幻灯片 → 若用户需要发给导师或同学，先用 social-cli draft-create 生成待审核草稿（含附件路径）请用户确认，确认后立即发出。`,
    `3. 效率优先：能并行或一条脚本完成的步骤尽量合并执行，减少无谓来回，直接交付落地结果与文件路径。`,
  ].join('\n')
}
