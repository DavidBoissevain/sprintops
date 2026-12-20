import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { AzureDevOpsClient, CapacityUpdate, DateRange, Identity, Iteration } from '../../../lib/azure-devops.ts'
import { firstNameFirst } from '../../../lib/presentation.ts'
import { toasts } from '../../../lib/toasts.ts'
import { reasonOf } from '../../backlog/backlog-api.ts'
import { capacityKey, loadCapacity, type CapacityClient } from './capacity-api.ts'
import { defaultHours, withHoursPerDay, type CapacityData } from './capacity-logic.ts'

export function useCapacity(client: CapacityClient, sprint: Iteration | undefined, previous: Iteration | undefined, enabled: boolean) {
  return useQuery({
    queryKey: capacityKey(client, sprint?.id),
    queryFn: () => loadCapacity(client, sprint?.id ?? '', previous?.id),
    enabled: enabled && sprint !== undefined,
  })
}

// One person's record, or the team's days off.
export type CapacityWrite = { kind: 'member'; person: Identity; capacity: CapacityUpdate } | { kind: 'team'; daysOff: DateRange[] }

export type CapacityWriteClient = Pick<AzureDevOpsClient, 'teamKey' | 'updateCapacity' | 'updateTeamDaysOff'>

export const writeId = (write: CapacityWrite) => (write.kind === 'team' ? 'team' : write.person.id.toLowerCase())

// A person added by "Add person" goes last; the grid sorts.
function withWrite(data: CapacityData, write: CapacityWrite): CapacityData {
  if (write.kind === 'team') return { ...data, teamDaysOff: write.daysOff }
  const id = writeId(write)
  const member = { person: write.person, ...write.capacity, saved: true }
  const found = data.members.some(({ person }) => person.id.toLowerCase() === id)
  return {
    ...data,
    members: found ? data.members.map((each) => (each.person.id.toLowerCase() === id ? { ...each, ...member } : each)) : [...data.members, member],
  }
}

// A record is replaced whole, so writes to the same one wait for each other, in order.
const queues = new Map<string, Promise<unknown>>()
function queued<T>(key: string, run: () => Promise<T>) {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(run)
  queues.set(key, next)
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

  const save = useMutation({
    mutationKey: ['capacity-write', ...key],
    mutationFn: (write: CapacityWrite) =>
      queued(`${key.join('/')}/${writeId(write)}`, () =>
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

  // Everyone without hours in this sprint gets the default, one at a time, and a single
  // toast if any of it fails.
  const saveDefaults = useMutation({
    mutationKey: ['capacity-defaults', ...key],
    mutationFn: async (people: Identity[]) => {
      const failed: string[] = []
      for (const person of people) {
        const write: CapacityWrite = { kind: 'member', person, capacity: { activities: withHoursPerDay([], defaultHours), daysOff: [] } }
        try {
          await queued(`${key.join('/')}/${writeId(write)}`, () => client.updateCapacity(iterationId, person.id, write.capacity))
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
        title: `Could not set ${defaultHours} hours a day for ${failed.length} of ${people.length} people`,
        description: failed.join(' · '),
      })
      void reload()
    },
    onError: (error) => {
      toasts.add({ title: `Could not set ${defaultHours} hours a day`, description: reasonOf(error) })
      void reload()
    },
  })

  return { save: save.mutate, saveDefaults: saveDefaults.mutate, status }
}
