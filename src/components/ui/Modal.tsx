import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '../../lib/utils'
import { Button, IconButton } from './index'

/** 全局弹窗计数：支持多层嵌套弹窗（如子项目详情内再打开新建任务），全部关闭后才恢复页面滚动 */
let openModalCount = 0

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 'max-w-2xl',
}: {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: string
}) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    openModalCount += 1
    if (openModalCount === 1) {
      document.body.style.overflow = 'hidden'
    }
    return () => {
      window.removeEventListener('keydown', onKey)
      openModalCount = Math.max(0, openModalCount - 1)
      if (openModalCount === 0) {
        document.body.style.overflow = ''
      }
    }
  }, [open])

  if (!open) return null

  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy-950/35 px-4 py-10 backdrop-blur-[2px]">
      <div
        className={cn(
          'modal-panel w-full rounded-2xl border border-navy-100 bg-white shadow-pop dark:border-ink-800 dark:bg-ink-950',
          width,
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-navy-50 px-5 py-4 dark:border-ink-800">
          <div>
            <h3 className="text-[15px] font-bold text-navy-900 dark:text-ink-50">{title}</h3>
            {subtitle ? <p className="mt-1 text-[12.5px] text-navy-400">{subtitle}</p> : null}
          </div>
          <IconButton title="关闭" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </header>
        <div className="px-5 py-4">{children}</div>
        {footer ? (
          <footer className="flex items-center justify-end gap-2 border-t border-navy-50 px-5 py-3.5 dark:border-ink-800">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmText = '确认',
  cancelText = '取消',
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  description?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      width="max-w-md"
      footer={
        <>
          <Button onClick={onCancel}>{cancelText}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-relaxed text-navy-600 dark:text-ink-200">
        {description ?? '该操作不可自动恢复，请确认后继续。'}
      </p>
    </Modal>
  )
}

