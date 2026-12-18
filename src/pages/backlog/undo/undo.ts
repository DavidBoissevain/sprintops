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

// Backlog shortcuts work only when nothing else would take the key.
export { isTableKey as isBacklogKey } from '../../../lib/row-selection.ts'
