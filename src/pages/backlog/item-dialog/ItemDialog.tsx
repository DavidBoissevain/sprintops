import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import { PersonName } from '@/components/person/Person'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { AzureDevOpsError } from '../../../lib/azure-devops.ts'
import { firstNameFirst } from '../../../lib/presentation.ts'
import type { BacklogItem, BacklogNode } from '../backlog-tree.ts'
import { StatusIcon, TypeIcon } from '../BacklogIcons.tsx'
import {
  assigneeField,
  descriptionField,
  iterationField,
  iterationOptions,
  peopleFromBacklog,
  stateField,
  titleField,
  type ItemEdit,
} from '../edit/item-edits.ts'
import { Attachments } from './Attachments.tsx'
import { CommentField } from './CommentField.tsx'
import { CopyId } from './CopyId.tsx'
import { DescriptionField } from './DescriptionField.tsx'
import { dialogFrame, Empty, Failure, Property, TextSkeleton } from './DialogParts.tsx'
import { Discussion } from './Discussion.tsx'
import { EffortField } from './EffortField.tsx'
import { FileDrop } from './FileDrop.tsx'
import { iterationLabel, type ItemClient, type Person } from './item-details.ts'
import { mentionPeople } from './mentions.ts'
import { Picker, type PickerOption } from './Picker.tsx'
import { TitleField } from './TitleField.tsx'
import { reasonOf } from '../backlog-api.ts'
import { useAttachments } from './use-attachments.ts'
import { useEditItem } from './use-edit-item.ts'
import { useItemDetails } from './use-item-details.ts'

const isGone = (error: Error | null) => error instanceof AzureDevOpsError && error.status === 404

interface ItemDialogProps {
  item: BacklogItem
  client: ItemClient
  // The number field under State and Assignee: the effort, or a task's remaining work.
  effortField: string
  effortLabel?: string
  // The team's backlog, for the people who can be assigned.
  tree: BacklogNode[]
  // More people who can be assigned, such as those on the taskboard's tasks.
  extraPeople?: Person[]
  onClose: () => void
}

export function ItemDialog({ item, client, effortField, effortLabel = 'Effort', tree, extraPeople, onClose }: ItemDialogProps) {
  const { details, comments, iterations, states } = useItemDetails(client, item.id, item.type, effortField)
  const edit = useEditItem(client, item.id)
  const save = (field: string, value: ItemEdit['value']) => edit.mutate({ field, value })
  const files = useAttachments(client, item.id, details.data?.attachments)
  // Closing the dialog with an unsaved description or comment, or during an upload, asks first.
  const [descriptionDirty, setDescriptionDirty] = useState(false)
  const [commentDirty, setCommentDirty] = useState(false)
  // A posted comment being edited.
  const [commentEditDirty, setCommentEditDirty] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const { title, type, state, assignedTo } = details.data ?? item
  const iteration = details.data && iterationLabel(details.data.iterationPath, iterations.data)
  const editable = details.data !== undefined && !isGone(details.error)

  const currentAssignee = details.data?.assignee
  const people = useMemo(() => peopleFromBacklog(tree, currentAssignee, extraPeople), [tree, currentAssignee, extraPeople])
  const mentionable = useMemo(() => mentionPeople(people, comments.data), [people, comments.data])
  const sprints = details.data && iterationOptions(iterations.data ?? [], details.data.iterationPath)

  const stateOptions: PickerOption[] = (states.data ?? []).map(({ name }) => ({
    id: `state:${name}`,
    keywords: [name],
    content: (
      <>
        <StatusIcon state={name} />
        <span className="truncate">{name}</span>
      </>
    ),
    checked: name === state,
    pick: () => save(stateField, name),
  }))

  const assigneeOptions: PickerOption[] = [
    {
      id: 'assignee:none',
      keywords: ['Unassigned'],
      content: <span className="text-muted-foreground">Unassigned</span>,
      checked: !currentAssignee,
      pick: () => save(assigneeField, undefined),
    },
    ...people.map((person) => ({
      id: `assignee:${person.uniqueName}`,
      keywords: [firstNameFirst(person.displayName)],
      content: <PersonName name={person.displayName} imageUrl={person.imageUrl} className="gap-2" />,
      checked: person.uniqueName.toLowerCase() === currentAssignee?.uniqueName.toLowerCase(),
      pick: () => save(assigneeField, person),
    })),
  ]

  const iterationPickerOptions: PickerOption[] = sprints
    ? [
        {
          id: 'iteration:none',
          keywords: ['No sprint'],
          content: <span className="text-muted-foreground">No sprint</span>,
          checked: !iteration,
          pick: () => save(iterationField, sprints.noSprint),
        },
        ...sprints.sprints.map((sprint) => ({
          id: `iteration:${sprint.path}`,
          keywords: [sprint.name],
          // Dates under the name, as in the value, to fit the narrow list.
          content: (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{sprint.name}</span>
              {sprint.dates && <span className="text-xs text-muted-foreground">{sprint.dates}</span>}
            </span>
          ),
          checked: sprint.path === details.data?.iterationPath,
          pick: () => save(iterationField, sprint.path),
        })),
      ]
    : []

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return
        if (descriptionDirty || commentDirty || commentEditDirty || files.uploading > 0) setConfirmDiscard(true)
        else onClose()
      }}
    >
      <DialogContent showCloseButton={false} className={dialogFrame}>
        <DialogClose
          render={<Button variant="ghost" size="icon" aria-label="Close" className="absolute top-2.5 right-2.5 z-10 text-muted-foreground" />}
        >
          <X className="size-5" />
        </DialogClose>

        {/* On a phone the left column dissolves, so the properties can sit between the title and the text. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          {/* The scrollbar's room is always kept, so nothing shifts sideways when it appears. */}
          <div className="contents md:block md:min-w-0 md:flex-1 md:overflow-y-auto md:pt-9 md:pr-7 md:pb-6 md:pl-9 md:[scrollbar-gutter:stable]">
            {/* Room on the right on a phone, where the close button sits over the title. */}
            <div className="order-1 px-4 pt-5 pr-12 pb-5 md:p-0 md:pb-6">
              <TitleField title={title} editable={editable} onSave={(next) => save(titleField, next)} />
              <div className="mt-2 flex min-w-0 items-center gap-2 text-muted-foreground">
                <TypeIcon type={type} />
                <span className="min-w-0 truncate">{type}</span>
                <CopyId id={item.id} />
              </div>
            </div>

            <div className="order-3 px-4 pt-5 pb-6 md:p-0">
              {/* Checked first: a deleted item can still be in the cache. */}
              {isGone(details.error) ? (
                <Failure>This item no longer exists in Azure DevOps.</Failure>
              ) : details.data ? (
                <DescriptionField
                  description={details.data.description}
                  editable={editable}
                  people={mentionable}
                  loadAttachment={client.attachment}
                  uploadAttachment={client.uploadAttachment}
                  onFiles={files.add}
                  onSave={(html, callbacks) => edit.mutate({ field: descriptionField, value: html }, callbacks)}
                  onDirtyChange={setDescriptionDirty}
                />
              ) : details.isError ? (
                <Failure>Could not load this item: {reasonOf(details.error)}</Failure>
              ) : (
                <TextSkeleton />
              )}

              <Discussion id={item.id} comments={comments} client={client} editable={editable} people={mentionable} onFiles={files.add} onDirtyChange={setCommentEditDirty}>
                {editable && <CommentField id={item.id} client={client} people={mentionable} onFiles={files.add} onDirtyChange={setCommentDirty} />}
              </Discussion>
            </div>
          </div>

          <div className="order-2 flex shrink-0 flex-col border-y bg-sidebar/40 md:min-h-0 md:w-80 md:border-y-0 md:border-l">
            <dl className="flex shrink-0 flex-col gap-2 px-4 py-4 md:pt-12 md:pb-5">
              <Property label="State">
                <Picker
                  label="state"
                  editable={editable}
                  searchable={false}
                  options={stateOptions}
                  empty={states.isError ? 'Could not load the states' : states.isPending ? 'Loading…' : 'Nothing found'}
                >
                  <StatusIcon state={state} />
                  <span className="min-w-0 truncate">{state}</span>
                </Picker>
              </Property>
              <Property label="Assignee">
                <Picker label="person" editable={editable} options={assigneeOptions} empty="Nobody found">
                  {assignedTo ? (
                    <PersonName name={assignedTo} imageUrl={currentAssignee?.imageUrl} className="gap-2" />
                  ) : (
                    <Empty>Unassigned</Empty>
                  )}
                </Picker>
              </Property>
              <Property label={effortLabel}>
                {details.data ? (
                  <EffortField effort={details.data.effort} editable={editable} label={effortLabel} onSave={(effort) => save(effortField, effort)} />
                ) : (
                  details.isPending && <Skeleton className="h-3.5 w-8" />
                )}
              </Property>
              <Property label="Iteration">
                {details.data ? (
                  <Picker
                    label="sprint"
                    editable={editable}
                    options={iterationPickerOptions}
                    empty={iterations.isError ? 'Could not load the sprints' : iterations.isPending ? 'Loading…' : 'Nothing found'}
                  >
                    {iteration ? (
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{iteration.name}</span>
                        {iteration.dates && <span className="text-muted-foreground">{iteration.dates}</span>}
                      </span>
                    ) : (
                      <Empty>No sprint</Empty>
                    )}
                  </Picker>
                ) : (
                  details.isPending && <Skeleton className="h-3.5 w-20" />
                )}
              </Property>
            </dl>
            {details.data && !isGone(details.error) && (
              <Attachments attachments={details.data.attachments} files={files} editable={editable} loadAttachment={client.attachment} />
            )}
          </div>
        </div>

        {editable && <FileDrop onFiles={files.add} />}

        {/* Inside the dialog, so it counts as part of it and not as a click outside. */}
        <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Discard changes?</AlertDialogTitle>
              <AlertDialogDescription>
                {descriptionDirty && "Your changes to the description haven't been saved. "}
                {commentDirty && "Your comment hasn't been posted. "}
                {commentEditDirty && "Your changes to a comment haven't been saved. "}
                {files.uploading > 0 && `${files.uploading === 1 ? 'A file is' : `${files.uploading} files are`} still uploading.`}
                {!descriptionDirty && !commentDirty && !commentEditDirty && files.uploading === 0 && 'The upload has finished, so nothing will be lost.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onClose}>
                Discard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}
