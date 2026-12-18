import { useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { retryOnReset, type AzureDevOpsClient } from '../../lib/azure-devops.ts'
import { formatRange } from '../../lib/sprint-dates.ts'
import { SharedWarning } from './SharedWarning.tsx'
import { deleteTargets, type SprintRow } from './sprints-logic.ts'
import type { DeleteTarget } from './use-sprint-writes.ts'

interface DeleteSprintDialogProps {
  row: SprintRow
  // The project's sprints, where its items can go.
  rows: SprintRow[]
  // The teams other than yours that use it.
  others: string[]
  project: string
  client: Pick<AzureDevOpsClient, 'queryIds'>
  onDelete: (target: DeleteTarget) => void
  onClose: () => void
}

const quoted = (text: string) => `'${text.replace(/'/g, "''")}'`
const none = 'none'

// Asks where a sprint's work items go before deleting it for every team (D76).
// "No sprint" puts them on the project's root iteration.
export function DeleteSprintDialog({ row, rows, others, project, client, onDelete, onClose }: DeleteSprintDialogProps) {
  const { targets, initial } = deleteTargets(rows, row)
  const [targetId, setTargetId] = useState(initial?.id ?? none)
  const target: DeleteTarget = targets.find((sprint) => sprint.id === targetId) ?? none
  const items = useQuery({
    queryKey: ['sprint-items', row.iterationPath],
    queryFn: () => retryOnReset(() => client.queryIds(`SELECT [System.Id] FROM WorkItems WHERE [System.IterationPath] = ${quoted(row.iterationPath)}`)),
    select: ({ workItems }) => workItems.length,
    // Always counted fresh.
    gcTime: 0,
    retry: false,
  })

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete "{row.name}"?</AlertDialogTitle>
          <AlertDialogDescription>It's deleted from the {project} project in Azure DevOps, for every team that uses it.</AlertDialogDescription>
        </AlertDialogHeader>
        <SharedWarning others={others} effect="It disappears for them too." />
        {items.isPending && <p className="text-sm text-muted-foreground">Counting its work items…</p>}
        {items.isError && <p className="text-sm text-muted-foreground">Could not count its work items. Any it has go where you pick below.</p>}
        {items.data === 0 ? (
          <p className="text-sm text-muted-foreground">No work items are in this sprint.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>{items.data ? (items.data === 1 ? 'Its 1 work item moves to' : `Its ${items.data} work items move to`) : 'Its work items move to'}</span>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="max-w-full" />}>
                <span className="truncate">{target === none ? 'No sprint' : target.name}</span>
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-72 w-auto min-w-56">
                <DropdownMenuRadioGroup value={targetId} onValueChange={(value: string) => setTargetId(value)}>
                  <DropdownMenuRadioItem value={none} className="cursor-pointer">
                    No sprint
                  </DropdownMenuRadioItem>
                  {targets.length > 0 && <DropdownMenuSeparator />}
                  {targets.map((sprint) => (
                    <DropdownMenuRadioItem key={sprint.id} value={sprint.id} className="cursor-pointer">
                      <span className="truncate">{sprint.name}</span>
                      {sprint.start !== undefined && sprint.end !== undefined && (
                        <span className="ml-3 text-xs text-muted-foreground tabular-nums">{formatRange(sprint.start, sprint.end)}</span>
                      )}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="cursor-pointer"
            disabled={items.isPending}
            onClick={() => {
              onDelete(target)
              onClose()
            }}
          >
            Delete sprint
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
