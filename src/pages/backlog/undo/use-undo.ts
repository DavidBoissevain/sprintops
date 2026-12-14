import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { toasts } from '../../../lib/toasts.ts'
import { isBacklogKey, isUndoKey, type UndoEntry } from './undo.ts'

export interface UndoStack {
  // Returns the entry's id, for a toast's Undo button.
  push: (entry: UndoEntry, toastId?: string) => number
  // Undoes the entry with this id, or the last one.
  undo: (id?: number) => void
  clear: () => void
}

// The session's undo stack (D62). It lasts until a reload, a team change or
// sign-out. Ctrl+Z undoes the last entry, and undos run one at a time. An undo
// isn't put back if it fails, and an undo can't be redone.
export function useUndo(run: (entry: UndoEntry) => Promise<unknown>): UndoStack {
  const entries = useRef<{ id: number; entry: UndoEntry; toastId?: string }[]>([])
  const lastId = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const runLatest = useRef(run)
  useLayoutEffect(() => {
    runLatest.current = run
  })

  const stack = useMemo<UndoStack>(
    () => ({
      push: (entry, toastId) => {
        lastId.current += 1
        entries.current.push({ id: lastId.current, entry, toastId })
        return lastId.current
      },
      undo: (id) => {
        const index = id === undefined ? entries.current.length - 1 : entries.current.findIndex((item) => item.id === id)
        if (index === -1) return
        const [taken] = entries.current.splice(index, 1)
        if (taken.toastId) toasts.close(taken.toastId)
        // Failures show their own toast, in the mutation that ran.
        queue.current = queue.current.then(() => runLatest.current(taken.entry)).catch(() => undefined)
      },
      clear: () => {
        for (const { toastId } of entries.current) if (toastId) toasts.close(toastId)
        entries.current = []
      },
    }),
    [],
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isUndoKey(event) || !isBacklogKey(event) || entries.current.length === 0) return
      event.preventDefault()
      stack.undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [stack])

  return stack
}
