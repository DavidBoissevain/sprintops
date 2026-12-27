// @vitest-environment jsdom
import { act, useEffect, type PointerEvent } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUndo, type UndoStack } from '../../../pages/backlog/undo/use-undo.ts'
import { usePointerDrag, type StartDrag } from '../../../pages/plan/use-pointer-drag.ts'

const run = vi.fn(async () => undefined)

let container: HTMLElement
let root: Root
let startDrag: StartDrag
let undo: UndoStack

// As in the app, where the undo stack listens before any drag starts.
function Harness() {
  const stack = useUndo(run)
  const start = usePointerDrag()
  useEffect(() => {
    undo = stack
    startDrag = start
  })
  return null
}

const pressUndo = () =>
  act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  act(() => root.render(<Harness />))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('usePointerDrag', () => {
  it('holds back Ctrl+Z during a drag, and not after it', async () => {
    undo.push({ kind: 'edit', changes: [] })
    const press = { button: 0, clientX: 0, clientY: 0, preventDefault: () => {} } as PointerEvent
    startDrag(press, { move: () => {}, end: () => {} })
    await pressUndo()
    expect(run).not.toHaveBeenCalled()

    window.dispatchEvent(new MouseEvent('pointerup'))
    await pressUndo()
    expect(run).toHaveBeenCalledOnce()
  })
})
