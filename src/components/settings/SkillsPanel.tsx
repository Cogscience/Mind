import {
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  MessageCircle,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  Sparkles,
  Target,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { isDesktopHost } from '../../lib/desktopBridge'
import { useSkillsStore, type MindSkill } from '../../lib/skills'
import { cn } from '../../lib/utils'
import { toast } from '../../store/ui'
import { Badge, Button } from '../ui'
import { Field, TextArea, TextInput } from '../ui/form'

function SkillSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: () => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        onChange()
      }}
      style={checked ? { backgroundColor: 'var(--accent-fill)' } : undefined}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-200',
        !checked && 'bg-navy-200 dark:bg-ink-700',
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block transform rounded-full bg-white shadow-sm transition-transform duration-200',
          checked ? 'translate-x-5' : 'translate-x-0.5',
        )}
        style={{ height: 18, width: 18 }}
      />
    </button>
  )
}

interface SkillDraftForm {
  id: string
  name: string
  tagline: string
  category: string
  description: string
  featuresText: string
  instructions: string
}

const EMPTY_FORM: SkillDraftForm = {
  id: '',
  name: '',
  tagline: '',
  category: '自定义',
  description: '',
  featuresText: '',
  instructions: '',
}

export function SkillsPanel() {
  const enabled = useSkillsStore((s) => s.enabled)
  const customSkills = useSkillsStore((s) => s.customSkills)
  const localSkills = useSkillsStore((s) => s.localSkills)
  const scannedOnce = useSkillsStore((s) => s.scannedOnce)
  const getAllSkills = useSkillsStore((s) => s.getAllSkills)
  const isSkillEnabled = useSkillsStore((s) => s.isSkillEnabled)
  const toggleSkill = useSkillsStore((s) => s.toggleSkill)
  const addCustomSkill = useSkillsStore((s) => s.addCustomSkill)
  const updateCustomSkill = useSkillsStore((s) => s.updateCustomSkill)
  const deleteCustomSkill = useSkillsStore((s) => s.deleteCustomSkill)
  const scanLocalSkills = useSkillsStore((s) => s.scanLocalSkills)

  // 默认全部折叠，与插件模块完全一致
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<SkillDraftForm>(EMPTY_FORM)

  const desktop = isDesktopHost()
  const skills = getAllSkills()

  // 桌面端首次打开时自动扫描本机 ~/.gemini/config/skills
  useEffect(() => {
    if (desktop && !scannedOnce) {
      void scanLocalSkills()
    }
  }, [desktop, scannedOnce, scanLocalSkills])

  const handleScanLocal = async () => {
    setScanning(true)
    const res = await scanLocalSkills()
    setScanning(false)
    toast(res.message, res.ok ? 'success' : 'warning')
  }

  const handleOpenSkillsDir = async () => {
    if (!window.mindDesktop?.skills) return
    const res = await window.mindDesktop.skills.openDir()
    if (!res.ok) toast(res.error || '无法打开本机 Skill 目录', 'danger')
  }

  const handleStartCreate = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setShowCreate(true)
  }

  const handleStartEdit = (skill: MindSkill) => {
    setShowCreate(false)
    setEditingId(skill.id)
    setForm({
      id: skill.id,
      name: skill.name,
      tagline: skill.tagline,
      category: skill.category,
      description: skill.description,
      featuresText: skill.features.join('\n'),
      instructions: skill.instructions,
    })
  }

  const handleSaveCreate = () => {
    if (!form.id.trim() || !form.instructions.trim()) {
      toast('请至少填写调用指令名和 Skill 执行指令内容', 'warning')
      return
    }
    const res = addCustomSkill({
      id: form.id,
      name: form.name,
      tagline: form.tagline,
      category: form.category,
      description: form.description,
      features: form.featuresText.split('\n').map((s) => s.trim()).filter(Boolean),
      instructions: form.instructions.trim(),
    })
    toast(res.message, res.ok ? 'success' : 'warning')
    if (res.ok) {
      setShowCreate(false)
      setForm(EMPTY_FORM)
    }
  }

  const handleSaveEdit = () => {
    if (!editingId) return
    if (!form.instructions.trim()) {
      toast('Skill 执行指令不能为空', 'warning')
      return
    }
    updateCustomSkill(editingId, {
      name: form.name.trim() || editingId,
      tagline: form.tagline.trim() || '自定义 Mind Skill',
      category: form.category.trim() || '自定义',
      description: form.description.trim() || form.tagline.trim(),
      features: form.featuresText.split('\n').map((s) => s.trim()).filter(Boolean),
      instructions: form.instructions.trim(),
    })
    toast(`已更新 Skill：/${editingId}`, 'success')
    setEditingId(null)
  }

  const getIcon = (skill: MindSkill) => {
    if (skill.id === 'daily-plan') return CalendarClock
    if (skill.id === 'project-diagnose') return Target
    if (skill.id === 'paper-reading' || skill.id.includes('paper')) return BookOpen
    if (skill.id === 'weekly-review') return FileText
    if (skill.id === 'group-ppt') return Presentation
    if (skill.id === 'wechat-brief') return MessageCircle
    if (skill.source === 'local') return Terminal
    if (skill.source === 'custom') return Wand2
    return Sparkles
  }

  const getSourceBadge = (skill: MindSkill) => {
    if (skill.source === 'local') return '本机 Skill'
    if (skill.source === 'custom') return '自定义'
    return skill.category
  }

  // 仅用于订阅变更，避免 lint 报未使用
  void enabled
  void customSkills
  void localSkills

  return (
    <div className="space-y-3">
      {/* 顶部工具栏：新建 Skill + 扫描本机 Skill + 打开本机目录 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <p className="text-[12px] text-navy-400 dark:text-ink-400">
          在 AI 输入框输入 <span className="font-mono font-semibold text-navy-700 dark:text-ink-200">/</span>{' '}
          即可快速唤出并调用所有已启用的 Skill。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {desktop ? (
            <>
              <Button type="button" size="sm" onClick={() => void handleScanLocal()} disabled={scanning}>
                <RefreshCw size={13} className={scanning ? 'animate-spin' : ''} />
                扫描本机
              </Button>
              <Button type="button" size="sm" onClick={() => void handleOpenSkillsDir()}>
                <FolderOpen size={13} />
                Skill 目录
              </Button>
            </>
          ) : null}
          <Button type="button" size="sm" variant="primary" onClick={handleStartCreate}>
            <Plus size={13} />
            新建 Skill
          </Button>
        </div>
      </div>

      {/* 新建自定义 Skill 表单 */}
      {showCreate ? (
        <div
          style={{ borderColor: 'var(--accent-strong)' }}
          className="space-y-3 rounded-2xl border bg-navy-50/40 p-4 dark:bg-white/[0.04]"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-[13.5px] font-bold text-navy-900 dark:text-ink-50">新建自定义 Skill</h4>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-[12px] text-navy-400 hover:text-navy-700 dark:text-ink-400 dark:hover:text-ink-200"
            >
              取消
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="斜杠调用名（不含 /，如 paper-sync）">
              <TextInput
                value={form.id}
                onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
                placeholder="例如：cognitive-map-pipeline"
              />
            </Field>
            <Field label="Skill 显示名称">
              <TextInput
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="例如：认知地图文献一键入库"
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="一句话简介（显示在 / 选择列表中）">
              <TextInput
                value={form.tagline}
                onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                placeholder="简短说明这个 Skill 用来干什么"
              />
            </Field>
            <Field label="分类标签">
              <TextInput
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="科研文献 / 规划自律 / 自定义"
              />
            </Field>
          </div>
          <Field label="详细介绍（点击展开后展示）">
            <TextInput
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="详细说明这个 Skill 的适用场景与工作流"
            />
          </Field>
          <Field label="执行指令 / Prompt（触发 /指令 时自动注入给 Agent）">
            <TextArea
              rows={5}
              value={form.instructions}
              onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
              placeholder="写清楚分步操作流程、要调用哪些插件、输出什么格式..."
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" onClick={() => setShowCreate(false)}>
              取消
            </Button>
            <Button type="button" size="sm" variant="primary" onClick={handleSaveCreate}>
              保存并启用 Skill
            </Button>
          </div>
        </div>
      ) : null}

      {/* Skill 卡片列表：默认全部折叠，点击展开详细介绍与指令，右侧独立开关 */}
      {skills.map((skill) => {
        const isEnabled = isSkillEnabled(skill.id)
        const isExpanded = selectedId === skill.id
        const isEditing = editingId === skill.id
        const Icon = getIcon(skill)
        const badgeText = getSourceBadge(skill)

        return (
          <div
            key={skill.id}
            style={isExpanded ? { borderColor: 'var(--accent-strong)' } : undefined}
            className={cn(
              'overflow-hidden rounded-2xl border transition-all',
              isExpanded
                ? 'bg-navy-50/40 dark:bg-white/[0.04]'
                : 'border-navy-100 bg-white/70 hover:border-navy-200 dark:border-ink-800 dark:bg-ink-900/40 dark:hover:border-ink-700',
            )}
          >
            {/* 头部行：与插件模块完全一致的折叠交互 */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId((prev) => (prev === skill.id ? null : skill.id))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSelectedId((prev) => (prev === skill.id ? null : skill.id))
                }
              }}
              className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  style={
                    isEnabled
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-strong)' }
                      : undefined
                  }
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors',
                    !isEnabled && 'bg-navy-100 text-navy-400 dark:bg-ink-800 dark:text-ink-400',
                  )}
                >
                  <Icon size={19} />
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[14px] font-bold text-navy-900 dark:text-ink-50">
                      {skill.name}
                    </span>
                    <span className="rounded-md bg-navy-100/90 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-navy-600 dark:bg-white/10 dark:text-ink-200">
                      /{skill.id}
                    </span>
                    {badgeText ? (
                      <Badge className="border-navy-100 bg-white/80 text-[10px] text-navy-500 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-300">
                        {badgeText}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-navy-400 dark:text-ink-400">
                    {skill.tagline}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <SkillSwitch
                  checked={isEnabled}
                  label={`${isEnabled ? '关闭' : '开启'} ${skill.name}`}
                  onChange={() => {
                    toggleSkill(skill.id)
                    toast(`${skill.name} 已${isEnabled ? '关闭' : '开启'}`, 'info')
                  }}
                />
                {isExpanded ? (
                  <ChevronDown size={15} className="text-navy-400 dark:text-ink-400" />
                ) : (
                  <ChevronRight size={15} className="text-navy-400 dark:text-ink-400" />
                )}
              </div>
            </div>

            {/* 展开后的详细介绍与执行指令预览 */}
            {isExpanded ? (
              <div className="border-t border-navy-100/80 px-4 pb-4 pt-3 dark:border-ink-800/80">
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="显示名称">
                        <TextInput
                          value={form.name}
                          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                        />
                      </Field>
                      <Field label="分类标签">
                        <TextInput
                          value={form.category}
                          onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                        />
                      </Field>
                    </div>
                    <Field label="一句话简介">
                      <TextInput
                        value={form.tagline}
                        onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                      />
                    </Field>
                    <Field label="详细介绍">
                      <TextInput
                        value={form.description}
                        onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      />
                    </Field>
                    <Field label="执行指令 / Prompt">
                      <TextArea
                        rows={5}
                        value={form.instructions}
                        onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
                      />
                    </Field>
                    <div className="flex justify-end gap-2">
                      <Button type="button" size="sm" onClick={() => setEditingId(null)}>
                        取消
                      </Button>
                      <Button type="button" size="sm" variant="primary" onClick={handleSaveEdit}>
                        保存修改
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-[12.5px] leading-relaxed text-navy-600 dark:text-ink-300">
                      {skill.description}
                    </p>

                    {skill.features.length > 0 ? (
                      <div className="mt-3 space-y-1.5">
                        <p className="text-[11.5px] font-semibold text-navy-700 dark:text-ink-200">
                          核心能力：
                        </p>
                        {skill.features.map((feat, idx) => (
                          <div
                            key={idx}
                            className="flex items-start gap-2 text-[12px] text-navy-500 dark:text-ink-300"
                          >
                            <span
                              style={{ backgroundColor: 'var(--accent-strong)' }}
                              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                            />
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    <div className="mt-3 rounded-xl border border-navy-100 bg-white/70 p-3 dark:border-ink-800 dark:bg-ink-900/50">
                      <p className="mb-1.5 text-[11px] font-semibold text-navy-500 dark:text-ink-400">
                        Skill 执行指令预览：
                      </p>
                      <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-navy-700 dark:text-ink-200">
                        {skill.instructions}
                      </pre>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-navy-400 dark:text-ink-400">
                      <span>
                        调用方式：在 AI 输入框输入{' '}
                        <code className="rounded bg-navy-100/80 px-1 py-0.5 font-mono text-navy-700 dark:bg-white/10 dark:text-ink-200">
                          /{skill.id}
                        </code>
                      </span>

                      {skill.source === 'custom' ? (
                        <div className="flex items-center gap-2">
                          <Button type="button" size="sm" onClick={() => handleStartEdit(skill)}>
                            <Pencil size={12} />
                            编辑
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              deleteCustomSkill(skill.id)
                              setSelectedId(null)
                              toast(`已删除 Skill：/${skill.id}`, 'info')
                            }}
                          >
                            <Trash2 size={12} />
                            删除
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </>
                )}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
