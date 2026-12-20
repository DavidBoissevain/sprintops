import { cn } from '@/lib/utils'
import type { Snap } from './plan-layout.ts'

// Whether bars snap to whole sprints or to days.
export function SnapToggle({ snap, onChange }: { snap: Snap; onChange: (snap: Snap) => void }) {
  return (
    <>
      <span className="mr-1 text-sm text-muted-foreground">Snap to</span>
      <div className="flex h-8 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Snap to">
        {(['sprint', 'day'] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={snap === option}
            onClick={() => onChange(option)}
            className={cn('rounded-md px-3 text-sm font-medium text-muted-foreground', snap === option && 'bg-background text-foreground shadow-xs')}
          >
            {option === 'sprint' ? 'Sprints' : 'Days'}
          </button>
        ))}
      </div>
    </>
  )
}
