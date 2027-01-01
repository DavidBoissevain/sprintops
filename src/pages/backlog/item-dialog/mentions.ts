import type { WorkItemComment } from '../../../lib/azure-devops.ts'
import { firstNameFirst } from '../../../lib/presentation.ts'
import type { Person } from './item-details.ts'

// Someone an @mention can name. Azure DevOps knows them by the id.
export interface MentionPerson {
  id: string
  displayName: string
  imageUrl?: string
}

// The people who can be assigned plus everyone who commented, by first name. The PAT
// can't look people up, so this is the only list there is.
export function mentionPeople(assignable: Person[], comments: WorkItemComment[] = []): MentionPerson[] {
  const people = new Map<string, MentionPerson>()
  for (const { id, displayName, imageUrl } of [...assignable, ...comments.map(({ createdBy }) => createdBy)]) {
    if (id && !people.has(id)) people.set(id, { id, displayName, imageUrl })
  }
  return [...people.values()].sort((a, b) =>
    firstNameFirst(a.displayName).localeCompare(firstNameFirst(b.displayName), undefined, { sensitivity: 'base' }),
  )
}

// The people with a name that has the typed text at the start of a word, so a
// surname finds them too.
export function matchPeople(people: MentionPerson[], query: string) {
  const typed = query.toLowerCase()
  return people.filter(({ displayName }) => ` ${firstNameFirst(displayName).toLowerCase()}`.includes(` ${typed}`))
}

// What `data-vss-mention` holds, by which Azure DevOps notifies the person.
export const mentionValue = ({ id }: MentionPerson) => `version:2.0,${id}`
