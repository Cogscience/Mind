/**
 * 数据层抽象
 * ---------------------------------------------------------------
 * UI 与状态管理只认 PersistenceAdapter 接口，不直接触碰 localStorage。
 * 想换成 Supabase / SQLite / IndexedDB 时，只需要实现同一个接口，
 * 然后在 src/data/index.ts 里替换导出的 adapter 即可，业务代码零改动。
 */

export const STORAGE_KEY = 'mind:v1'

/**
 * 早期版本（PhD Workspace）使用的键名。
 * 读取时如果新键为空会自动把旧数据迁移过来，改名不会让已有记录看起来「消失」。
 */
export const LEGACY_STORAGE_KEYS = ['phd-workspace:v1']

export interface PersistenceAdapter {
  /** 展示给用户看的名字，例如「浏览器 localStorage」 */
  readonly label: string
  /** 是否支持在当前环境使用 */
  isAvailable(): boolean
  load(): Promise<string | null>
  save(data: string): Promise<void>
  clear(): Promise<void>
  /** 粗略估算已占用体积（字节） */
  size(): number
}

class LocalStorageAdapter implements PersistenceAdapter {
  readonly label = '浏览器 localStorage'

  constructor(
    private key: string = STORAGE_KEY,
    private legacyKeys: string[] = LEGACY_STORAGE_KEYS,
  ) {}

  isAvailable(): boolean {
    try {
      return typeof window !== 'undefined' && !!window.localStorage
    } catch {
      return false
    }
  }

  async load(): Promise<string | null> {
    if (!this.isAvailable()) return null
    const current = window.localStorage.getItem(this.key)
    if (current !== null) return current
    for (const legacy of this.legacyKeys) {
      const value = window.localStorage.getItem(legacy)
      if (value !== null) {
        window.localStorage.setItem(this.key, value)
        return value
      }
    }
    return null
  }

  async save(data: string): Promise<void> {
    if (!this.isAvailable()) return
    window.localStorage.setItem(this.key, data)
  }

  async clear(): Promise<void> {
    if (!this.isAvailable()) return
    window.localStorage.removeItem(this.key)
  }

  size(): number {
    if (!this.isAvailable()) return 0
    return (window.localStorage.getItem(this.key) ?? '').length * 2
  }
}

/** 内存适配器：SSR / 隐私模式下的兜底，刷新即丢失但不报错 */
class MemoryAdapter implements PersistenceAdapter {
  readonly label = '内存（临时）'
  private cache: string | null = null

  isAvailable(): boolean {
    return true
  }
  async load(): Promise<string | null> {
    return this.cache
  }
  async save(data: string): Promise<void> {
    this.cache = data
  }
  async clear(): Promise<void> {
    this.cache = null
  }
  size(): number {
    return (this.cache ?? '').length * 2
  }
}

/*
 * ---------------- 未来扩展示例（保持接口一致即可） ----------------
 *
 * class SupabaseAdapter implements PersistenceAdapter {
 *   readonly label = 'Supabase'
 *   constructor(private client: SupabaseClient, private userId: string) {}
 *   isAvailable() { return true }
 *   async load() {
 *     const { data } = await this.client
 *       .from('workspace_snapshots')
 *       .select('payload')
 *       .eq('user_id', this.userId)
 *       .maybeSingle()
 *     return data ? JSON.stringify(data.payload) : null
 *   }
 *   async save(payload: string) {
 *     await this.client.from('workspace_snapshots').upsert({
 *       user_id: this.userId,
 *       payload: JSON.parse(payload),
 *       updated_at: new Date().toISOString(),
 *     })
 *   }
 *   async clear() {
 *     await this.client.from('workspace_snapshots').delete().eq('user_id', this.userId)
 *   }
 *   size() { return 0 }
 * }
 *
 * class IndexedDBAdapter implements PersistenceAdapter { ... }
 * class SqliteAdapter implements PersistenceAdapter { ... }
 */

const local = new LocalStorageAdapter()

/** 当前生效的持久化适配器（后续切云端只改这一行） */
export const persistenceAdapter: PersistenceAdapter = local.isAvailable() ? local : new MemoryAdapter()

export { LocalStorageAdapter, MemoryAdapter }
