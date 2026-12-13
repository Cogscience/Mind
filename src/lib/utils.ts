import type { Priority, ReminderType, SlotId, TaskStatus } from '../types'
import type { AccentTheme } from '../types'

/** 可选的强调色主题（按钮 / 选中导航 / 进度条等会跟着变） */
export const ACCENT_THEMES: Array<{ key: AccentTheme; label: string; hex: string; darkHex: string; soft: string }> = [
  { key: 'navy', label: '藏青', hex: '#1a2b4a', darkHex: '#3b82f6', soft: '#eef2f8' },
  { key: 'indigo', label: '靛蓝', hex: '#3f46b5', darkHex: '#6366f1', soft: '#eef0fd' },
  { key: 'violet', label: '紫罗兰', hex: '#574a8a', darkHex: '#8b5cf6', soft: '#f1eefb' },
  { key: 'fuchsia', label: '霓虹紫', hex: '#9c279b', darkHex: '#d946ef', soft: '#faebfa' },
  { key: 'pink', label: '樱花粉', hex: '#b8326a', darkHex: '#ec4899', soft: '#fcebf3' },
  { key: 'rose', label: '玫瑰', hex: '#8f3f45', darkHex: '#f43f5e', soft: '#fbeceb' },
  { key: 'crimson', label: '绯红', hex: '#b53030', darkHex: '#ef4444', soft: '#fdecec' },
  { key: 'orange', label: '落日橙', hex: '#c2541a', darkHex: '#f97316', soft: '#fef1e8' },
  { key: 'gold', label: '琥珀', hex: '#8a6a12', darkHex: '#f59e0b', soft: '#fbf4e0' },
  { key: 'lime', label: '青柠', hex: '#4d7c0f', darkHex: '#84cc16', soft: '#f0f9e4' },
  { key: 'emerald', label: '翡翠绿', hex: '#0f7655', darkHex: '#10b981', soft: '#e8f7f1' },
  { key: 'teal', label: '青绿', hex: '#1f6a5f', darkHex: '#14b8a6', soft: '#e9f6f3' },
  { key: 'cyan', label: '湖青', hex: '#0e7490', darkHex: '#06b6d4', soft: '#e8f7fa' },
  { key: 'sky', label: '天蓝', hex: '#255f85', darkHex: '#0ea5e9', soft: '#eaf3f9' },
]

/** 极简 className 合并 */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/** 生成 id（无需后端，本地唯一即可） */
export function uid(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}_${rand}`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  low: '低',
  medium: '中',
  high: '高',
}

export const PRIORITY_TONE: Record<Priority, string> = {
  low: 'border-navy-200 bg-navy-50 text-navy-600 dark:border-ink-700 dark:bg-ink-900/40 dark:text-ink-200',
  medium: 'border-gold-200 bg-gold-50 text-gold-700 dark:border-gold-800 dark:bg-gold-900/30 dark:text-gold-200',
  high: 'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
}

export const PRIORITY_DOT: Record<Priority, string> = {
  low: 'bg-navy-300',
  medium: 'bg-gold-400',
  high: 'bg-danger-400',
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: '待办',
  in_progress: '进行中',
  done: '已完成',
  skipped: '已跳过',
}

export const STATUS_TONE: Record<TaskStatus, string> = {
  todo: 'border-navy-200 bg-navy-50 text-navy-600 dark:border-ink-700 dark:bg-ink-900/40 dark:text-ink-200',
  in_progress: 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200',
  done: 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200',
  skipped: 'border-navy-200 bg-navy-100 text-navy-500 dark:border-ink-700 dark:bg-ink-900/40 dark:text-ink-300',
}

export const SESSION_STATUS_LABEL: Record<'idle' | 'active' | 'done' | 'skipped', string> = {
  idle: '未开始',
  active: '进行中',
  done: '已完成',
  skipped: '跳过',
}

export const SESSION_STATUS_DOT: Record<'idle' | 'active' | 'done' | 'skipped', string> = {
  idle: 'bg-navy-200 dark:bg-ink-700',
  active: 'bg-gold-400',
  done: 'bg-accent-500',
  skipped: 'bg-danger-300',
}

/**
 * 项目配色：预设键 → 类名 + 代表色（hex）。
 * 项目的 color 字段既能存这里的键，也能存用户自选的十六进制颜色（见 resolveProjectColor）。
 */
export const PROJECT_COLORS: Record<string, { dot: string; chip: string; bar: string; hex: string }> = {
  navy: {
    dot: 'bg-navy-600',
    chip: 'border-navy-200 bg-navy-50 text-navy-700 dark:border-ink-700 dark:bg-ink-900/40 dark:text-ink-200',
    bar: 'bg-navy-600',
    hex: '#253a61',
  },
  teal: {
    dot: 'bg-accent-500',
    chip: 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200',
    bar: 'bg-accent-500',
    hex: '#2f9e8f',
  },
  gold: {
    dot: 'bg-gold-400',
    chip: 'border-gold-200 bg-gold-50 text-gold-700 dark:border-gold-800 dark:bg-gold-900/30 dark:text-gold-200',
    bar: 'bg-gold-400',
    hex: '#d0a72f',
  },
  rose: {
    dot: 'bg-danger-400',
    chip: 'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
    bar: 'bg-danger-400',
    hex: '#c25c60',
  },
  slate: {
    dot: 'bg-navy-400',
    chip: 'border-navy-200 bg-white text-navy-600 dark:border-ink-700 dark:bg-ink-900/60 dark:text-ink-200',
    bar: 'bg-navy-400',
    hex: '#6b83ad',
  },
  violet: {
    dot: 'bg-violet-500',
    chip: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-900/30 dark:text-violet-200',
    bar: 'bg-violet-500',
    hex: '#7c5cff',
  },
  sky: {
    dot: 'bg-sky-500',
    chip: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-900/30 dark:text-sky-200',
    bar: 'bg-sky-500',
    hex: '#2f9ee0',
  },
  emerald: {
    dot: 'bg-emerald-500',
    chip: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200',
    bar: 'bg-emerald-500',
    hex: '#2f9e6a',
  },
  amber: {
    dot: 'bg-amber-500',
    chip: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-200',
    bar: 'bg-amber-500',
    hex: '#e08a2b',
  },
  pink: {
    dot: 'bg-pink-500',
    chip: 'border-pink-200 bg-pink-50 text-pink-700 dark:border-pink-800 dark:bg-pink-900/30 dark:text-pink-200',
    bar: 'bg-pink-500',
    hex: '#d1609b',
  },
}

export function projectColor(key: string | undefined) {
  return PROJECT_COLORS[key ?? 'navy'] ?? PROJECT_COLORS.navy
}

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

export function isHexColor(value?: string | null): boolean {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim())
}

/** 给十六进制颜色叠一个透明通道（例如 withAlpha('#2f9e8f', '2e') → '#2f9e8f2e'） */
export function withAlpha(hex: string, alphaHex: string): string {
  const value = hex.trim()
  if (!isHexColor(value)) return value
  if (value.length === 4) {
    const [, r, g, b] = value
    return `#${r}${r}${g}${g}${b}${b}${alphaHex}`
  }
  return `${value}${alphaHex}`
}

export interface ResolvedProjectColor {
  /** 预设键，或自定义色的标记 'custom' */
  key: string
  hex: string
  chipClass: string
  /** 自定义色时为空字符串，改用 style 上色 */
  barClass: string
  custom: boolean
}

/** 把项目的 color 字段（预设键或任意 hex）解析成可用的颜色与样式类名 */
export function resolveProjectColor(color?: string | null): ResolvedProjectColor {
  const value = (color ?? '').trim()
  const preset = PROJECT_COLORS[value]
  if (preset) {
    return { key: value, hex: preset.hex, chipClass: preset.chip, barClass: preset.bar, custom: false }
  }
  if (isHexColor(value)) {
    return {
      key: 'custom',
      hex: value,
      chipClass: 'border-navy-100 bg-white text-navy-600 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300',
      barClass: '',
      custom: true,
    }
  }
  return {
    key: 'navy',
    hex: PROJECT_COLORS.navy.hex,
    chipClass: PROJECT_COLORS.navy.chip,
    barClass: PROJECT_COLORS.navy.bar,
    custom: false,
  }
}

export const CATEGORY_TONES: Record<string, string> = {
  数据库: 'border-navy-200 bg-navy-50 text-navy-700 dark:border-ink-700 dark:bg-ink-900/40 dark:text-ink-200',
  预印本: 'border-gold-200 bg-gold-50 text-gold-700 dark:border-gold-800 dark:bg-gold-900/30 dark:text-gold-200',
  脑成像: 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200',
  心理学: 'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
  写作工具: 'border-navy-200 bg-navy-100 text-navy-700 dark:border-ink-700 dark:bg-ink-900/40 dark:text-ink-200',
  统计工具: 'border-accent-200 bg-white text-accent-700 dark:border-accent-800 dark:bg-ink-900/40 dark:text-accent-200',
}

/** 自定义分类用中性色调，预置分类用专属色调 */
export const DEFAULT_CATEGORY_TONE =
  'border-navy-200 bg-white text-navy-600 dark:border-ink-700 dark:bg-ink-900/60 dark:text-ink-200'

export function categoryTone(category: string): string {
  return CATEGORY_TONES[category] ?? DEFAULT_CATEGORY_TONE
}

/** 提醒类型配色：学习=红、科研=紫、活动=蓝、运动=黄 */
export const REMINDER_TYPE_TONE: Record<string, string> = {
  study: 'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-800 dark:bg-danger-900/30 dark:text-danger-200',
  research: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-900/30 dark:text-violet-200',
  activity: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-900/30 dark:text-sky-200',
  sport: 'border-gold-200 bg-gold-50 text-gold-700 dark:border-gold-800 dark:bg-gold-900/30 dark:text-gold-200',
}

export const REMINDER_TYPE_DOT: Record<string, string> = {
  study: 'bg-danger-400',
  research: 'bg-violet-400',
  activity: 'bg-sky-400',
  sport: 'bg-gold-400',
}

export function reminderTone(type: string): string {
  return REMINDER_TYPE_TONE[type] ?? 'border-navy-200 bg-white text-navy-600 dark:border-ink-700 dark:bg-ink-900'
}

/** 旧版本提醒类型 → 新类型（学习 / 科研 / 活动 / 运动） */
export function migrateReminderType(type: string | undefined): ReminderType {
  switch (type) {
    case 'study':
    case 'research':
    case 'activity':
    case 'sport':
      return type
    case 'submission':
    case 'meeting':
    case 'experiment':
    case 'milestone':
      return 'research'
    default:
      return 'activity'
  }
}

export const SLOT_TONES: Record<SlotId, string> = {
  allday: 'bg-navy-50 border-navy-100 dark:bg-ink-900/40 dark:border-ink-800',
  morning: 'bg-gold-50 border-gold-100 dark:bg-gold-900/20 dark:border-gold-900/40',
  afternoon: 'bg-accent-50 border-accent-100 dark:bg-accent-900/20 dark:border-accent-900/40',
  evening: 'bg-navy-50 border-navy-100 dark:bg-ink-900/40 dark:border-ink-800',
}

/** 安全解析 JSON（导入数据用） */
export function safeParseJSON<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

export function downloadFile(filename: string, content: string, type = 'application/json') {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export function percent(done: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((done / total) * 100)
}

/**
 * 合并「用户维护的分类列表」与「资源实际使用的分类」，去重且保持稳定顺序。
 * 纯函数：组件里请配合 useMemo 使用，不要直接当作 zustand 选择器
 * （每次返回新数组会导致无限重渲染）。
 */
export function mergeResourceCategories(
  categories: string[],
  resources: Array<{ category: string }>,
): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  const push = (value: string) => {
    const name = value.trim()
    if (!name || seen.has(name)) return
    seen.add(name)
    result.push(name)
  }
  categories.forEach(push)
  resources.forEach((resource) => push(resource.category))
  return result
}

