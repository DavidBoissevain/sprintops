import { useState, type TransitionEvent } from 'react'
import { useDefaultLayout, usePanelRef, type Layout, type LayoutChangedMeta } from 'react-resizable-panels'
import { loadTrayCollapsed, saveTrayCollapsed } from './plan-storage.ts'

const openHeight = 260
// The bar that stays of a collapsed tray: its top row, with the button to open it.
const barHeight = 36
// Lower than the tray can be, which the panels turn into the collapsed height.
const collapsedLayout: Layout = { plan: 100, tray: 0 }

// The tray's height and whether it is collapsed to a bar (D104), both kept in this
// browser. The button and dragging the handle far enough down both collapse it. The
// panels hold the state, and `collapsed` follows them.
export function useTrayPanel() {
  const [collapsed, setCollapsed] = useState(loadTrayCollapsed)
  // Only the button slides the tray: a drag or a resized window would lag behind.
  const [sliding, setSliding] = useState(false)
  const panel = usePanelRef()
  const saved = useDefaultLayout({ id: 'sprintops.plan-tray', panelIds: ['plan', 'tray'], onlySaveAfterUserInteractions: true })

  function toggle() {
    const tray = panel.current
    if (!tray) return
    setSliding(true)
    if (!tray.isCollapsed()) return tray.collapse()
    // To its lowest height first: a saved height below that, from a taller window, would collapse it again.
    tray.expand()
    const height = saved.defaultLayout?.tray
    tray.resize(height === undefined ? openHeight : `${Math.max(height, tray.getSize().asPercentage)}%`)
  }

  function onLayoutChange() {
    const next = panel.current?.isCollapsed() ?? collapsed
    if (next === collapsed) return
    setCollapsed(next)
    saveTrayCollapsed(next)
  }

  // The height to open to again stays saved while the tray is collapsed.
  function onLayoutChanged(layout: Layout, meta: LayoutChangedMeta) {
    if (!panel.current?.isCollapsed()) saved.onLayoutChanged(layout, meta)
  }

  function onTransitionEnd(event: TransitionEvent) {
    if (event.propertyName === 'flex-grow') setSliding(false)
  }

  return {
    collapsed,
    sliding,
    toggle,
    groupProps: { defaultLayout: collapsed ? collapsedLayout : saved.defaultLayout, onLayoutChange, onLayoutChanged, onTransitionEnd },
    panelProps: { panelRef: panel, defaultSize: openHeight, minSize: 144, collapsible: true, collapsedSize: barHeight },
  }
}
