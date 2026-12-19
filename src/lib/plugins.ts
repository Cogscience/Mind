import { create } from 'zustand'
import { isDesktopHost } from './desktopBridge'

export type MindPluginId = 'quota-monitor' | 'obsidian-bridge'

export interface ObsidianPluginConfig {
  vaultPath: string
  vaultName: string
  cliPath: string
  topFolders: string[]
}

export interface MindPluginsStateData {
  enabled: Record<MindPluginId, boolean>
  obsidian: ObsidianPluginConfig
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
      '在 AI 页面提供一键跳转打开 Obsidian 与「检索知识库」快捷指令',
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
    },
    obsidian: {
      vaultPath: '',
      vaultName: '',
      cliPath: '',
      topFolders: [],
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
  autoDetectObsidian: () => Promise<{ ok: boolean; message: string }>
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
    }
    savePluginsData(updated)
    set({ enabled: updated.enabled })
  },

  setObsidianConfig: (patch) => {
    const cur = get()
    const nextObsidian = { ...cur.obsidian, ...patch }
    const updated: MindPluginsStateData = {
      enabled: cur.enabled,
      obsidian: nextObsidian,
    }
    savePluginsData(updated)
    set({ obsidian: nextObsidian })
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
