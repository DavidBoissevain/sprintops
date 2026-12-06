import { cn } from '@/lib/utils'

// Option L in design/logo-options-2.html: three bars offset into a forward chevron.
// Sized in em so it scales with the text it sits beside.
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn('size-[1.25em] shrink-0 fill-primary', className)}
    >
      <rect x="4" y="6" width="17" height="5.5" rx="2.75" fillOpacity={0.5} />
      <rect x="11" y="13.25" width="17" height="5.5" rx="2.75" />
      <rect x="4" y="20.5" width="17" height="5.5" rx="2.75" fillOpacity={0.5} />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-[0.4em] font-semibold tracking-tight', className)}>
      <LogoMark />
      <span>
        Sprint<span className="text-primary">Works</span>
      </span>
    </span>
  )
}
