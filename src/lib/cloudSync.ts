import { create } from 'zustand'
import type { WorkspaceData } from '../types'
import { useWorkspaceStore } from '../store/workspace'

export const CLOUD_SYNC_CONFIG_KEY = 'mind:cloud-sync-config:v1'
const LAST_SYNCED_AT_KEY = 'mind:cloud-last-synced-at:v1'

export interface CloudSyncConfig {
  url: string
  anonKey: string
  syncKey: string
  autoSync: boolean
}

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error'

interface CloudSyncStoreState {
  config: CloudSyncConfig
  status: CloudSyncStatus
  lastSyncedAt: string | null
  lastError: string | null
  setConfig: (patch: Partial<CloudSyncConfig>) => void
  clearConfig: () => void
  setStatus: (status: CloudSyncStatus, error?: string | null) => void
  setLastSyncedAt: (iso: string | null) => void
}

const DEFAULT_CONFIG: CloudSyncConfig = {
  url: '',
  anonKey: '',
  syncKey: '',
  autoSync: true,
}

function loadSavedConfig(): CloudSyncConfig {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_CONFIG_KEY)
    if (!raw) return DEFAULT_CONFIG
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>
    return {
      url: typeof parsed.url === 'string' ? parsed.url.trim().replace(/\/+$/, '') : '',
      anonKey: typeof parsed.anonKey === 'string' ? parsed.anonKey.trim() : '',
      syncKey: typeof parsed.syncKey === 'string' ? parsed.syncKey.trim() : '',
      autoSync: parsed.autoSync !== false,
    }
  } catch {
    return DEFAULT_CONFIG
  }
}

function saveConfigToStorage(config: CloudSyncConfig) {
  try {
    localStorage.setItem(CLOUD_SYNC_CONFIG_KEY, JSON.stringify(config))
  } catch {
    // Ignore storage errors
  }
}

function loadLastSyncedAt(): string | null {
  try {
    return localStorage.getItem(LAST_SYNCED_AT_KEY)
  } catch {
    return null
  }
}

export const useCloudSyncStore = create<CloudSyncStoreState>((set, get) => ({
  config: loadSavedConfig(),
  status: 'idle',
  lastSyncedAt: loadLastSyncedAt(),
  lastError: null,
  setConfig: (patch) => {
    const next: CloudSyncConfig = {
      ...get().config,
      ...patch,
    }
    next.url = next.url.trim().replace(/\/+$/, '')
    next.anonKey = next.anonKey.trim()
    next.syncKey = next.syncKey.trim()
    saveConfigToStorage(next)
    set({ config: next, lastError: null })
  },
  clearConfig: () => {
    saveConfigToStorage(DEFAULT_CONFIG)
    try {
      localStorage.removeItem(LAST_SYNCED_AT_KEY)
    } catch {
      // Ignore
    }
    set({ config: DEFAULT_CONFIG, status: 'idle', lastSyncedAt: null, lastError: null })
  },
  setStatus: (status, error = null) => set({ status, lastError: error }),
  setLastSyncedAt: (iso) => {
    try {
      if (iso) localStorage.setItem(LAST_SYNCED_AT_KEY, iso)
      else localStorage.removeItem(LAST_SYNCED_AT_KEY)
    } catch {
      // Ignore
    }
    set({ lastSyncedAt: iso })
  },
}))

export function isCloudSyncConfigured(config = useCloudSyncStore.getState().config): boolean {
  return Boolean(config.url && config.anonKey && config.syncKey)
}

/** 打包配置为单行口令，方便从电脑一键复制到手机粘贴 */
export function encodeSyncBundle(config: CloudSyncConfig): string {
  const json = JSON.stringify({ u: config.url, k: config.anonKey, s: config.syncKey })
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return `MIND-SYNC:${btoa(binary)}`
}

export function decodeSyncBundle(raw: string): Pick<CloudSyncConfig, 'url' | 'anonKey' | 'syncKey'> | null {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('MIND-SYNC:')) return null
  try {
    const binary = atob(trimmed.slice('MIND-SYNC:'.length))
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { u?: string; k?: string; s?: string }
    if (!parsed.u || !parsed.k || !parsed.s) return null
    return {
      url: String(parsed.u).trim().replace(/\/+$/, ''),
      anonKey: String(parsed.k).trim(),
      syncKey: String(parsed.s).trim(),
    }
  } catch {
    return null
  }
}

export const SUPABASE_SCHEMA_SQL = `-- 在 Supabase 控制台 -> SQL Editor 中运行一次即可
create table if not exists public.mind_workspaces (
  sync_key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.mind_note_bodies (
  sync_key text not null,
  note_id text not null,
  content_html text not null default '',
  updated_at timestamptz not null default now(),
  primary key (sync_key, note_id)
);

alter table public.mind_workspaces enable row level security;
alter table public.mind_note_bodies enable row level security;

grant all on table public.mind_workspaces to anon, authenticated;
grant all on table public.mind_note_bodies to anon, authenticated;

drop policy if exists "allow_all_mind_workspaces" on public.mind_workspaces;
create policy "allow_all_mind_workspaces" on public.mind_workspaces for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_mind_note_bodies" on public.mind_note_bodies;
create policy "allow_all_mind_note_bodies" on public.mind_note_bodies for all to anon, authenticated using (true) with check (true);`

/** 内部标志：从云端拉取写入本地时，暂时抑制自动回推 */
let suppressAutoPushUntil = 0
export function isAutoPushSuppressed(): boolean {
  return Date.now() < suppressAutoPushUntil
}

let inFlight: Promise<unknown> | null = null

function headersFor(config: CloudSyncConfig, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${config.anonKey}`,
    'Content-Type': 'application/json',
    ...extra,
  }
}

function collectWorkspaceForCloud(): { payload: WorkspaceData; noteBodies: Array<{ id: string; contentHtml: string }> } {
  const s = useWorkspaceStore.getState()
  const noteBodies = s.notes.map((n) => ({ id: n.id, contentHtml: n.contentHtml ?? '' }))
  const payload: WorkspaceData = {
    settings: s.settings,
    projects: s.projects,
    projectStages: s.projectStages,
    tasks: s.tasks,
    sessions: s.sessions,
    checkIns: s.checkIns,
    plans: s.plans,
    learningItems: s.learningItems,
    resources: s.resources,
    pomodoroSessions: s.pomodoroSessions,
    pomodoro: { ...s.pomodoro, status: 'idle', lastTickAt: null },
    taskFocusSessions: s.taskFocusSessions,
    taskFocusTimer: s.taskFocusTimer,
    reminders: s.reminders,
    notebooks: s.notebooks,
    notes: s.notes.map((n) => ({ ...n, contentHtml: '' })),
    planGoals: s.planGoals,
    weeklySummaries: s.weeklySummaries,
    monthlyProjectNotes: s.monthlyProjectNotes,
  }
  return { payload, noteBodies }
}

async function parseError(res: Response): Promise<string> {
  try {
    const text = await res.text()
    if (!text) return `HTTP ${res.status}`
    try {
      const json = JSON.parse(text) as { message?: string; hint?: string; details?: string }
      return json.message || json.details || json.hint || text.slice(0, 160)
    } catch {
      return text.slice(0, 160)
    }
  } catch {
    return `HTTP ${res.status}`
  }
}

export async function testCloudConnection(config = useCloudSyncStore.getState().config): Promise<{ ok: boolean; message: string; hasRemoteData?: boolean; remoteUpdatedAt?: string | null }> {
  if (!isCloudSyncConfigured(config)) {
    return { ok: false, message: '请先填写 Supabase URL、Anon Key 和个人同步口令' }
  }
  try {
    const endpoint = `${config.url}/rest/v1/mind_workspaces?select=sync_key,updated_at&sync_key=eq.${encodeURIComponent(config.syncKey)}`
    const res = await fetch(endpoint, { headers: headersFor(config) })
    if (!res.ok) {
      const err = await parseError(res)
      return { ok: false, message: `连接失败：${err}` }
    }
    const rows = (await res.json()) as Array<{ sync_key: string; updated_at: string }>
    if (rows.length > 0) {
      return {
        ok: true,
        message: '连接成功，云端已有同步记录',
        hasRemoteData: true,
        remoteUpdatedAt: rows[0].updated_at,
      }
    }
    return { ok: true, message: '连接成功，云端暂无数据（可点击「上传到云端」）', hasRemoteData: false, remoteUpdatedAt: null }
  } catch (error) {
    return { ok: false, message: `网络错误：${error instanceof Error ? error.message : String(error)}` }
  }
}

export async function pushToCloud(): Promise<{ ok: boolean; message: string }> {
  const store = useCloudSyncStore.getState()
  const { config } = store
  if (!isCloudSyncConfigured(config)) {
    return { ok: false, message: '尚未配置云端同步' }
  }
  if (inFlight) {
    await inFlight.catch(() => undefined)
  }

  const run = (async () => {
    store.setStatus('syncing', null)
    try {
      const now = new Date().toISOString()
      const { payload, noteBodies } = collectWorkspaceForCloud()

      // 1. 上传主工作台数据（不含大体积笔记正文）
      const wsRes = await fetch(`${config.url}/rest/v1/mind_workspaces?on_conflict=sync_key`, {
        method: 'POST',
        headers: headersFor(config, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{ sync_key: config.syncKey, payload, updated_at: now }]),
      })
      if (!wsRes.ok) {
        throw new Error(await parseError(wsRes))
      }

      // 2. 分篇上传笔记正文与内嵌图片（支持大体积笔记）
      for (const note of noteBodies) {
        const bodyRes = await fetch(`${config.url}/rest/v1/mind_note_bodies?on_conflict=sync_key,note_id`, {
          method: 'POST',
          headers: headersFor(config, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify([
            {
              sync_key: config.syncKey,
              note_id: note.id,
              content_html: note.contentHtml,
              updated_at: now,
            },
          ]),
        })
        if (!bodyRes.ok) {
          throw new Error(`笔记同步失败：${await parseError(bodyRes)}`)
        }
      }

      store.setLastSyncedAt(now)
      store.setStatus('synced', null)
      return { ok: true, message: '已上传同步至云端' }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      store.setStatus('error', msg)
      return { ok: false, message: `上传失败：${msg}` }
    } finally {
      inFlight = null
    }
  })()

  inFlight = run
  return run
}

export async function pullFromCloud(force = false): Promise<{ ok: boolean; updated: boolean; message: string }> {
  const store = useCloudSyncStore.getState()
  const { config } = store
  if (!isCloudSyncConfigured(config)) {
    return { ok: false, updated: false, message: '尚未配置云端同步' }
  }
  if (inFlight) {
    await inFlight.catch(() => undefined)
  }

  const run = (async () => {
    store.setStatus('syncing', null)
    try {
      const wsEndpoint = `${config.url}/rest/v1/mind_workspaces?select=payload,updated_at&sync_key=eq.${encodeURIComponent(config.syncKey)}`
      const wsRes = await fetch(wsEndpoint, { headers: headersFor(config) })
      if (!wsRes.ok) {
        throw new Error(await parseError(wsRes))
      }
      const rows = (await wsRes.json()) as Array<{ payload: WorkspaceData; updated_at: string }>
      if (rows.length === 0) {
        store.setStatus('idle', null)
        return { ok: true, updated: false, message: '云端暂无数据' }
      }

      const remote = rows[0]
      const localLast = useCloudSyncStore.getState().lastSyncedAt
      if (!force && localLast && new Date(remote.updated_at).getTime() <= new Date(localLast).getTime()) {
        store.setStatus('synced', null)
        return { ok: true, updated: false, message: '本地已是最新数据' }
      }

      const bodiesEndpoint = `${config.url}/rest/v1/mind_note_bodies?select=note_id,content_html&sync_key=eq.${encodeURIComponent(config.syncKey)}`
      const bodiesRes = await fetch(bodiesEndpoint, { headers: headersFor(config) })
      if (!bodiesRes.ok) {
        throw new Error(`拉取笔记正文失败：${await parseError(bodiesRes)}`)
      }
      const bodyRows = (await bodiesRes.json()) as Array<{ note_id: string; content_html: string }>
      const bodyMap = new Map(bodyRows.map((row) => [row.note_id, row.content_html ?? '']))

      const mergedPayload: WorkspaceData = {
        ...remote.payload,
        notes: (remote.payload.notes ?? []).map((note) => ({
          ...note,
          contentHtml: bodyMap.get(note.id) ?? note.contentHtml ?? '',
        })),
      }

      suppressAutoPushUntil = Date.now() + 3500
      useWorkspaceStore.getState().applyCloudSnapshot(mergedPayload)
      store.setLastSyncedAt(remote.updated_at)
      store.setStatus('synced', null)
      return { ok: true, updated: true, message: '已从云端拉取最新数据' }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      store.setStatus('error', msg)
      return { ok: false, updated: false, message: `拉取失败：${msg}` }
    } finally {
      inFlight = null
    }
  })()

  inFlight = run
  return run
}
