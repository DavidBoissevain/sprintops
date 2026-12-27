import { ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { stepZoom } from './plan-zoom.ts'

// Makes the plan's sprints narrower or wider.
export function ZoomButtons({ zoom, onStep }: { zoom: number; onStep: (direction: 'in' | 'out') => void }) {
  return (
    <div className="ml-3 flex items-center gap-1" role="group" aria-label="Zoom">
      <Button
        variant="outline"
        size="icon"
        aria-label="Zoom out"
        title="Zoom out (Ctrl+scroll over the plan)"
        disabled={stepZoom(zoom, 'out') === undefined}
        onClick={() => onStep('out')}
      >
        <ZoomOut />
      </Button>
      <Button
        variant="outline"
        size="icon"
        aria-label="Zoom in"
        title="Zoom in (Ctrl+scroll over the plan)"
        disabled={stepZoom(zoom, 'in') === undefined}
        onClick={() => onStep('in')}
      >
        <ZoomIn />
      </Button>
    </div>
  )
}
