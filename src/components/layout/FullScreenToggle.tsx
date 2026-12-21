import { Maximize2, Minimize2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getSession, type HostPageLayout } from '../../lib/host.ts'

let pageLayout: Promise<HostPageLayout> | undefined

function layoutService() {
  const ask = getSession().pageLayout
  if (!ask) return undefined
  pageLayout ??= ask()
  return pageLayout
}

// Inside Azure DevOps only: hides Azure DevOps' own top bar and left navigation,
// or shows them again (D85). Azure DevOps can leave full screen by itself, so
// each click asks for the current state first.
export function FullScreenToggle() {
  const [fullScreen, setFullScreen] = useState(false)
  const available = Boolean(getSession().pageLayout)

  useEffect(() => {
    void layoutService()
      ?.then((layout) => layout.getFullScreenMode())
      .then(setFullScreen)
      .catch(() => {})
  }, [])

  if (!available) return null

  async function toggle() {
    const layout = await layoutService()
    if (!layout) return
    const next = !(await layout.getFullScreenMode())
    layout.setFullScreenMode(next)
    setFullScreen(next)
  }

  const label = fullScreen ? 'Exit full screen' : 'Full screen'

  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={() => void toggle().catch(() => {})} />}>
        {fullScreen ? <Minimize2 /> : <Maximize2 />}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}
