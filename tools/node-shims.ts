/**
 * 在 Node 中运行数据层自检所需的最小浏览器环境替身。
 * 必须在其他 import 之前被求值（写在 store-check.ts 的第一个 import 位置）。
 */
class FakeClassList {
  private set = new Set<string>()
  add(...names: string[]) {
    names.forEach((n) => this.set.add(n))
  }
  remove(...names: string[]) {
    names.forEach((n) => this.set.delete(n))
  }
  toggle(name: string, force?: boolean) {
    const shouldAdd = force ?? !this.set.has(name)
    if (shouldAdd) this.set.add(name)
    else this.set.delete(name)
    return shouldAdd
  }
  contains(name: string) {
    return this.set.has(name)
  }
}

const store = new Map<string, string>()

const fakeWindow = {
  localStorage: {
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  },
  setTimeout: ((handler: () => void, timeout?: number) => globalThis.setTimeout(handler, timeout)) as unknown as typeof setTimeout,
  clearTimeout: globalThis.clearTimeout,
}

const g = globalThis as unknown as Record<string, unknown>

if (!g.window) g.window = fakeWindow
if (!g.document) {
  g.document = { documentElement: { classList: new FakeClassList() } }
}
if (!g.localStorage) g.localStorage = fakeWindow.localStorage

export {}
