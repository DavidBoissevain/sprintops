import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  // The page's own pages, as tabs in a row of their own under the title.
  tabs?: ReactNode
  // The page's other controls, at the left of the row above the content.
  toolbar?: ReactNode
  // The page's main action, at the right of that row, so it sits on the content it acts on.
  actions?: ReactNode
}

// The same top for every page (D79): a visible title, the page's tabs if it has
// them, then a row right above the content with the page's controls on the left
// and its main action on the right.
export function PageHeader({ title, tabs, toolbar, actions }: PageHeaderProps) {
  return (
    <div className="flex shrink-0 flex-col gap-2 px-3 pt-0.5 pb-2">
      <div className="flex flex-col">
        <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
        {tabs && <div className="py-1">{tabs}</div>}
      </div>
      {(toolbar || actions) && (
        <div className="flex h-8 items-center gap-1">
          {toolbar}
          {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
        </div>
      )}
    </div>
  )
}
