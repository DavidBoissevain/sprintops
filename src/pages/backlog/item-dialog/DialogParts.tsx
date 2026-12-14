import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'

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

export function TextSkeleton() {
  return (
    <div className="flex flex-col gap-2 py-1">
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-2/3" />
    </div>
  )
}
