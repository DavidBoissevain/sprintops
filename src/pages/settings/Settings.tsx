import { PageHeader } from '@/components/layout/PageHeader'
import type { Snap } from '../plan/plan-layout.ts'
import { SnapPicker } from './SnapPicker.tsx'

interface SettingsProps {
  snap: Snap
  onSnapChange: (snap: Snap) => void
}

// Choices kept in this browser (option B in design/settings-page-options.html, D95).
export function Settings({ snap, onSnapChange }: SettingsProps) {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="min-h-0 flex-1 overflow-auto border-t bg-background md:rounded-lg md:border md:shadow-sm">
        <div className="max-w-3xl px-6 py-5">
          <section>
            <h2 className="text-base font-semibold">Delivery plan</h2>
            <SnapPicker snap={snap} onChange={onSnapChange} />
          </section>
          <p className="mt-4 text-xs text-muted-foreground">Saved in this browser, for all your teams.</p>
        </div>
      </div>
    </>
  )
}
