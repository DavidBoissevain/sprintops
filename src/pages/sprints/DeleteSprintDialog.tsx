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
  // The sprints to delete, past ones already left out.
  deleting: SprintRow[]
  // How many past sprints of the selection were left out.
  skipped: number
  // The project's sprints, where their items can go.
  rows: SprintRow[]
  // The teams other than yours that use them.
  others: string[]
  project: string
  client: Pick<AzureDevOpsClient, 'queryIds'>
  onDelete: (target: DeleteTarget) => void
  onClose: () => void
}

const quoted = (text: string) => `'${text.replace(/'/g, "''")}'`
const none = 'none'
// The names listed under the title when several sprints are deleted.
const namesShown = 5

// Asks where sprints' work items go before deleting them for every team (D76).
// "No sprint" puts them on the project's root iteration.
export function DeleteSprintDialog({ deleting, skipped, rows, others, project, client, onDelete, onClose }: DeleteSprintDialogProps) {
  const one = deleting.length === 1
  const { targets, initial } = deleteTargets(rows, deleting)
  const [targetId, setTargetId] = useState(initial?.id ?? none)
  const target: DeleteTarget = targets.find((sprint) => sprint.id === targetId) ?? none
  const paths = deleting.map((row) => row.iterationPath)
  const items = useQuery({
    queryKey: ['sprint-items', ...paths],
    queryFn: () =>
      retryOnReset(() => client.queryIds(`SELECT [System.Id] FROM WorkItems WHERE [System.IterationPath] IN (${paths.map(quoted).join(', ')})`)),
    select: ({ workItems }) => workItems.length,
    // Always counted fresh.
    gcTime: 0,
    retry: false,
  })
  const its = one ? 'its' : 'their'
  const Its = one ? 'Its' : 'Their'

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{one ? `Delete "${deleting[0].name}"?` : `Delete ${deleting.length} sprints?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {one ? "It's" : "They're"} deleted from the {project} project in Azure DevOps, for every team that uses {one ? 'it' : 'them'}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!one && (
          <p className="text-sm">
            {deleting
              .slice(0, namesShown)
              .map((row) => row.name)
              .join(', ')}
            {deleting.length > namesShown && <span className="text-muted-foreground"> and {deleting.length - namesShown} more</span>}
          </p>
        )}
        {skipped > 0 && (
          <p className="text-sm text-muted-foreground">
            {skipped === 1 ? '1 past sprint is' : `${skipped} past sprints are`} left out: past sprints can't be deleted.
          </p>
        )}
        <SharedWarning others={others} several={!one} effect={one ? 'It disappears for them too.' : 'They disappear for them too.'} />
        {items.isPending && <p className="text-sm text-muted-foreground">Counting {its} work items…</p>}
        {items.isError && <p className="text-sm text-muted-foreground">Could not count {its} work items. Any they have go where you pick below.</p>}
        {items.data === 0 ? (
          <p className="text-sm text-muted-foreground">No work items are in {one ? 'this sprint' : 'these sprints'}.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>{items.data ? (items.data === 1 ? `${Its} 1 work item moves to` : `${Its} ${items.data} work items move to`) : `${Its} work items move to`}</span>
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
            {one ? 'Delete sprint' : `Delete ${deleting.length} sprints`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
