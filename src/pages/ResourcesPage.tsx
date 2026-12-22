import { ArrowLeft, ExternalLink, GripVertical, Library, Pencil, Plus, Search, Star, Tags, Trash2 } from 'lucide-react'
import { useMemo, useState, type DragEvent as ReactDragEvent } from 'react'
import type { AcademicResource } from '../types'
import { cn, categoryTone, mergeResourceCategories } from '../lib/utils'
import { useWorkspaceStore } from '../store/workspace'
import { PageHeader } from '../components/layout/PageHeader'
import { CategoryEditor } from '../components/resources/CategoryEditor'
import { Modal, ConfirmDialog } from '../components/ui/Modal'
import { Badge, Button, Card, Chip, EmptyState, IconButton } from '../components/ui'
import { Field, TextInput } from '../components/ui/form'

export function ResourcesPage({ onBack }: { onBack?: () => void } = {}) {
  const resources = useWorkspaceStore((s) => s.resources)
  const settingsCategories = useWorkspaceStore((s) => s.settings.resourceCategories)
  const createResource = useWorkspaceStore((s) => s.createResource)
  const updateResource = useWorkspaceStore((s) => s.updateResource)
  const deleteResource = useWorkspaceStore((s) => s.deleteResource)
  const toggleFavorite = useWorkspaceStore((s) => s.toggleResourceFavorite)
  const moveResource = useWorkspaceStore((s) => s.moveResource)

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<'all' | 'favorite' | string>('all')
  const [editing, setEditing] = useState<AcademicResource | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<AcademicResource | null>(null)
  const [draggedResourceId, setDraggedResourceId] = useState<string | null>(null)
  const [dragTarget, setDragTarget] = useState<{ id: string; placement: 'before' | 'after' } | null>(null)
  const [form, setForm] = useState<{
    name: string
    url: string
    category: string
    note: string
  }>({ name: '', url: 'https://', category: '数据库', note: '' })

  const categories = useMemo(
    () => mergeResourceCategories(settingsCategories, resources),
    [settingsCategories, resources],
  )

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return resources
      .filter((r) => {
        if (category === 'favorite' && !r.favorite) return false
        if (category !== 'all' && category !== 'favorite' && r.category !== category) return false
        if (!keyword) return true
        return `${r.name} ${r.note} ${r.url}`.toLowerCase().includes(keyword)
      })
  }, [resources, search, category])

  const openCreate = () => {
    setEditing(null)
    setForm({ name: '', url: 'https://', category: categories[0] ?? '', note: '' })
    setModalOpen(true)
  }

  const openEdit = (resource: AcademicResource) => {
    setEditing(resource)
    setForm({ name: resource.name, url: resource.url, category: resource.category, note: resource.note })
    setModalOpen(true)
  }

  const submit = () => {
    if (!form.name.trim() || !form.url.trim()) return
    if (editing) {
      updateResource(editing.id, {
        name: form.name.trim(),
        url: form.url.trim(),
        category: form.category,
        note: form.note,
      })
    } else {
      createResource({ name: form.name.trim(), url: form.url.trim(), category: form.category, note: form.note })
    }
    setModalOpen(false)
  }

  const countBy = (cat: string) => resources.filter((r) => r.category === cat).length

  const handleDragStart = (event: ReactDragEvent<HTMLElement>, resourceId: string) => {
    setDraggedResourceId(resourceId)
    setDragTarget(null)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', resourceId)
  }

  const handleDragOver = (event: ReactDragEvent<HTMLElement>, targetId: string) => {
    if (!draggedResourceId || draggedResourceId === targetId) {
      setDragTarget(null)
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    const placement = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after'
    setDragTarget((current) =>
      current?.id === targetId && current.placement === placement ? current : { id: targetId, placement },
    )
  }

  const handleDrop = (event: ReactDragEvent<HTMLElement>, targetId: string) => {
    event.preventDefault()
    if (draggedResourceId && draggedResourceId !== targetId) {
      const rect = event.currentTarget.getBoundingClientRect()
      const placement =
        dragTarget?.id === targetId
          ? dragTarget.placement
          : event.clientX < rect.left + rect.width / 2
            ? 'before'
            : 'after'
      moveResource(draggedResourceId, targetId, placement)
    }
    setDraggedResourceId(null)
    setDragTarget(null)
  }

  const clearDragState = () => {
    setDraggedResourceId(null)
    setDragTarget(null)
  }

  return (
    <>
      <PageHeader
        title={onBack ? '网站' : '资源'}
        description="常用数据库、预印本、脑成像平台与写作 / 统计工具的网站入口，点击在新标签页打开。"
        actions={
          <>
            {onBack ? (
              <Button onClick={onBack}>
                <ArrowLeft size={14} />
                返回文件夹
              </Button>
            ) : null}
            <Button variant="primary" onClick={openCreate}>
              <Plus size={14} />
              添加网站
            </Button>
          </>
        }
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
            <TextInput
              className="pl-8"
              placeholder="搜索网站名称、备注或网址"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Chip active={category === 'all'} onClick={() => setCategory('all')}>
              全部
            </Chip>
            <Chip active={category === 'favorite'} onClick={() => setCategory('favorite')}>
              常用
            </Chip>
            {categories.map((cat) => (
              <Chip key={cat} active={category === cat} onClick={() => setCategory(cat)}>
                {cat} · {countBy(cat)}
              </Chip>
            ))}
            <button
              type="button"
              onClick={() => setCategoriesOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-navy-200 px-3 py-1.5 text-[12px] font-medium text-navy-500 transition-colors hover:border-navy-400 hover:text-navy-800 dark:border-ink-700 dark:text-ink-300 dark:hover:text-ink-50"
            >
              <Tags size={12} />
              管理分类
            </button>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Library size={22} />}
            title="没有匹配的网站"
            description="换个关键词，或添加自己的网站入口。"
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus size={14} />
                添加网站
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((resource) => (
            <article
              key={resource.id}
              data-resource-id={resource.id}
              draggable
              onDragStart={(event) => handleDragStart(event, resource.id)}
              onDragOver={(event) => handleDragOver(event, resource.id)}
              onDrop={(event) => handleDrop(event, resource.id)}
              onDragEnd={clearDragState}
              className={cn(
                'group relative flex cursor-grab flex-col rounded-2xl border border-navy-100 bg-white p-4 transition-[border-color,box-shadow,opacity] hover:border-navy-300 active:cursor-grabbing dark:border-ink-800 dark:bg-ink-950 dark:hover:border-ink-700',
                draggedResourceId === resource.id && 'opacity-35',
                dragTarget?.id === resource.id && 'border-accent-300 ring-2 ring-accent-400/35 ring-offset-1 dark:border-accent-700 dark:ring-offset-ink-950',
              )}
            >
              {dragTarget?.id === resource.id ? (
                <span
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute inset-y-2 w-[3px] rounded-full bg-accent-500',
                    dragTarget.placement === 'before' ? '-left-[8px]' : '-right-[8px]',
                  )}
                />
              ) : null}
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-1.5">
                  <GripVertical
                    size={15}
                    aria-hidden
                    className="-ml-1 mt-0.5 shrink-0 text-navy-300 transition-colors group-hover:text-navy-500 dark:text-ink-500 dark:group-hover:text-ink-300"
                  />
                  <div className="min-w-0">
                    <h3 className="truncate text-[14px] font-bold text-navy-900 dark:text-ink-50">{resource.name}</h3>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <Badge className={categoryTone(resource.category)}>{resource.category}</Badge>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleFavorite(resource.id)}
                  title={resource.favorite ? '取消常用' : '标记为常用'}
                  className={cn(
                    'shrink-0 rounded-lg p-1.5 transition-colors',
                    resource.favorite ? 'text-gold-500' : 'text-navy-300 hover:text-gold-400',
                  )}
                >
                  <Star size={16} className={resource.favorite ? 'fill-gold-400' : ''} />
                </button>
              </div>

              <p className="mt-2 flex-1 text-[12px] leading-relaxed text-navy-400">{resource.note || '暂无备注'}</p>

              <div className="mt-3 flex items-center justify-between gap-2">
                <a
                  href={resource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-soft btn-sm"
                  title={resource.url}
                >
                  <ExternalLink size={13} />
                  打开
                </a>
                <div className="flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                  <IconButton title="编辑" onClick={() => openEdit(resource)}>
                    <Pencil size={14} />
                  </IconButton>
                  <IconButton title="删除该网站" onClick={() => setPendingDelete(resource)}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? '编辑网站资源' : '添加网站资源'}
        subtitle="保存后即可在卡片上点击「打开」在新标签页访问"
        onClose={() => setModalOpen(false)}
        width="max-w-lg"
        footer={
          <>
            <Button onClick={() => setModalOpen(false)}>取消</Button>
            <Button variant="primary" onClick={submit} disabled={!form.name.trim() || !form.url.trim()}>
              {editing ? '保存' : '添加'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="名称" className="col-span-2">
            <TextInput
              autoFocus
              value={form.name}
              placeholder="例如：NeuroStars 论坛"
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </Field>
          <Field label="网址" className="col-span-2">
            <TextInput
              value={form.url}
              placeholder="https://"
              onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
            />
          </Field>
          <div className="col-span-2">
            <span className="field-label">分类（点击选中；× 删除；可自行添加新分类）</span>
            <CategoryEditor
              selected={form.category}
              onSelect={(cat) => setForm((f) => ({ ...f, category: cat }))}
            />
          </div>
          <Field label="备注" className="col-span-2">
            <TextInput
              value={form.note}
              placeholder="用途说明、账号、检索入口…"
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={categoriesOpen}
        title="管理资源分类"
        subtitle="分类只用于筛选与展示；仍被资源使用的分类需要先改掉资源的分类才能删除。"
        onClose={() => setCategoriesOpen(false)}
        width="max-w-lg"
        footer={<Button onClick={() => setCategoriesOpen(false)}>完成</Button>}
      >
        <CategoryEditor />
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="删除资源"
        description={`确认删除「${pendingDelete?.name ?? ''}」？可用侧边栏「撤销」回滚。`}
        danger
        confirmText="删除"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteResource(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </>
  )
}

