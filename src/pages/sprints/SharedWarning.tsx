import { TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

// Shown before a change to a sprint other teams also use (D76): a warning, not a block.
// `several` speaks of the sprints being changed together.
export function SharedWarning({
  others,
  effect,
  several = false,
  className,
}: {
  others: string[]
  effect: string
  several?: boolean
  className?: string
}) {
  if (others.length === 0) return null
  return (
    <p className={cn('flex items-start gap-2 rounded-md bg-amber-500/12 px-2.5 py-1.5 text-sm', className)}>
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>
        <span className="font-medium">{list(others)}</span> also {others.length === 1 ? 'uses' : 'use'} {several ? 'some of these sprints' : 'this sprint'}.{' '}
        {effect}
      </span>
    </p>
  )
}
