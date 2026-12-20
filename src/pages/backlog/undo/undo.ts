import type { UndoMove } from '../move/backlog-move.ts'
import type { ItemChange } from '../edit/bulk-edits.ts'
import type { DeletedItem } from '../delete/delete-items.ts'
import type { Iteration } from '../../../lib/azure-devops.ts'

// What Ctrl+Z puts back (D62). An edit holds the changes that undo it, ready to send.
export type UndoEntry =
  | { kind: 'delete'; items: DeletedItem[] }
  | { kind: 'edit'; changes: ItemChange[] }
  | { kind: 'move'; moves: UndoMove[] }
  // A move in a sprint's list, which goes back on that sprint's board.
  | { kind: 'sprint-move'; sprint: SprintRef; moves: UndoMove[] }

// A sprint, as its reorder takes it.
export type SprintRef = Pick<Iteration, 'id' | 'path'>

export const isUndoKey = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z'

// Backlog shortcuts work only when nothing else would take the key.
export { isTableKey as isBacklogKey } from '../../../lib/row-selection.ts'
