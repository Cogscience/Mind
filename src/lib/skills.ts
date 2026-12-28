import { create } from 'zustand'
import { isDesktopHost, type LocalSkillFileItem } from './desktopBridge'

export type MindSkillSource = 'builtin' | 'local' | 'custom'

export interface MindSkill {
  /** 斜杠调用名（不含 /），如 daily-plan、mind-paper-pipeline */
  id: string
  /** 显示标题 */
  name: string
  /** 一句话简介（在 / 菜单和折叠行里展示） */
  tagline: string
  /** 详细功能介绍（展开后展示） */
  description: string
  /** 核心流程 / 能力要点 */
  features: string[]
  /** 分类标签，如 科研文献 / 规划自律 / 汇报沟通 / 本机 Skill */
  category: string
  /** 来源：内置 / 扫描自本机 ~/.gemini/config/skills / Mind 内自定义 */
  source: MindSkillSource
  /** 触发该 Skill 时自动注入给 Agent / AI 的详细执行指令 */
  instructions: string
  /** 本机 SKILL.md 路径（仅 local） */
  filePath?: string
  /** 版本号 */
  version?: string
}

export const BUILTIN_MIND_SKILLS: MindSkill[] = [
  {
    id: 'daily-plan',
    name: '今日排期与时间块规划',
    tagline: '结合今日任务、截止压力与专注习惯，一键排出可执行时间块',
    version: '1.0.0',
    category: '规划自律',
    source: 'builtin',
    description:
      '自动读取 Mind 中的今日任务、临近截止子项目以及近期专注时长分布，帮你按上午 / 下午 / 晚上排出张弛有度的时间块计划，并明确每段的核心产出与防拖延切入点。',
    features: [
      '自动识别高优先级与 7 天内即将截止的子项目/任务，避免临期扎堆',
      '按照深度工作（科研/编程/写作）与轻任务交替原则安排上午、下午与晚上时段',
      '给出每项任务的具体第一步行动与预估专注番茄时长',
    ],
    instructions: [
      '请执行「今日排期与时间块规划」Skill：',
      '1. 结合 Mind 实时上下文中的今日任务、逾期项、临近截止日期的子项目以及本周专注习惯，梳理今日必须推进的 Top 3 核心任务。',
      '2. 按「全天 / 上午 (08:00-12:00) / 下午 (13:00-18:00) / 晚上 (19:00-23:00)」输出清晰可执行的时间块排期表，标明每块的目标、预估耗时与最小启动动作。',
      '3. 若用户补充了额外约束（如临时开会、精力状态），优先围绕用户的约束动态调整。',
    ].join('\n'),
  },
  {
    id: 'project-diagnose',
    name: '项目卡点诊断与文献破局',
    tagline: '定位项目滞后环节，并联动学术检索与知识库给出破局方案',
    version: '1.0.0',
    category: '科研协作',
    source: 'builtin',
    description:
      '对 Mind 中所有项目与子项目进行进度体检，精准找出进度滞后或临近截止的卡点；若涉及科研技术难题，主动联动浏览器学术检索、Zotero、Obsidian 形成可落地的破局行动清单。',
    features: [
      '逐项对照时间进度与任务完成率，高亮最紧迫或严重滞后的子项目',
      '针对具体科研/技术卡点，自动拆解为 2~3 个可验证的小步实验或调研动作',
      '若用户指定某个卡点，可直接串联学术检索与 Obsidian 笔记沉淀解决方案',
    ],
    instructions: [
      '请执行「项目卡点诊断与文献破局」Skill：',
      '1. 基于 Mind 实时项目数据，找出进度落后于时间线或最临近截止日期的子项目与任务。',
      '2. 分析卡点成因，并给出按优先级排序的 3 条可立即执行的破局动作。',
      '3. 如果用户描述了具体科研方法/技术卡点，请主动调用 chrome-devtools MCP / zotero MCP / Obsidian 插件检索最新文献与已有笔记，直接给出带参考文献依据的技术解决路径。',
    ].join('\n'),
  },
  {
    id: 'paper-reading',
    name: '论文精读与 Obsidian 笔记沉淀',
    tagline: '拆解论文核心问题、方法与图表，自动生成结构化中文精读笔记',
    version: '1.0.0',
    category: '科研文献',
    source: 'builtin',
    description:
      '针对用户指定的论文（本地 PDF、Zotero 条目、NeoRead 文档或论文标题），自动提取全文核心内容，按科研精读框架输出中文深度解读，并可直接写入 Obsidian 知识库形成双链笔记。',
    features: [
      '自动提取研究背景、核心科学问题、实验范式/数据方法、关键发现与局限性',
      '支持结合 Zotero / NeoRead / Office PDF CLI 直接读取本地 PDF 原文',
      '可一键写入 Obsidian 指定目录并按文献总表规范补全元数据',
    ],
    instructions: [
      '请执行「论文精读与 Obsidian 笔记沉淀」Skill：',
      '1. 若用户提供了论文标题、DOI、本地 PDF 路径或 Zotero/NeoRead 文献名，优先使用已启用的 zotero MCP / neoread-cli / office-cli pdf-read / chrome-devtools MCP 获取原文内容。',
      '2. 按以下结构输出严谨的中文精读框架：【核心一句话总结】【科学问题与创新点】【实验设计与方法细节】【核心结果与关键图表解读】【局限性与对当前课题的启发】。',
      '3. 若用户要求写入 Obsidian，请先读取其仓库中已有精读笔记的格式规范，再直接写入对应的 Markdown 文件并汇报路径。',
    ].join('\n'),
  },
  {
    id: 'weekly-review',
    name: '本周复盘与科研周报',
    tagline: '汇总本周完成率、专注时长与项目推进，一键起草周报与下周计划',
    version: '1.0.0',
    category: '规划自律',
    source: 'builtin',
    description:
      '基于 Mind 本周任务完成情况、每日专注时长与各项目推进记录，自动生成结构化的个人复盘报告或可直接发给导师的科研进展周报。',
    features: [
      '自动汇总本周任务完成率、累计专注时长与日均专注水平',
      '按项目维度提炼本周核心产出、遗留卡点与下周 Top 3 推进重点',
      '支持一键导出为 Word/Markdown，或配合微信插件生成待审核周报草稿',
    ],
    instructions: [
      '请执行「本周复盘与科研周报」Skill：',
      '1. 汇总 Mind 上下文中的本周任务完成率、专注时长与各项目/子项目进展变化。',
      '2. 输出包含【本周核心进展】【专注与效率分析】【遇到的问题与卡点】【下周重点计划】四部分的清晰周报。',
      '3. 若用户需要导出 Word 文档或通过微信发给导师/同学，按用户要求继续调用 office-cli 或 social-cli（先审后发）。',
    ].join('\n'),
  },
  {
    id: 'group-ppt',
    name: '组会汇报 PPT 一键生成',
    tagline: '整合项目进展、笔记与文献要点，直接生成 16:9 组会演示文稿',
    version: '1.0.0',
    category: '汇报沟通',
    source: 'builtin',
    description:
      '自动汇总 Mind 项目进度、Obsidian 笔记与近期精读文献要点，规划清晰的组会汇报大纲，并直接调用 Office CLI 生成排版规范的 16:9 PowerPoint (.pptx) 文件。',
    features: [
      '自动设计封面、研究背景/进度总览、核心方法/实验结果、问题讨论与下步计划页面',
      '直接调用 office-cli ppt-create 生成真实可编辑的 .pptx 文件',
      '生成后可自动用本机 PowerPoint 打开预览',
    ],
    instructions: [
      '请执行「组会汇报 PPT 一键生成」Skill：',
      '1. 结合 Mind 项目进展、用户指定主题以及 Obsidian/Zotero 中的相关笔记与文献，先规划 6~10 页精炼的组会 PPT 分页内容（每页控制在 3~5 条核心要点，拒绝大段文字堆砌）。',
      '2. 将分页大纲保存为临时 UTF-8 文件，直接调用 office-cli.cmd ppt-create 在工作区生成 .pptx 文件。',
      '3. 生成完毕后向用户汇报 .pptx 完整路径与每页摘要。',
    ].join('\n'),
  },
  {
    id: 'wechat-brief',
    name: '日程与进展整理发微信',
    tagline: '将今日计划或项目进度整理为得体消息，先审后发给微信/QQ 联系人',
    version: '1.0.0',
    category: '汇报沟通',
    source: 'builtin',
    description:
      '一键从 Mind 读取明日/今日日程或指定项目进展，整理成简洁清晰的中文汇报文案，并调用微信/QQ 插件创建待审核草稿，经你确认后立即发送。',
    features: [
      '自动根据对象（导师 / 课题组 / 自己）调整措辞风格，简洁明了',
      '严格遵循「先审后发」安全规则：先展示接收人、正文与附件，确认后才发出',
      '支持附带本地 Word / PPT / PDF 文件一并发送',
    ],
    instructions: [
      '请执行「日程与进展整理发微信」Skill：',
      '1. 根据 Mind 实时上下文整理用户指定的日程、任务或项目进展文案，排版清晰精炼。',
      '2. 使用 social-cli.cmd 的 draft-create（或先将正文写入临时 UTF-8 文本文件后通过 --text-file 传入）创建待审核草稿。',
      '3. 在对话中完整展示【软件、接收人、正文、附件】，等待用户明确回复“确认发送”后再执行发送。',
    ].join('\n'),
  },
]

const SKILLS_STORAGE_KEY = 'mind:skills:v1'

interface PersistedSkillsData {
  enabled: Record<string, boolean>
  customSkills: MindSkill[]
}

function loadPersistedSkills(): PersistedSkillsData {
  try {
    const raw = localStorage.getItem(SKILLS_STORAGE_KEY)
    if (!raw) return { enabled: {}, customSkills: [] }
    const parsed = JSON.parse(raw) as Partial<PersistedSkillsData>
    return {
      enabled: parsed.enabled && typeof parsed.enabled === 'object' ? parsed.enabled : {},
      customSkills: Array.isArray(parsed.customSkills) ? parsed.customSkills : [],
    }
  } catch {
    return { enabled: {}, customSkills: [] }
  }
}

function savePersistedSkills(data: PersistedSkillsData) {
  try {
    localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // ignore
  }
}

function mapLocalSkill(item: LocalSkillFileItem): MindSkill {
  const shortDesc = item.description.length > 90 ? `${item.description.slice(0, 90)}…` : item.description
  return {
    id: item.id,
    name: item.name || item.id,
    tagline: shortDesc || '本机自定义 Antigravity Skill',
    description: item.description || '同步自本机 ~/.gemini/config/skills 目录的 SKILL.md 工作流定义。',
    features: [
      `自动同步自本机目录：${item.filePath}`,
      `在 AI 输入框中输入 /${item.id} 即可直接触发该 Skill 的完整工作流指令`,
    ],
    category: '本机 Skill',
    source: 'local',
    instructions: item.instructions,
    filePath: item.filePath,
    version: 'Local',
  }
}

interface SkillsStore {
  enabled: Record<string, boolean>
  customSkills: MindSkill[]
  localSkills: MindSkill[]
  localSkillsDir: string
  scannedOnce: boolean
  getAllSkills: () => MindSkill[]
  isSkillEnabled: (id: string) => boolean
  toggleSkill: (id: string, next?: boolean) => void
  addCustomSkill: (skill: Omit<MindSkill, 'source'>) => { ok: boolean; message: string }
  updateCustomSkill: (id: string, patch: Partial<Omit<MindSkill, 'id' | 'source'>>) => void
  deleteCustomSkill: (id: string) => void
  scanLocalSkills: () => Promise<{ ok: boolean; count: number; message: string }>
}

const initialPersisted = loadPersistedSkills()

export const useSkillsStore = create<SkillsStore>((set, get) => ({
  enabled: initialPersisted.enabled,
  customSkills: initialPersisted.customSkills,
  localSkills: [],
  localSkillsDir: '',
  scannedOnce: false,

  getAllSkills: () => {
    const { localSkills, customSkills } = get()
    const seen = new Set<string>()
    const merged: MindSkill[] = []
    // 优先级：自定义 > 本机 SKILL.md > Mind 内置
    for (const list of [customSkills, localSkills, BUILTIN_MIND_SKILLS]) {
      for (const s of list) {
        if (!seen.has(s.id)) {
          seen.add(s.id)
          merged.push(s)
        }
      }
    }
    return merged
  },

  isSkillEnabled: (id) => {
    const val = get().enabled[id]
    return val === undefined ? true : Boolean(val)
  },

  toggleSkill: (id, next) => {
    const cur = get()
    const currentVal = cur.enabled[id] === undefined ? true : Boolean(cur.enabled[id])
    const value = typeof next === 'boolean' ? next : !currentVal
    const nextEnabled = { ...cur.enabled, [id]: value }
    savePersistedSkills({ enabled: nextEnabled, customSkills: cur.customSkills })
    set({ enabled: nextEnabled })
  },

  addCustomSkill: (raw) => {
    const cleanId = raw.id
      .trim()
      .replace(/^\/+/, '')
      .toLowerCase()
      .replace(/[^a-z0-9\-_\u4e00-\u9fa5]/g, '-')
      .replace(/-+/g, '-')
    if (!cleanId) {
      return { ok: false, message: '请填写有效的调用指令名（如 paper-sync）' }
    }
    const cur = get()
    if (cur.getAllSkills().some((s) => s.id === cleanId)) {
      return { ok: false, message: `指令 /${cleanId} 已存在，请换一个名称` }
    }
    const skill: MindSkill = {
      ...raw,
      id: cleanId,
      name: raw.name.trim() || cleanId,
      tagline: raw.tagline.trim() || '自定义 Mind Skill',
      description: raw.description.trim() || raw.tagline.trim() || '用户自定义的 Mind Skill 工作流。',
      features: raw.features.filter((f) => f.trim().length > 0),
      category: raw.category.trim() || '自定义',
      source: 'custom',
      version: raw.version || '1.0.0',
    }
    const nextCustom = [skill, ...cur.customSkills]
    const nextEnabled = { ...cur.enabled, [skill.id]: true }
    savePersistedSkills({ enabled: nextEnabled, customSkills: nextCustom })
    set({ customSkills: nextCustom, enabled: nextEnabled })
    return { ok: true, message: `已创建 Skill：/${skill.id}` }
  },

  updateCustomSkill: (id, patch) => {
    const cur = get()
    const nextCustom = cur.customSkills.map((s) => (s.id === id ? { ...s, ...patch } : s))
    savePersistedSkills({ enabled: cur.enabled, customSkills: nextCustom })
    set({ customSkills: nextCustom })
  },

  deleteCustomSkill: (id) => {
    const cur = get()
    const nextCustom = cur.customSkills.filter((s) => s.id !== id)
    const nextEnabled = { ...cur.enabled }
    delete nextEnabled[id]
    savePersistedSkills({ enabled: nextEnabled, customSkills: nextCustom })
    set({ customSkills: nextCustom, enabled: nextEnabled })
  },

  scanLocalSkills: async () => {
    if (!isDesktopHost() || !window.mindDesktop?.skills) {
      set({ scannedOnce: true })
      return { ok: false, count: 0, message: '仅桌面端 Mind.exe 支持扫描本机 ~/.gemini/config/skills' }
    }
    const res = await window.mindDesktop.skills.scanLocal()
    const mapped = (res.skills ?? []).map(mapLocalSkill)
    set({
      localSkills: mapped,
      localSkillsDir: res.skillsDir || '',
      scannedOnce: true,
    })
    return {
      ok: true,
      count: mapped.length,
      message: mapped.length > 0 ? `已同步 ${mapped.length} 个本机 Skill` : '本机 skills 目录暂无自定义 Skill',
    }
  },
}))

/**
 * 若用户输入以 `/skill-id` 开头，自动展开对应已启用的 Skill 指令注入给 Agent / AI。
 */
export function expandSlashSkillPrompt(rawInput: string): {
  prompt: string
  matchedSkill: MindSkill | null
} {
  const trimmed = rawInput.trim()
  const m = trimmed.match(/^\/([^\s]+)(?:\s+([\s\S]*))?$/)
  if (!m) return { prompt: rawInput, matchedSkill: null }

  const cmd = m[1].toLowerCase()
  const rest = (m[2] || '').trim()
  const store = useSkillsStore.getState()
  const skill = store
    .getAllSkills()
    .find((s) => s.id.toLowerCase() === cmd && store.isSkillEnabled(s.id))

  if (!skill) {
    return { prompt: rawInput, matchedSkill: null }
  }

  const header = [
    `[已触发 Mind Skill：/${skill.id} — ${skill.name}]`,
    skill.filePath ? `（来源文件：${skill.filePath}）` : '',
    `请严格遵循以下 Skill 流程与规范执行任务：`,
    skill.instructions,
  ]
    .filter(Boolean)
    .join('\n')

  const finalPrompt = rest
    ? `${header}\n\n---\n用户针对本次 Skill 的具体需求：\n${rest}`
    : `${header}\n\n---\n请直接按上述 Skill 规范开始执行。`

  return { prompt: finalPrompt, matchedSkill: skill }
}
