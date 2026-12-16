import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { firstNameFirst, initials } from '../../lib/presentation.ts'
import { useAvatar } from './use-avatar.ts'

interface PersonProps {
  // As Azure DevOps sends it, "Last, First".
  name: string
  imageUrl?: string
  className?: string
}

// Soft tints, so people tell apart at a glance. Written out in full for Tailwind.
const tints = [
  'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200',
  'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200',
  'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200',
  'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200',
  'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-200',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200',
]

// The same person always gets the same tint.
function tintOf(name: string) {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return tints[Math.abs(hash) % tints.length]
}

// The person's photo, with their initials until it loads or if it can't. `src` is a
// photo already loaded elsewhere, such as the signed-in user's.
export function PersonAvatar({ name, imageUrl, src: loaded, className }: PersonProps & { src?: string }) {
  const src = useAvatar(imageUrl) ?? loaded
  return (
    <Avatar size="sm" className={cn('shrink-0 data-[size=sm]:size-5', className)}>
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback className={cn('text-[0.4375rem] leading-none font-semibold tracking-tight', tintOf(name))}>
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  )
}

// Photo and name, first name first.
export function PersonName({ name, imageUrl, className }: PersonProps) {
  const shown = firstNameFirst(name)
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', className)} title={shown}>
      <PersonAvatar name={name} imageUrl={imageUrl} />
      <span className="min-w-0 truncate">{shown}</span>
    </span>
  )
}
