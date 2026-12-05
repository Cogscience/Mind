import type { ReactNode } from 'react'

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="page-title text-[30px] font-black leading-tight tracking-tight text-navy-900 dark:text-ink-50">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 text-[13px] text-navy-400 dark:text-ink-400">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

