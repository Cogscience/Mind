const DATABASE_NAME = 'mind-note-bodies'
const DATABASE_VERSION = 1
const STORE_NAME = 'bodies'

export const NOTE_BODY_LIMIT_BYTES = 200 * 1024 * 1024

let databasePromise: Promise<IDBDatabase> | null = null
const pendingWrites = new Map<string, Promise<void>>()

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('当前环境不支持 IndexedDB'))
  }

  if (databasePromise) return databasePromise

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => false)
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error ?? new Error('无法打开笔记数据库'))
    request.onblocked = () => reject(new Error('笔记数据库被其他窗口占用'))
  })

  return databasePromise
}

export function noteBodyBytes(value: string): number {
  return new Blob([value]).size
}

export function isNoteBodyWithinLimit(value: string): boolean {
  return noteBodyBytes(value) <= NOTE_BODY_LIMIT_BYTES
}

export async function loadAllNoteBodies(): Promise<Record<string, string>> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const keysRequest = store.getAllKeys()
    const valuesRequest = store.getAll()
    transaction.oncomplete = () => {
      const result: Record<string, string> = {}
      keysRequest.result.forEach((key, index) => {
        if (typeof key === 'string') result[key] = String(valuesRequest.result[index] ?? '')
      })
      resolve(result)
    }
    transaction.onerror = () => reject(transaction.error ?? new Error('无法读取笔记正文'))
    transaction.onabort = () => reject(transaction.error ?? new Error('读取笔记正文已取消'))
  })
}

async function writeNoteBody(id: string, contentHtml: string): Promise<void> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(contentHtml, id)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('无法保存笔记正文'))
    transaction.onabort = () => reject(transaction.error ?? new Error('保存笔记正文已取消'))
  })
}

export function saveNoteBody(id: string, contentHtml: string): Promise<void> {
  const previous = pendingWrites.get(id) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(() => writeNoteBody(id, contentHtml))
  pendingWrites.set(id, next)
  next.then(
    () => {
      if (pendingWrites.get(id) === next) pendingWrites.delete(id)
    },
    () => {
      if (pendingWrites.get(id) === next) pendingWrites.delete(id)
    },
  )
  return next
}

export async function deleteNoteBodies(ids: Iterable<string>): Promise<void> {
  const uniqueIds = [...new Set(ids)]
  if (uniqueIds.length === 0) return
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    uniqueIds.forEach((id) => store.delete(id))
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('无法删除笔记正文'))
    transaction.onabort = () => reject(transaction.error ?? new Error('删除笔记正文已取消'))
  })
}

export async function clearNoteBodies(): Promise<void> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).clear()
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('无法清空笔记正文'))
    transaction.onabort = () => reject(transaction.error ?? new Error('清空笔记正文已取消'))
  })
}
