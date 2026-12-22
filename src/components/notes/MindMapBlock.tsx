import { Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MindMapNode } from '../../lib/canvasNote'
import { cn, uid } from '../../lib/utils'

const BRANCH_COLORS = ['#8b5cf6', '#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#fb7185']

function updateNodeInTree(
  node: MindMapNode,
  targetId: string,
  updater: (n: MindMapNode) => MindMapNode,
): MindMapNode {
  if (node.id === targetId) return updater(node)
  return {
    ...node,
    children: node.children.map((c) => updateNodeInTree(c, targetId, updater)),
  }
}

function removeNodeInTree(node: MindMapNode, targetId: string): MindMapNode {
  return {
    ...node,
    children: node.children
      .filter((c) => c.id !== targetId)
      .map((c) => removeNodeInTree(c, targetId)),
  }
}

interface NodeRelations {
  node: MindMapNode
  parent: MindMapNode | null
  siblingIndex: number
  siblings: MindMapNode[]
}

function findNodeRelations(
  root: MindMapNode,
  targetId: string,
  parent: MindMapNode | null = null,
  siblings: MindMapNode[] = [root],
  siblingIndex = 0,
): NodeRelations | null {
  if (root.id === targetId) {
    return { node: root, parent, siblingIndex, siblings }
  }
  for (let i = 0; i < root.children.length; i += 1) {
    const found = findNodeRelations(root.children[i], targetId, root, root.children, i)
    if (found) return found
  }
  return null
}

function MindMapBranch({
  node,
  depth,
  branchColor,
  selectedId,
  editingId,
  onSelect,
  onStartEdit,
  onFinishEdit,
  onChangeLabel,
  onAddChild,
  onDelete,
}: {
  node: MindMapNode
  depth: number
  branchColor: string
  selectedId: string | null
  editingId: string | null
  onSelect: (id: string) => void
  onStartEdit: (id: string) => void
  onFinishEdit: (id: string) => void
  onChangeLabel: (id: string, label: string) => void
  onAddChild: (parentId: string, color: string) => void
  onDelete: (id: string) => void
}) {
  const isRoot = depth === 0
  const isSelected = selectedId === node.id
  const isEditing = editingId === node.id
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      const el = textareaRef.current
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }
  }, [isEditing])

  const mirrorText = (node.label || ' ') + (node.label.endsWith('\n') ? ' ' : '')

  return (
    <div className="flex items-center">
      {/* 自适应宽高的节点胶囊（点击直接输入，Shift+Enter 换行，Enter 完成，Tab 新建子框） */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          onSelect(node.id)
          onStartEdit(node.id)
        }}
        className={cn(
          'group/mm relative flex cursor-text items-center gap-1 rounded-xl border px-3 py-1.5 shadow-sm transition-all',
          isSelected && 'ring-2 ring-white/80 dark:ring-white/75',
        )}
        style={
          isRoot
            ? {
                backgroundColor: 'var(--accent-fill)',
                borderColor: 'var(--accent-strong)',
                color: '#ffffff',
              }
            : {
                borderColor: isSelected ? branchColor : `${branchColor}88`,
                backgroundColor: `${branchColor}22`,
              }
        }
      >
        {/* Grid 镜像自适应宽高：文字多长框就多宽，Shift+Enter 换行自动增高 */}
        <div className="grid min-w-[44px] max-w-[360px]">
          <span
            aria-hidden
            className={cn(
              'invisible col-start-1 row-start-1 whitespace-pre-wrap break-words leading-snug',
              isRoot ? 'text-center text-[13.5px] font-bold' : 'text-[12.5px] font-medium',
            )}
          >
            {mirrorText}
          </span>
          {isEditing ? (
            <textarea
              ref={textareaRef}
              rows={1}
              value={node.label}
              onChange={(e) => onChangeLabel(node.id, e.target.value)}
              onBlur={() => onFinishEdit(node.id)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Tab') {
                  e.preventDefault()
                  onAddChild(node.id, branchColor)
                  return
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  onFinishEdit(node.id)
                  return
                }
                if (e.key === 'Escape') {
                  e.preventDefault()
                  onFinishEdit(node.id)
                }
              }}
              placeholder="输入内容"
              className={cn(
                'col-start-1 row-start-1 h-full w-full resize-none overflow-hidden bg-transparent leading-snug outline-none',
                isRoot
                  ? 'text-center text-[13.5px] font-bold text-white placeholder:text-white/60'
                  : 'text-[12.5px] font-medium text-navy-900 dark:text-ink-50',
              )}
            />
          ) : (
            <div
              className={cn(
                'col-start-1 row-start-1 whitespace-pre-wrap break-words leading-snug',
                isRoot
                  ? 'text-center text-[13.5px] font-bold text-white'
                  : 'text-[12.5px] font-medium text-navy-900 dark:text-ink-50',
              )}
            >
              {node.label || <span className="opacity-45">空节点</span>}
            </div>
          )}
        </div>

        {/* 悬停浮现快捷 + 子节点 / 删除按钮（不占节点宽度） */}
        <div className="pointer-events-none absolute -right-2 -top-2 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/mm:pointer-events-auto group-hover/mm:opacity-100">
          <button
            type="button"
            title="新建子框 (Tab)"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onAddChild(node.id, branchColor)
            }}
            className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-navy-800 text-white shadow hover:bg-accent-500 dark:bg-white dark:text-navy-900"
            style={{ height: 18, width: 18 }}
          >
            <Plus size={11} />
          </button>
          {!isRoot ? (
            <button
              type="button"
              title="删除节点 (Delete)"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onDelete(node.id)
              }}
              className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-danger-500 text-white shadow hover:bg-danger-600"
              style={{ height: 18, width: 18 }}
            >
              <Trash2 size={10} />
            </button>
          ) : null}
        </div>
      </div>

      {/* 子节点树与连线 */}
      {node.children.length > 0 ? (
        <div className="flex items-center">
          <div
            className="h-[2px] w-4 shrink-0"
            style={{ backgroundColor: isRoot ? 'rgba(226,232,240,0.45)' : `${branchColor}88` }}
          />
          <div className="relative flex flex-col justify-center gap-2.5 py-0.5">
            {node.children.map((child, idx) => {
              const childColor = isRoot
                ? child.color || BRANCH_COLORS[idx % BRANCH_COLORS.length]
                : branchColor
              const isFirst = idx === 0
              const isLast = idx === node.children.length - 1
              return (
                <div key={child.id} className="relative flex items-center pl-4">
                  {node.children.length > 1 ? (
                    <span
                      className="pointer-events-none absolute left-0 w-[2px]"
                      style={{
                        backgroundColor: isRoot ? 'rgba(226,232,240,0.45)' : `${branchColor}88`,
                        top: isFirst ? '50%' : 0,
                        bottom: isLast ? '50%' : 0,
                      }}
                    />
                  ) : null}
                  <span
                    className="pointer-events-none absolute left-0 top-1/2 h-[2px] w-4 -translate-y-1/2"
                    style={{ backgroundColor: `${childColor}99` }}
                  />
                  <MindMapBranch
                    node={child}
                    depth={depth + 1}
                    branchColor={childColor}
                    selectedId={selectedId}
                    editingId={editingId}
                    onSelect={onSelect}
                    onStartEdit={onStartEdit}
                    onFinishEdit={onFinishEdit}
                    onChangeLabel={onChangeLabel}
                    onAddChild={onAddChild}
                    onDelete={onDelete}
                  />
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function MindMapBlock({
  root,
  onChange,
}: {
  root: MindMapNode
  onChange: (next: MindMapNode) => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const handleLabel = useCallback(
    (id: string, label: string) => {
      onChange(updateNodeInTree(root, id, (n) => ({ ...n, label })))
    },
    [root, onChange],
  )

  const handleAddChild = useCallback(
    (parentId: string, parentColor: string) => {
      const newId = uid('mm')
      onChange(
        updateNodeInTree(root, parentId, (n) => ({
          ...n,
          children: [
            ...n.children,
            {
              id: newId,
              label: '',
              color:
                parentId === root.id
                  ? BRANCH_COLORS[n.children.length % BRANCH_COLORS.length]
                  : parentColor,
              children: [],
            },
          ],
        })),
      )
      setSelectedId(newId)
      setEditingId(newId)
    },
    [root, onChange],
  )

  const handleAddSibling = useCallback(
    (targetId: string) => {
      const rel = findNodeRelations(root, targetId)
      if (!rel) return
      // 根节点没有同级，按 Enter 时创建子分支；非根节点在同父级下紧邻创建同级节点
      if (!rel.parent) {
        handleAddChild(root.id, BRANCH_COLORS[root.children.length % BRANCH_COLORS.length])
        return
      }
      const parentId = rel.parent.id
      const isDirectChildOfRoot = parentId === root.id
      const newId = uid('mm')
      onChange(
        updateNodeInTree(root, parentId, (p) => {
          const idx = p.children.findIndex((c) => c.id === targetId)
          const insertAt = idx >= 0 ? idx + 1 : p.children.length
          const newNode: MindMapNode = {
            id: newId,
            label: '',
            color: isDirectChildOfRoot
              ? BRANCH_COLORS[p.children.length % BRANCH_COLORS.length]
              : rel.node.color || p.color || '#8b5cf6',
            children: [],
          }
          const nextChildren = [...p.children]
          nextChildren.splice(insertAt, 0, newNode)
          return { ...p, children: nextChildren }
        }),
      )
      setSelectedId(newId)
      setEditingId(newId)
    },
    [root, onChange, handleAddChild],
  )

  const handleDelete = useCallback(
    (id: string) => {
      if (id === root.id) return
      const rel = findNodeRelations(root, id)
      onChange(removeNodeInTree(root, id))
      setEditingId(null)
      setSelectedId(rel?.parent?.id ?? root.id)
      containerRef.current?.focus()
    },
    [root, onChange],
  )

  const handleFinishEdit = useCallback((id: string) => {
    setEditingId((cur) => (cur === id ? null : cur))
    setSelectedId(id)
    window.setTimeout(() => containerRef.current?.focus(), 0)
  }, [])

  // 选中态键盘导航：上下左右切框、Tab 新建子框、Enter 新建同级节点、Space 进入输入、Delete 删除
  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingId) return
    const currentId = selectedId ?? root.id
    const rel = findNodeRelations(root, currentId)
    if (!rel) return

    if (e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      const color = rel.node.color || '#8b5cf6'
      handleAddChild(rel.node.id, color)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      handleAddSibling(rel.node.id)
      return
    }
    if (e.key === ' ' || e.code === 'Space' || e.key === 'F2') {
      e.preventDefault()
      e.stopPropagation()
      setEditingId(rel.node.id)
      return
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      e.stopPropagation()
      if (rel.parent) setSelectedId(rel.parent.id)
      return
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      e.stopPropagation()
      if (rel.node.children.length > 0) setSelectedId(rel.node.children[0].id)
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      if (rel.siblingIndex > 0) {
        setSelectedId(rel.siblings[rel.siblingIndex - 1].id)
      }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      if (rel.siblingIndex < rel.siblings.length - 1) {
        setSelectedId(rel.siblings[rel.siblingIndex + 1].id)
      }
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (rel.node.id !== root.id) {
        e.preventDefault()
        e.stopPropagation()
        handleDelete(rel.node.id)
      }
    }
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleContainerKeyDown}
      className="h-full w-full overflow-auto p-3 outline-none"
    >
      <div className="inline-flex min-h-full min-w-full items-center">
        <MindMapBranch
          node={root}
          depth={0}
          branchColor="#8b5cf6"
          selectedId={selectedId}
          editingId={editingId}
          onSelect={setSelectedId}
          onStartEdit={setEditingId}
          onFinishEdit={handleFinishEdit}
          onChangeLabel={handleLabel}
          onAddChild={handleAddChild}
          onDelete={handleDelete}
        />
      </div>
    </div>
  )
}
