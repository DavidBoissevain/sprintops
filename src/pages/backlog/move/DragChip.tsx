import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import type { Input } from '@atlaskit/pragmatic-drag-and-drop/types'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { isItemDrag } from './backlog-move.ts'
import { descendantIds, type BacklogNode } from '../backlog-tree.ts'
import { TypeIcon } from '../BacklogIcons.tsx'

const pointerGap = { x: 8, y: 14 }

const transformAt = ({ clientX, clientY }: Input) => `translate(${clientX + pointerGap.x}px, ${clientY + pointerGap.y}px)`

// `nodes` are the moving items, top to bottom.
export interface DraggedItem {
  nodes: BacklogNode[]
  input: Input
}

const badge = 'shrink-0 rounded bg-muted px-1.5 text-[0.6875rem] font-semibold text-muted-foreground tabular-nums'

// Drawn by us instead of the browser, whose drag image is faint and can't be styled.
// Several items show as a stack, with a count instead of the child count.
export function DragChip({ dragged }: { dragged?: DraggedItem }) {
  const element = useRef<HTMLDivElement>(null)

  // Written straight to the element, so moving the pointer doesn't re-render the backlog.
  useEffect(
    () =>
      monitorForElements({
        canMonitor: ({ source }) => isItemDrag(source.data),
        onDrag: ({ location }) => {
          if (element.current) element.current.style.transform = transformAt(location.current.input)
        },
      }),
    [],
  )

  if (!dragged) return null

  const { nodes, input } = dragged
  const [node] = nodes
  if (!node) return null
  const stacked = nodes.length > 1
  const childCount = descendantIds(node).length

  return createPortal(
    <div
      ref={element}
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-50 max-w-72"
      style={{ transform: transformAt(input) }}
    >
      {stacked && <div className="absolute inset-0 translate-x-1 -translate-y-1 rounded-lg border bg-popover shadow-lg" />}
      <div className="relative flex items-center gap-2 rounded-lg border bg-popover px-2.5 py-1.5 font-medium text-popover-foreground shadow-lg">
        <TypeIcon type={node.type} />
        <span className="min-w-0 truncate">{node.title}</span>
        {stacked ? <span className={badge}>{nodes.length}</span> : childCount > 0 && <span className={badge}>+{childCount}</span>}
      </div>
    </div>,
    document.body,
  )
}
