import { Check, Copy } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

// The ID, copied on click. The copy icon shows on hover, and a check for a moment after.
export function CopyId({ id }: { id: number }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  function copy() {
    void navigator.clipboard.writeText(String(id)).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1200)
    })
  }

  return (
    <Button
      variant="ghost"
      size="xs"
      onClick={copy}
      aria-label={copied ? `Copied ${id}` : `Copy ID ${id}`}
      className="-mx-2 text-[0.8125rem] font-normal text-muted-foreground tabular-nums"
    >
      {id}
      {copied ? <Check className="text-primary" /> : <Copy className="opacity-0 group-hover/button:opacity-100 group-focus-visible/button:opacity-100" />}
    </Button>
  )
}
