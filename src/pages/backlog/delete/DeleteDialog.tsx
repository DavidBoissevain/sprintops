import { useQuery } from '@tanstack/react-query'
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
import { Checkbox } from '@/components/ui/checkbox'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { loadDescendants } from '../backlog-api.ts'
import type { BacklogNode } from '../backlog-tree.ts'
import { TypeIcon } from '../BacklogIcons.tsx'
import { childIds, deleteTargets, type DeletedItem } from './delete-items.ts'

interface DeleteDialogProps {
  // The selected rows, top to bottom.
  selected: BacklogNode[]
  client: Pick<AzureDevOpsClient, 'queryLinks'>
  onDelete: (items: DeletedItem[]) => void
  onClose: () => void
}

// Asks before sending the selected items to the Recycle Bin (D61). Their
// children at any depth, Tasks and closed items included, can go with them.
export function DeleteDialog({ selected, client, onDelete, onClose }: DeleteDialogProps) {
  const [withChildren, setWithChildren] = useState(false)
  const ids = selected.map(({ id }) => id)
  const descendants = useQuery({
    queryKey: ['descendants', ...ids],
    queryFn: () => loadDescendants(client, ids),
    // Always counted fresh, since children may have changed in Azure DevOps.
    gcTime: 0,
    retry: false,
  })
  const links = descendants.data ?? []
  const children = childIds(selected, links).length
  const one = selected.length === 1

  function confirm() {
    onDelete(deleteTargets(selected, links, withChildren && children > 0))
    onClose()
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{one ? 'Delete this item?' : `Delete ${selected.length} items?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {one ? 'It goes' : 'They go'} to the Recycle Bin in Azure DevOps. You can undo this.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="-mx-1 max-h-40 overflow-y-auto">
          {selected.map((node) => (
            <li key={node.id} className="flex min-w-0 items-center gap-2 px-1 py-0.5 text-sm">
              <TypeIcon type={node.type} />
              <span className="truncate">{node.title}</span>
            </li>
          ))}
        </ul>
        {descendants.isPending && <p className="text-sm text-muted-foreground">Counting child items…</p>}
        {descendants.isError && <p className="text-sm text-muted-foreground">Could not count the child items. Only the items above will be deleted.</p>}
        {children > 0 && (
          <div className="flex flex-col gap-1.5">
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox className="mt-0.5 cursor-pointer" checked={withChildren} onCheckedChange={(checked) => setWithChildren(checked)} />
              <span>
                Also delete {one ? 'its' : 'their'} {children === 1 ? 'child item' : `${children} child items`}
                <span className="text-muted-foreground"> (at any level, Tasks and closed items included)</span>
              </span>
            </label>
            {!withChildren && (
              <p className="text-sm text-muted-foreground">
                Otherwise {children === 1 ? 'it stays' : 'they stay'}, and the items directly under {one ? 'this item' : 'these items'} lose their parent.
              </p>
            )}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="cursor-pointer" disabled={descendants.isPending} onClick={confirm}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
