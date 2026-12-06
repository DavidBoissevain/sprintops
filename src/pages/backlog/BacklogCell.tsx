import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { formatDate, initials } from '../../lib/presentation.ts'
import type { Column, Rollup } from './backlog-columns.ts'
import { splitTags } from './backlog-filter.ts'
import type { BacklogNode } from './backlog-tree.ts'
import { StatusIcon } from './BacklogIcons.tsx'
import { iterationLabel } from './item-details.ts'

const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })

function Person({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={name}>
      <Avatar size="sm" className="shrink-0 data-[size=sm]:size-5">
        <AvatarFallback className="text-[0.5625rem] font-medium">{initials(name)}</AvatarFallback>
      </Avatar>
      <span className="truncate">{name}</span>
    </span>
  )
}

function Text({ value }: { value: string }) {
  return (
    <span className="block truncate" title={value}>
      {value}
    </span>
  )
}

// The content of one column for one row. Empty values stay empty.
export function BacklogCell({ node, column, rollup }: { node: BacklogNode; column: Column; rollup?: Rollup }) {
  const value = node.fields[column.field]

  switch (column.kind) {
    case 'state':
      return (
        <span className="flex min-w-0 items-center gap-1.5">
          <StatusIcon state={node.state} />
          <Text value={node.state} />
        </span>
      )
    case 'person': {
      const name = column.id === 'assignedTo' ? node.assignedTo : (value as { displayName?: string } | undefined)?.displayName
      return name ? <Person name={name} /> : null
    }
    case 'id':
      return <span className="block text-right text-muted-foreground tabular-nums">{node.id}</span>
    case 'number': {
      const number = column.rollup ? rollup?.sumEffort : value
      return typeof number === 'number' ? <span className="block text-right tabular-nums">{numberFormat.format(number)}</span> : null
    }
    case 'iteration': {
      const name = typeof value === 'string' ? iterationLabel(value)?.name : undefined
      return name ? <Text value={name} /> : null
    }
    case 'tags': {
      const tags = splitTags(value)
      return (
        <span className="flex min-w-0 gap-1 overflow-hidden" title={tags.join(', ')}>
          {tags.map((tag) => (
            <span key={tag} className="shrink-0 rounded bg-muted px-1.5 text-[0.6875rem] leading-4.5">
              {tag}
            </span>
          ))}
        </span>
      )
    }
    case 'date':
      return typeof value === 'string' ? <Text value={formatDate(value)} /> : null
    case 'progress': {
      if (rollup === undefined) return null
      const percent = Math.round(rollup.progress * 100)
      return (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          <span className="h-1 w-12 shrink-0 overflow-hidden rounded-full bg-muted">
            <span className="block h-full bg-primary" style={{ width: `${percent}%` }} />
          </span>
          {percent}%
        </span>
      )
    }
    case 'text':
      return typeof value === 'string' && value ? <Text value={value} /> : null
  }
}
