import type { MouseEvent } from 'react'

// Selected rows of a table, as in the backlog and on Project sprints.
// `anchor` is the row a Shift+click range starts from: the last row clicked without Shift.
export interface Selection<Id> {
  ids: ReadonlySet<Id>
  anchor?: Id
}

// `only` is a plain click, `toggle` is Ctrl+click, `range` is Shift+click.
export type SelectMode = 'only' | 'toggle' | 'range'

export const emptySelection = <Id>(): Selection<Id> => ({ ids: new Set() })

export const hasModifier = (event: MouseEvent) => event.shiftKey || event.ctrlKey || event.metaKey

export function selectMode(event: MouseEvent): SelectMode {
  if (event.shiftKey) return 'range'
  if (event.ctrlKey || event.metaKey) return 'toggle'
  return 'only'
}

// `visibleIds` are the rows on screen, top to bottom. A range only covers
// those, so rows hidden by collapsing are left out.
export function selectRow<Id>(selection: Selection<Id>, visibleIds: Id[], id: Id, mode: SelectMode): Selection<Id> {
  if (mode === 'toggle') {
    const ids = new Set(selection.ids)
    if (!ids.delete(id)) ids.add(id)
    return { ids, anchor: id }
  }

  const from = selection.anchor === undefined ? -1 : visibleIds.indexOf(selection.anchor)
  const to = visibleIds.indexOf(id)
  if (mode === 'only' || from === -1 || to === -1) return { ids: new Set([id]), anchor: id }

  const range = visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1)
  return { ids: new Set(range), anchor: selection.anchor }
}

// A right-click on a selected row keeps the selection, so the menu acts on all of it.
// Any other row becomes the selection on its own.
export function contextSelection<Id>(selection: Selection<Id>, id: Id): Selection<Id> {
  return selection.ids.has(id) ? selection : { ids: new Set([id]), anchor: id }
}

// Rows hidden by collapsing or filtering are deselected, and don't come back selected.
export function keepVisible<Id>(selection: Selection<Id>, visibleIds: Id[]): Selection<Id> {
  const visible = new Set(visibleIds)
  const ids = [...selection.ids].filter((id) => visible.has(id))
  const anchor = selection.anchor !== undefined && visible.has(selection.anchor) ? selection.anchor : undefined
  if (ids.length === selection.ids.size && anchor === selection.anchor) return selection
  return { ids: new Set(ids), anchor }
}

// Typing keeps its own Undo and Delete, as in the description editor.
export function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target.closest('input, textarea, select, [contenteditable="true"]') !== null
}

// Base UI toasts also have role="dialog", so dialogs are found by their slot.
export const isDialogOpen = () => document.querySelector('[data-slot="dialog-content"], [data-slot="alert-dialog-content"]') !== null

// A table's shortcuts work only when nothing else would take the key.
export const isTableKey = (event: KeyboardEvent) => !event.defaultPrevented && !isTyping(event.target) && !isDialogOpen()
