import { Plus, Trash2 } from 'lucide-react'
import type { MindMapNode } from '../../lib/canvasNote'
import { uid } from '../../lib/utils'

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

function MindMapBranch({
  node,
  depth,
  branchColor,
  onChangeLabel,
  onAddChild,
  onDelete,
}: {
  node: MindMapNode
  depth: number
  branchColor: string
  onChangeLabel: (id: string, label: string) => void
  onAddChild: (parentId: string, color: string) => void
  onDelete: (id: string) => void
}) {
  const isRoot = depth === 0

  return (
    <div className="flex items-center">
      {/* 当前节点胶囊 */}
      <div
        className="group/mm relative flex items-center gap-1 rounded-xl border px-2.5 py-1.5 shadow-sm transition-colors"
        style={
          isRoot
            ? {
                backgroundColor: 'var(--accent-fill)',
                borderColor: 'var(--accent-strong)',
                color: '#ffffff',
              }
            : {
                borderColor: `${branchColor}66`,
                backgroundColor: `${branchColor}18`,
              }
        }
      >
        <input
          value={node.label}
          onChange={(e) => onChangeLabel(node.id, e.target.value)}
          onPointerDown={(e) => e.stopPropagation()}
          size={Math.max(4, Math.min(20, node.label.length + 2))}
          className={
            isRoot
              ? 'min-w-[64px] bg-transparent text-center text-[13px] font-bold text-white outline-none placeholder:text-white/60'
              : 'min-w-[54px] bg-transparent text-[12px] font-medium text-navy-800 outline-none dark:text-ink-100'
          }
          placeholder="节点"
        />
        <button
          type="button"
          title="添加子节点"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onAddChild(node.id, branchColor)}
          className={
            isRoot
              ? 'rounded-md p-0.5 text-white/80 opacity-75 hover:bg-white/20 hover:opacity-100'
              : 'rounded-md p-0.5 text-navy-400 opacity-0 transition-opacity hover:bg-navy-200/60 hover:text-navy-800 group-hover/mm:opacity-100 dark:text-ink-400 dark:hover:bg-white/10 dark:hover:text-white'
          }
        >
          <Plus size={12} />
        </button>
        {!isRoot ? (
          <button
            type="button"
            title="删除节点"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onDelete(node.id)}
            className="rounded-md p-0.5 text-navy-400 opacity-0 transition-opacity hover:bg-danger-500/20 hover:text-danger-500 group-hover/mm:opacity-100 dark:text-ink-400"
          >
            <Trash2 size={11} />
          </button>
        ) : null}
      </div>

      {/* 子节点树与连线 */}
      {node.children.length > 0 ? (
        <div className="flex items-center">
          {/* 水平引出短线 */}
          <div
            className="h-[2px] w-4 shrink-0"
            style={{ backgroundColor: isRoot ? 'rgba(148,163,184,0.45)' : `${branchColor}88` }}
          />
          <div className="relative flex flex-col justify-center gap-2 py-0.5">
            {node.children.map((child, idx) => {
              const childColor = isRoot
                ? child.color || BRANCH_COLORS[idx % BRANCH_COLORS.length]
                : branchColor
              const isFirst = idx === 0
              const isLast = idx === node.children.length - 1
              return (
                <div key={child.id} className="relative flex items-center pl-4">
                  {/* 纵向连接总线 */}
                  {node.children.length > 1 ? (
                    <span
                      className="pointer-events-none absolute left-0 w-[2px]"
                      style={{
                        backgroundColor: isRoot ? 'rgba(148,163,184,0.45)' : `${branchColor}88`,
                        top: isFirst ? '50%' : 0,
                        bottom: isLast ? '50%' : 0,
                      }}
                    />
                  ) : null}
                  {/* 横向分支连线 */}
                  <span
                    className="pointer-events-none absolute left-0 top-1/2 h-[2px] w-4 -translate-y-1/2"
                    style={{ backgroundColor: `${childColor}99` }}
                  />
                  <MindMapBranch
                    node={child}
                    depth={depth + 1}
                    branchColor={childColor}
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
  const handleLabel = (id: string, label: string) => {
    onChange(updateNodeInTree(root, id, (n) => ({ ...n, label })))
  }

  const handleAddChild = (parentId: string, parentColor: string) => {
    onChange(
      updateNodeInTree(root, parentId, (n) => ({
        ...n,
        children: [
          ...n.children,
          {
            id: uid('mm'),
            label: '新节点',
            color:
              parentId === root.id
                ? BRANCH_COLORS[n.children.length % BRANCH_COLORS.length]
                : parentColor,
            children: [],
          },
        ],
      })),
    )
  }

  const handleDelete = (id: string) => {
    if (id === root.id) return
    onChange(removeNodeInTree(root, id))
  }

  return (
    <div className="h-full w-full overflow-auto p-4">
      <div className="inline-flex min-h-full min-w-full items-center">
        <MindMapBranch
          node={root}
          depth={0}
          branchColor="#8b5cf6"
          onChangeLabel={handleLabel}
          onAddChild={handleAddChild}
          onDelete={handleDelete}
        />
      </div>
    </div>
  )
}
