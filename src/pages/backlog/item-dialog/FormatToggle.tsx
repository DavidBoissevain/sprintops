import type { ReactNode } from 'react'
import { Toggle } from '@/components/ui/toggle'

// Square and muted, tinted while on, as in the notes app's bar.
export const toolClass = 'w-7 px-0 text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary'

// A pressed-looking button for a mark or block. A mouse press keeps the focus,
// and so the selection, in the editor.
export function FormatToggle({ label, active, onToggle, children }: { label: string; active: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Toggle
      size="sm"
      aria-label={label}
      title={label}
      pressed={active}
      onPressedChange={onToggle}
      onMouseDown={(event) => event.preventDefault()}
      className={toolClass}
    >
      {children}
    </Toggle>
  )
}
