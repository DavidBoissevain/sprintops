import { splitName } from './attachments.ts'

// Cut off before its last letters, so the extension stays in view.
export function FileName({ name }: { name: string }) {
  const { start, end } = splitName(name)
  return (
    <span className="flex min-w-0" title={name}>
      <span className="truncate whitespace-pre">{start}</span>
      <span className="shrink-0 whitespace-pre">{end}</span>
    </span>
  )
}
