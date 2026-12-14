import type { UndoMove } from '../move/backlog-move.ts'
import type { ItemChange } from '../edit/bulk-edits.ts'
import type { DeletedItem } from '../delete/delete-items.ts'

// What Ctrl+Z puts back (D62). An edit holds the changes that undo it, ready to send.
export type UndoEntry =
  | { kind: 'delete'; items: DeletedItem[] }
  | { kind: 'edit'; changes: ItemChange[] }
  | { kind: 'move'; moves: UndoMove[] }

export const isUndoKey = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z'

// Typing keeps its own Undo and Delete, as in the description editor.
export function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target.closest('input, textarea, select, [contenteditable="true"]') !== null
}

// Base UI toasts also have role="dialog", so dialogs are found by their slot.
export const isDialogOpen = () => document.querySelector('[data-slot="dialog-content"], [data-slot="alert-dialog-content"]') !== null

// Backlog shortcuts work only when nothing else would take the key.
export const isBacklogKey = (event: KeyboardEvent) => !event.defaultPrevented && !isTyping(event.target) && !isDialogOpen()
