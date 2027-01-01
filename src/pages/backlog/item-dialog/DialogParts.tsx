import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'

// The item dialog's frame, shared with the dialog for a new item so one turns into the other in place.
export const dialogFrame =
  'flex h-[min(776px,calc(100svh-2rem))] flex-col gap-0 overflow-hidden p-0 text-[0.8125rem] sm:max-w-[min(960px,calc(100%-2rem))]'

export function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-start gap-2.5">
      <dt className="w-17 shrink-0 leading-8 text-muted-foreground">{label}</dt>
      <dd className="flex min-h-8 min-w-0 flex-1 flex-col justify-center">{children}</dd>
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <span className="text-muted-foreground">{children}</span>

export const Failure = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="text-muted-foreground">
    {children}
  </p>
)

// The editor's format bar, at the bottom in the field, and its buttons, under the field.
// The closed description and comment field keep the same room, so opening the editor moves nothing.
export const formatBarRoom = 'h-14 pt-3 pb-2'
export const editorButtonsRoom = 'h-9 pt-2'

export function TextSkeleton() {
  return (
    <div className="flex flex-col gap-2 py-1">
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-2/3" />
    </div>
  )
}
