import type { AcademicResource, LearningItem, LearningPlan } from '../types'
import { addDays, nowISO, todayISO } from '../lib/date'
import { uid } from '../lib/utils'

interface SeedResource {
  name: string
  url: string
  category: string
  note: string
}

/** 预置的资源分类，首次使用时写入 settings.resourceCategories，可自行增删 */
export const PRESET_RESOURCE_CATEGORIES = ['数据库', '预印本', '脑成像', '心理学', '写作工具', '统计工具'] as const

/** 预置网站资源入口 */
const SEED_RESOURCES: SeedResource[] = [
  { name: 'Google Scholar', url: 'https://scholar.google.com', category: '数据库', note: '综合学术搜索，看引用与被引' },
  { name: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov', category: '数据库', note: '生物医学与神经科学文献（MeSH 检索）' },
  { name: 'Web of Science', url: 'https://www.webofscience.com', category: '数据库', note: '引文索引与期刊分区' },
  { name: 'Scopus', url: 'https://www.scopus.com', category: '数据库', note: '跨学科摘要与引文数据库' },
  { name: 'PsycINFO', url: 'https://www.apa.org/pubs/databases/psycinfo', category: '数据库', note: '心理学专业文摘数据库' },
  { name: 'ScienceDirect', url: 'https://www.sciencedirect.com', category: '数据库', note: 'Elsevier 全文，含 NeuroImage' },
  { name: 'SpringerLink', url: 'https://link.springer.com', category: '数据库', note: 'Springer 全文与专著' },
  { name: 'Wiley Online Library', url: 'https://onlinelibrary.wiley.com', category: '数据库', note: 'Wiley 全文，含 Human Brain Mapping' },
  { name: 'arXiv', url: 'https://arxiv.org/list/q-bio.NC/recent', category: '预印本', note: '定量生物学 / 神经科学预印本' },
  { name: 'bioRxiv', url: 'https://www.biorxiv.org', category: '预印本', note: '生命科学预印本' },
  { name: 'medRxiv', url: 'https://www.medrxiv.org', category: '预印本', note: '临床与流行病学预印本' },
  { name: 'PsyArXiv', url: 'https://psyarxiv.com', category: '预印本', note: '心理学预印本，认知神经常用' },
  { name: 'OSF', url: 'https://osf.io', category: '数据库', note: '预注册 / 开放数据 / 材料托管' },
  { name: 'OpenNeuro', url: 'https://openneuro.org', category: '脑成像', note: '公开 fMRI / EEG / MEG 数据集' },
  { name: 'NeuroVault', url: 'https://neurovault.org', category: '脑成像', note: '统计图与脑图仓库' },
  { name: 'BrainMap', url: 'https://www.brainmap.org', category: '脑成像', note: '神经影像元分析数据库' },
  { name: 'Neurosynth', url: 'https://neurosynth.org', category: '脑成像', note: '基于文献的脑功能解码' },
  { name: 'Cognitive Atlas', url: 'https://www.cognitiveatlas.org', category: '脑成像', note: '认知过程与任务本体库' },
  { name: 'Journal of Cognitive Neuroscience', url: 'https://direct.mit.edu/jocn', category: '心理学', note: '认知神经科学核心期刊' },
  { name: 'NeuroImage', url: 'https://www.sciencedirect.com/journal/neuroimage', category: '心理学', note: '脑成像方法学主阵地' },
  { name: 'Cerebral Cortex', url: 'https://academic.oup.com/cercor', category: '心理学', note: '皮层功能与结构研究' },
  { name: 'Nature Neuroscience', url: 'https://www.nature.com/neuro', category: '心理学', note: '神经科学顶刊' },
  { name: 'APA PsycNet', url: 'https://psycnet.apa.org', category: '心理学', note: 'APA 全文与心理学索引' },
  { name: 'APA Style', url: 'https://apastyle.apa.org', category: '写作工具', note: 'APA 第 7 版格式规范' },
  { name: 'Overleaf', url: 'https://www.overleaf.com', category: '写作工具', note: '在线 LaTeX 协作写作' },
  { name: 'Zotero', url: 'https://www.zotero.org', category: '写作工具', note: '文献管理 + Word/LaTeX 插件' },
  { name: 'R Project', url: 'https://www.r-project.org', category: '统计工具', note: '统计分析（lme4 / tidyverse）' },
  { name: 'JASP', url: 'https://jasp-stats.org', category: '统计工具', note: '可视化贝叶斯与频率统计' },
  { name: 'jamovi', url: 'https://www.jamovi.org', category: '统计工具', note: '开源统计界面，适合教学与快速分析' },
  { name: 'SPM', url: 'https://www.fil.ion.ucl.ac.uk/spm', category: '脑成像', note: 'fMRI / PET 分析（MATLAB）' },
  { name: 'FSL', url: 'https://fsl.fmrib.ox.ac.uk', category: '脑成像', note: 'FMRIB 影像分析工具库' },
  { name: 'MNE-Python', url: 'https://mne.tools', category: '脑成像', note: 'EEG / MEG 处理与可视化' },
  { name: 'PsychoPy', url: 'https://www.psychopy.org', category: '统计工具', note: '行为实验刺激呈现与数据采集' },
  { name: 'Prolific', url: 'https://www.prolific.com', category: '统计工具', note: '线上被试招募平台' },
]

export function buildSeedResources(): AcademicResource[] {
  const now = nowISO()
  return SEED_RESOURCES.map((r) => ({
    id: `res_${r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: r.name,
    url: r.url,
    category: r.category,
    note: r.note,
    favorite: ['Google Scholar', 'PubMed', 'OpenNeuro', 'OSF'].includes(r.name),
    builtin: true,
    createdAt: now,
    updatedAt: now,
  }))
}

/** 研究方向清单（设置页可选择，用于生成学习路线） */
export const RESEARCH_DIRECTIONS = [
  '认知神经科学',
  '脑成像（fMRI / EEG / MEG / fNIRS）',
  '实验设计',
  '统计分析（R / Python / SPSS）',
  '学术写作',
  '文献阅读',
  '预注册与开放科学',
] as const

export type ResearchDirection = (typeof RESEARCH_DIRECTIONS)[number]

interface TemplateItem {
  stage: '基础' | '方法' | '工具' | '写作'
  title: string
  description: string
  estimatedHours: number
  url?: string
}

/** 每个方向的学习路线模板 */
export const LEARNING_TEMPLATES: Record<ResearchDirection, TemplateItem[]> = {
  认知神经科学: [
    { stage: '基础', title: '认知心理学核心框架', description: '注意、记忆、执行功能、语言的主要理论与范式', estimatedHours: 12 },
    { stage: '基础', title: '神经科学导论', description: '神经元、皮层分区、网络组织与主要通路', estimatedHours: 14 },
    { stage: '方法', title: '认知神经科学的证据逻辑', description: '反推推断（reverse inference）的局限与解决思路', estimatedHours: 6 },
    { stage: '方法', title: '脑网络与连接分析', description: '功能连接、图论指标与网络层面的解释', estimatedHours: 10 },
    { stage: '工具', title: '分析工具链搭建', description: 'PsychoPy 采集 + SPM/FSL 处理 + R/Python 统计的最小工作流', estimatedHours: 12 },
    { stage: '写作', title: '经典论文拆解', description: '精读 5 篇领域内里程碑论文，整理论证链条', estimatedHours: 10 },
  ],
  '脑成像（fMRI / EEG / MEG / fNIRS）': [
    { stage: '基础', title: 'fMRI 物理与 BOLD 原理', description: 'T2*、BOLD 信号来源、空间与时间分辨率取舍', estimatedHours: 10 },
    { stage: '基础', title: 'EEG / ERP 信号基础', description: '脑电产生机制、伪迹来源、ERP 成分（P300 / N400 / MMN）', estimatedHours: 10 },
    { stage: '方法', title: 'MRI 预处理流程', description: '配准、头动校正、标准化、平滑的参数含义', estimatedHours: 12 },
    { stage: '方法', title: 'GLM 一阶与二阶分析', description: '设计矩阵、对比、组水平模型与多重比较校正', estimatedHours: 14 },
    { stage: '方法', title: 'EEG 时频与解码分析', description: 'ERSP、单试次解码、跨被试对齐', estimatedHours: 12 },
    { stage: '工具', title: 'SPM 全流程实操', description: '从 DICOM 到统计图：批处理脚本', estimatedHours: 16, url: 'https://www.fil.ion.ucl.ac.uk/spm' },
    { stage: '工具', title: 'FSL 全流程实操', description: 'FEAT / MELODIC / FIX 与 ROI 分析', estimatedHours: 16, url: 'https://fsl.fmrib.ox.ac.uk' },
    { stage: '工具', title: 'MNE-Python 处理 EEG / MEG', description: '读取 BIDS 数据、滤波、ICA、溯源', estimatedHours: 14, url: 'https://mne.tools' },
    { stage: '写作', title: '影像结果报告与图注规范', description: '统计图选择、团块报告、坐标与阈值报告要求', estimatedHours: 8 },
  ],
  实验设计: [
    { stage: '基础', title: '实验设计基本类型', description: '被试间 / 被试内 / 混合设计与其统计后果', estimatedHours: 8 },
    { stage: '方法', title: '刺激呈现与随机化', description: '试次结构、平衡、拉丁方、jitter 的作用', estimatedHours: 8 },
    { stage: '方法', title: '功效分析与样本量', description: '效应量估计、仿真功效分析（power simulation）', estimatedHours: 10 },
    { stage: '方法', title: '预注册与开放式方法', description: '假设、分析计划、排除标准的事先声明', estimatedHours: 6, url: 'https://osf.io' },
    { stage: '工具', title: 'PsychoPy 编写行为实验', description: 'Builder 与 Coder 两种路线，数据输出规范', estimatedHours: 14, url: 'https://www.psychopy.org' },
    { stage: '工具', title: '线上数据采集（Prolific + Pavlovia）', description: '招募、质量控制、注意力检查', estimatedHours: 8, url: 'https://www.prolific.com' },
    { stage: '写作', title: '方法部分写作模板', description: '被试、材料、流程、分析计划的标准表述', estimatedHours: 8 },
  ],
  '统计分析（R / Python / SPSS）': [
    { stage: '基础', title: '统计推断复习', description: '抽样分布、假设检验、置信区间与常见误解', estimatedHours: 10 },
    { stage: '方法', title: '线性模型与方差分析', description: 'ANOVA、协变量、交互项的解释方式', estimatedHours: 12 },
    { stage: '方法', title: '混合效应模型', description: '被试与刺激的交叉随机效应、随机斜率', estimatedHours: 14 },
    { stage: '方法', title: '贝叶斯统计入门', description: '先验、后验、贝叶斯因子在心理学中的应用', estimatedHours: 12 },
    { stage: '工具', title: 'R 数据处理与可视化', description: 'tidyverse、lme4、afex、ggplot2 出图规范', estimatedHours: 16, url: 'https://www.r-project.org' },
    { stage: '工具', title: 'Python 统计与可视化', description: 'pandas、statsmodels、pingouin、matplotlib', estimatedHours: 14 },
    { stage: '工具', title: '多重比较校正与多重宇宙', description: 'Bonferroni、FDR、置换检验、multiverse 分析', estimatedHours: 8 },
    { stage: '写作', title: '统计结果报告规范', description: 'APA 格式：统计量、自由度、效应量、置信区间', estimatedHours: 6 },
  ],
  学术写作: [
    { stage: '基础', title: 'APA 第 7 版格式规范', description: '引用、统计量报告、表格与图注要求', estimatedHours: 8, url: 'https://apastyle.apa.org' },
    { stage: '工具', title: 'Overleaf + Zotero 协作写作流', description: 'LaTeX 模板、BibTeX 同步、多人协作与版本管理', estimatedHours: 10, url: 'https://www.overleaf.com' },
    { stage: '方法', title: '投稿流程与期刊选择', description: '期刊匹配、审稿周期、投稿材料清单', estimatedHours: 6 },
    { stage: '写作', title: 'IMRaD 结构写作', description: '每段的论证功能与常见句式', estimatedHours: 10 },
    { stage: '写作', title: '摘要写作训练', description: '背景—问题—方法—结果—结论的压缩表达', estimatedHours: 6 },
    { stage: '写作', title: 'Introduction 逻辑链', description: '从领域共识到具体假设的漏斗式组织', estimatedHours: 8 },
    { stage: '写作', title: 'Discussion 与结论边界', description: '如何避免过度推断，写清限制条件', estimatedHours: 8 },
    { stage: '写作', title: '投稿与返修信', description: 'cover letter、逐点回复、标红修改稿', estimatedHours: 8 },
  ],
  文献阅读: [
    { stage: '基础', title: '文献检索策略', description: 'MeSH / 布尔逻辑 / 引文追踪 / 结构化检索式', estimatedHours: 8, url: 'https://pubmed.ncbi.nlm.nih.gov' },
    { stage: '方法', title: '快速评估论文质量', description: '样本、设计、统计、可复现性的检查清单', estimatedHours: 8 },
    { stage: '方法', title: '系统综述与元分析入门', description: 'PRISMA 流程、效应量合并、异质性', estimatedHours: 12 },
    { stage: '工具', title: '文献管理与笔记体系', description: 'Zotero + 标签 + 双向链接笔记', estimatedHours: 8, url: 'https://www.zotero.org' },
    { stage: '写作', title: '文献综述写作', description: '从阅读笔记到论证式综述段落', estimatedHours: 10 },
  ],
  预注册与开放科学: [
    { stage: '基础', title: '开放科学运动与可复现危机', description: '问题背景、主要改革举措与争论', estimatedHours: 6 },
    { stage: '方法', title: '预注册撰写', description: 'OSF 模板：假设、设计、分析计划、排除标准', estimatedHours: 8, url: 'https://osf.io' },
    { stage: '方法', title: '数据与代码共享规范', description: 'BIDS 数据组织、README、许可与去标识化', estimatedHours: 10 },
    { stage: '方法', title: '注册报告（Registered Reports）', description: '分阶段评审流程与投稿要点', estimatedHours: 6 },
    { stage: '写作', title: '数据可用性声明', description: '仓库选择、访问编号与受限数据表述', estimatedHours: 4 },
    { stage: '工具', title: 'OSF 项目搭建与版本管理', description: '项目结构、组件、共享权限与发布流程', estimatedHours: 6, url: 'https://osf.io' },
  ],
}

/**
 * 自定义方向的通用模板：用户添加的研究方向没有专属模板时用它兜底，
 * 保证任何方向都能生成一条结构合理的路线，而不是空计划。
 */
export function buildGenericTemplate(direction: string): TemplateItem[] {
  return [
    {
      stage: '基础',
      title: `${direction}：核心概念与理论框架`,
      description: '梳理该方向的关键概念、理论模型与代表性问题',
      estimatedHours: 10,
    },
    {
      stage: '基础',
      title: `${direction}：经典文献精读`,
      description: '精读 5 篇奠基性论文，整理研究问题与主要结论',
      estimatedHours: 12,
    },
    {
      stage: '方法',
      title: `${direction}：研究设计与范式`,
      description: '常见实验设计、变量控制、刺激与试次结构',
      estimatedHours: 10,
    },
    {
      stage: '方法',
      title: `${direction}：数据分析流程`,
      description: '从原始数据到统计结论的标准分析链条与质控点',
      estimatedHours: 12,
    },
    {
      stage: '工具',
      title: `${direction}：常用工具与脚本实操`,
      description: '选定 2-3 个工具（Python / R / 专用软件）跑通一个小例子',
      estimatedHours: 14,
    },
    {
      stage: '写作',
      title: `${direction}：结果报告与论文写作`,
      description: '把练习结果写成一段可投稿的结果描述与方法部分',
      estimatedHours: 8,
    },
  ]
}

/** 取某方向的模板：预置方向用专属模板，自定义方向用通用模板 */
export function getTemplate(direction: string): TemplateItem[] {
  const preset = LEARNING_TEMPLATES[direction as ResearchDirection]
  if (preset) return preset
  return buildGenericTemplate(direction)
}

/** 根据方向生成学习计划 + 条目（支持用户自定义方向） */
export function buildPlanFromDirections(
  planId: string,
  direction: string,
  startDate = todayISO(),
): { plan: LearningPlan; items: LearningItem[] } {
  const now = nowISO()
  const template = getTemplate(direction)
  const plan: LearningPlan = {
    id: planId,
    title: `${direction} 学习路线`,
    direction,
    description: `由方向模板自动生成，共 ${template.length} 个条目，可按需增删。`,
    startDate,
    targetDate: addDays(startDate, 90),
    createdAt: now,
    updatedAt: now,
  }
  const items: LearningItem[] = template.map((item, index) => ({
    id: uid('li'),
    planId,
    stage: item.stage,
    title: item.title,
    description: item.description,
    status: 'todo',
    estimatedHours: item.estimatedHours,
    targetDate: addDays(startDate, Math.round(((index + 1) / Math.max(1, template.length)) * 84)),
    completedAt: null,
    taskId: null,
    url: item.url ?? '',
    order: index,
    createdAt: now,
    updatedAt: now,
  }))
  return { plan, items }
}
