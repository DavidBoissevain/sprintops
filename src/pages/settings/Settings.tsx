import { PageHeader } from '@/components/layout/PageHeader'
import type { BarLook } from '../plan/plan-colours.ts'
import type { Snap } from '../plan/plan-layout.ts'
import { BarColourPicker } from './BarColourPicker.tsx'
import { SnapPicker } from './SnapPicker.tsx'

interface SettingsProps {
  snap: Snap
  onSnapChange: (snap: Snap) => void
  barLook: BarLook
  onBarLookChange: (look: BarLook) => void
}

// Choices kept in this browser (option B in design/settings-page-options.html, D95).
export function Settings({ snap, onSnapChange, barLook, onBarLookChange }: SettingsProps) {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="min-h-0 flex-1 overflow-auto border-t bg-background md:rounded-lg md:border md:shadow-sm">
        <div className="max-w-3xl px-6 py-5">
          <section>
            <h2 className="text-base font-semibold">Delivery plan</h2>
            <div className="mt-3 flex flex-col gap-6">
              <SnapPicker snap={snap} onChange={onSnapChange} />
              <BarColourPicker look={barLook} onChange={onBarLookChange} />
            </div>
          </section>
          <p className="mt-4 text-xs text-muted-foreground">Saved in this browser, for all your teams.</p>
        </div>
      </div>
    </>
  )
}
