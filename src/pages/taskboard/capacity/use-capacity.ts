import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { AzureDevOpsClient, CapacityUpdate, DateRange, Identity, Iteration } from '../../../lib/azure-devops.ts'
import { firstNameFirst } from '../../../lib/presentation.ts'
import { toasts } from '../../../lib/toasts.ts'
import { reasonOf } from '../../backlog/backlog-api.ts'
import type { BacklogNode } from '../../backlog/backlog-tree.ts'
import { capacityKey, loadCapacity, loadTeamMembers, removeMember, teamMembersKey, type CapacityClient, type RemoveClient } from './capacity-api.ts'
import { addablePeople, defaultHours, withHoursPerDay, withoutMember, type CapacityData } from './capacity-logic.ts'

export function useCapacity(client: CapacityClient, sprint: Iteration | undefined, enabled: boolean) {
  return useQuery({
    queryKey: capacityKey(client, sprint?.id),
    queryFn: () => loadCapacity(client, sprint?.id ?? ''),
    enabled: enabled && sprint !== undefined,
  })
}

// Offered by "Add people"; without them it offers only the backlog's assignees.
export function useTeamMembers(client: CapacityClient, enabled: boolean) {
  return useQuery({
    queryKey: teamMembersKey(client),
    queryFn: () => loadTeamMembers(client),
    enabled,
    staleTime: 5 * 60 * 1000,
  })
}

// One person's record, or the team's days off.
export type CapacityWrite = { kind: 'member'; person: Identity; capacity: CapacityUpdate } | { kind: 'team'; daysOff: DateRange[] }

export type CapacityWriteClient = Pick<AzureDevOpsClient, 'teamKey' | 'updateCapacity' | 'updateTeamDaysOff'> & RemoveClient

export const writeId = (write: CapacityWrite) => (write.kind === 'team' ? 'team' : write.person.id.toLowerCase())

// A person added by "Add people" goes last; the grid sorts.
function withWrite(data: CapacityData, write: CapacityWrite): CapacityData {
  if (write.kind === 'team') return { ...data, teamDaysOff: write.daysOff }
  const id = writeId(write)
  const member = { person: write.person, ...write.capacity }
  const found = data.members.some(({ person }) => person.id.toLowerCase() === id)
  return {
    ...data,
    members: found ? data.members.map((each) => (each.person.id.toLowerCase() === id ? { ...each, ...member } : each)) : [...data.members, member],
  }
}

// A record is replaced whole, so writes to the same one wait for each other, in order.
// Removing someone replaces every record in the sprint (`record` left out): it waits for
// all of the sprint's writes, and every write after it waits for it (D83).
const queues = new Map<string, Promise<unknown>>()
function queued<T>(sprint: string, record: string | undefined, run: () => Promise<T>) {
  const before =
    record === undefined
      ? [...queues].filter(([key]) => key === sprint || key.startsWith(`${sprint}/`)).map(([, pending]) => pending)
      : [queues.get(sprint), queues.get(`${sprint}/${record}`)]
  const next = Promise.all(before.map((pending) => pending?.catch(() => undefined))).then(run)
  queues.set(record === undefined ? sprint : `${sprint}/${record}`, next)
  return next
}

const savedFor = 1600

// Each change shows at once and is sent as one PATCH, never retried (D35). A failure
// shows a toast and reloads (D82).
export function useCapacityWrites(client: CapacityWriteClient, iterationId: string) {
  const queryClient = useQueryClient()
  const key = capacityKey(client, iterationId)
  const [status, setStatus] = useState<Record<string, 'saving' | 'saved' | undefined>>({})
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  function mark(id: string, value: 'saving' | 'saved' | undefined) {
    clearTimeout(timers.current.get(id))
    setStatus((current) => ({ ...current, [id]: value }))
    if (value === 'saved') timers.current.set(id, setTimeout(() => setStatus((current) => ({ ...current, [id]: undefined })), savedFor))
  }

  const reload = () => queryClient.invalidateQueries({ queryKey: key })
  const sprintQueue = key.join('/')

  const save = useMutation({
    mutationKey: ['capacity-write', ...key],
    mutationFn: (write: CapacityWrite) =>
      queued(sprintQueue, writeId(write), () =>
        write.kind === 'team' ? client.updateTeamDaysOff(iterationId, write.daysOff) : client.updateCapacity(iterationId, write.person.id, write.capacity),
      ),
    onMutate: async (write) => {
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<CapacityData>(key, (data) => data && withWrite(data, write))
      mark(writeId(write), 'saving')
    },
    onSuccess: (_, write) => mark(writeId(write), 'saved'),
    onError: (error, write) => {
      mark(writeId(write), undefined)
      const title = write.kind === 'team' ? 'Could not save the team days off' : `Could not save ${firstNameFirst(write.person.displayName)}'s capacity`
      toasts.add({ title, description: `${reasonOf(error)} Reloading to show what was saved.` })
      void reload()
    },
  })

  // The people picked in "Add people" get the default hours, one at a time, and a single
  // toast if any of it fails (D83).
  const addPeople = useMutation({
    mutationKey: ['capacity-add', ...key],
    mutationFn: async (people: Identity[]) => {
      const failed: string[] = []
      for (const person of people) {
        const write: CapacityWrite = { kind: 'member', person, capacity: { activities: withHoursPerDay([], defaultHours), daysOff: [] } }
        try {
          await queued(sprintQueue, writeId(write), () => client.updateCapacity(iterationId, person.id, write.capacity))
        } catch (error) {
          failed.push(`${firstNameFirst(person.displayName)}: ${reasonOf(error)}`)
        }
      }
      return failed
    },
    onMutate: async (people) => {
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<CapacityData>(key, (data) =>
        people.reduce<CapacityData | undefined>(
          (next, person) => next && withWrite(next, { kind: 'member', person, capacity: { activities: withHoursPerDay([], defaultHours), daysOff: [] } }),
          data,
        ),
      )
    },
    onSuccess: (failed, people) => {
      if (!failed.length) return
      toasts.add({
        title: `Could not add ${failed.length} of ${people.length} people`,
        description: failed.join(' · '),
      })
      void reload()
    },
    onError: (error) => {
      toasts.add({ title: 'Could not add the people', description: reasonOf(error) })
      void reload()
    },
  })

  // Takes a person out of the sprint at once; the write replaces the sprint's records.
  const remove = useMutation({
    mutationKey: ['capacity-remove', ...key],
    mutationFn: (person: Identity) => queued(sprintQueue, undefined, () => removeMember(client, iterationId, person.id)),
    onMutate: async (person) => {
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<CapacityData>(key, (data) => data && withoutMember(data, person.id))
    },
    onError: (error, person) => {
      toasts.add({ title: `Could not remove ${firstNameFirst(person.displayName)}`, description: `${reasonOf(error)} Reloading to show what was saved.` })
      void reload()
    },
  })

  return { save: save.mutate, addPeople: addPeople.mutate, remove: remove.mutate, status }
}

// Who "Add people" offers in this sprint, and adding them.
export function useAddPeople(client: CapacityClient & CapacityWriteClient, sprint: Iteration, tree: BacklogNode[]) {
  const capacity = useCapacity(client, sprint, true)
  const team = useTeamMembers(client, true)
  const writes = useCapacityWrites(client, sprint.id)
  const people = capacity.data ? addablePeople(tree, capacity.data.members, team.data) : []
  return { capacity, people, add: (picked: Identity[]) => writes.addPeople(picked) }
}
