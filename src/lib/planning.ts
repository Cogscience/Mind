/** 学习规划页用的学期与月份定义 */

export interface SemesterDef {
  key: string
  label: string
  group: '硕士' | '博士'
  index: number
}

const CN_NUM = ['一', '二', '三', '四', '五']

const makeSemesters = (prefix: string, group: '硕士' | '博士', years: number): SemesterDef[] =>
  Array.from({ length: years }, (_, index) => [
    { key: `${prefix}${CN_NUM[index]}上`, label: `${prefix}${CN_NUM[index]}上`, group, index: index * 2 },
    { key: `${prefix}${CN_NUM[index]}下`, label: `${prefix}${CN_NUM[index]}下`, group, index: index * 2 + 1 },
  ]).flat()

export const SEMESTER_GROUPS: Array<{ group: '硕士' | '博士'; label: string; semesters: SemesterDef[] }> = [
  { group: '硕士', label: '硕士阶段', semesters: makeSemesters('研', '硕士', 3) },
  { group: '博士', label: '博士阶段', semesters: makeSemesters('博', '博士', 4) },
]

export const ALL_SEMESTERS: SemesterDef[] = SEMESTER_GROUPS.flatMap((group) => group.semesters)

export const MONTHS = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1,
  label: `${index + 1}月`,
}))

export const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`

export const YEAR_HALVES = [
  { half: 'H1' as const, label: '上半年', range: '1月 - 6月' },
  { half: 'H2' as const, label: '下半年', range: '7月 - 12月' },
]

export const yearHalfKey = (year: number, half: 'H1' | 'H2') => `${year}-${half}`

export function semesterSubtitle(semester: SemesterDef): string {
  const year = Math.floor(semester.index / 2) + 1
  return `${semester.group}第 ${year} 学年 · ${semester.index % 2 === 0 ? '上学期' : '下学期'}`
}
